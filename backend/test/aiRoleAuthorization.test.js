const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");

const USER_ID = new mongoose.Types.ObjectId().toString();
const OTHER_USER_ID = new mongoose.Types.ObjectId().toString();
const RECORD_ID = new mongoose.Types.ObjectId().toString();
const FOREST_ID = new mongoose.Types.ObjectId().toString();
const INCIDENT_ID = new mongoose.Types.ObjectId().toString();
let predictionListFilter;
let predictionDetailFilter;
let analysisListFilter;
let analysisDetailFilter;
let server;
let baseUrl;

const authPath = require.resolve("../src/middleware/auth");
const originalAuth = require(authPath);
require.cache[authPath].exports = {
  ...originalAuth,
  requireAuth: (req, res, next) => {
    const role = req.get("x-test-role");
    if (!role) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }
    req.authUser = {
      _id: req.get("x-test-user") || USER_ID,
      role
    };
    return next();
  }
};

function queryResult(value) {
  return {
    sort() { return this; },
    limit() { return this; },
    lean: async () => value
  };
}

const predictionRecords = [
  { _id: RECORD_ID, submittedBy: USER_ID },
  { _id: OTHER_USER_ID, submittedBy: OTHER_USER_ID, forestId: FOREST_ID },
  { _id: INCIDENT_ID, submittedBy: OTHER_USER_ID }
];

function isPredictionAccessible(record, filter) {
  if (!record || (filter._id && String(record._id) !== String(filter._id))) {
    return false;
  }
  if (filter.submittedBy && String(record.submittedBy) !== String(filter.submittedBy)) {
    return false;
  }
  const officerScope = filter.$and?.find(clause => clause.$or)?.$or;
  return !officerScope ||
    String(record.submittedBy) === USER_ID ||
    record.forestId != null ||
    record.incidentId != null;
}

const predictionPath = require.resolve("../src/models/Prediction");
require(predictionPath);
require.cache[predictionPath].exports = {
  find: filter => {
    predictionListFilter = filter;
    return queryResult(predictionRecords.filter(record =>
      isPredictionAccessible(record, filter)
    ));
  },
  findOne: filter => {
    predictionDetailFilter = filter;
    const prediction = predictionRecords.find(record =>
      isPredictionAccessible(record, filter)
    );
    return queryResult(prediction || null);
  }
};

const analysisPath = require.resolve("../src/models/AIAnalysis");
require(analysisPath);
require.cache[analysisPath].exports = {
  find: filter => {
    analysisListFilter = filter;
    return queryResult([{ _id: RECORD_ID, submittedBy: USER_ID }]);
  },
  findOne: filter => {
    analysisDetailFilter = filter;
    return queryResult({
      _id: RECORD_ID,
      submittedBy: filter.submittedBy || USER_ID
    });
  }
};

for (const modelPath of [
  require.resolve("../src/models/Forest"),
  require.resolve("../src/models/Incident"),
  require.resolve("../src/models/Notification")
]) {
  require(modelPath);
  require.cache[modelPath].exports = {};
}

const aiRoutes = require("../src/routes/ai");

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/ai", aiRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ success: false, message: error.message });
  });
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/ai`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

async function request(path, role, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      "x-test-role": role,
      ...options.headers
    }
  });
}

test("Forest Officers can view operational predictions across submitters", async () => {
  predictionListFilter = null;
  const response = await request("/predictions", "forest_officer");
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.length, 2);
  assert.deepEqual(predictionListFilter, {
    $and: [{
      $or: [
        { submittedBy: USER_ID },
        { forestId: { $ne: null } },
        { incidentId: { $ne: null } }
      ]
    }]
  });
});

test("Forest Officers can open prediction details across submitters", async () => {
  predictionDetailFilter = null;
  const response = await request(`/predictions/${OTHER_USER_ID}`, "forest_officer");

  assert.equal(response.status, 200);
  assert.deepEqual(predictionDetailFilter, {
    _id: OTHER_USER_ID,
    $and: [{
      $or: [
        { submittedBy: USER_ID },
        { forestId: { $ne: null } },
        { incidentId: { $ne: null } }
      ]
    }]
  });
});

test("Forest Officers cannot open an unlinked prediction submitted by another user", async () => {
  const response = await request(`/predictions/${INCIDENT_ID}`, "forest_officer");

  assert.equal(response.status, 404);
  assert.equal(String(predictionDetailFilter._id), INCIDENT_ID);
  assert.ok(predictionDetailFilter.$and);
});

test("prediction search filters cannot replace the Forest Officer access scope", async () => {
  const response = await request("/predictions?search=fire", "forest_officer");

  assert.equal(response.status, 200);
  assert.ok(predictionListFilter.$or);
  assert.deepEqual(predictionListFilter.$and, [{
    $or: [
      { submittedBy: USER_ID },
      { forestId: { $ne: null } },
      { incidentId: { $ne: null } }
    ]
  }]);
});

test("Forest Officer analysis history and details remain submitter-scoped", async () => {
  const listResponse = await request("/analyses", "forest_officer");
  const detailResponse = await request(`/analyses/${RECORD_ID}`, "forest_officer");

  assert.equal(listResponse.status, 200);
  assert.equal(detailResponse.status, 200);
  assert.deepEqual(analysisListFilter, { submittedBy: USER_ID });
  assert.deepEqual(analysisDetailFilter, {
    _id: RECORD_ID,
    submittedBy: USER_ID
  });
});

test("Field Staff and Public Users cannot list or open AI records", async () => {
  for (const role of ["field_staff", "public_user"]) {
    for (const path of [
      "/predictions",
      `/predictions/${RECORD_ID}`,
      "/analyses",
      `/analyses/${RECORD_ID}`
    ]) {
      const response = await request(path, role);
      assert.equal(response.status, 403, `${role} unexpectedly accessed ${path}`);
    }
  }
});

test("Super Admin retains global prediction and analysis access", async () => {
  const predictionResponse = await request("/predictions", "super_admin");
  const analysisResponse = await request("/analyses", "super_admin");

  assert.equal(predictionResponse.status, 200);
  assert.equal(analysisResponse.status, 200);
  assert.deepEqual(predictionListFilter, {});
  assert.deepEqual(analysisListFilter, {});
});

test("Forest Officers cannot review AI analysis records", async () => {
  const response = await request(`/analyses/${RECORD_ID}/review`, "forest_officer", {
    method: "PATCH",
    body: JSON.stringify({ reviewStatus: "confirmed" })
  });

  assert.equal(response.status, 403);
});
