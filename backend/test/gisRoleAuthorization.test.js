const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");

const USER_ID = new mongoose.Types.ObjectId().toString();
const OTHER_USER_ID = new mongoose.Types.ObjectId().toString();
const VERIFIER_ID = new mongoose.Types.ObjectId().toString();
const INCIDENT_ID = new mongoose.Types.ObjectId().toString();
const FOREST_ID = new mongoose.Types.ObjectId().toString();
let incidentListFilter;
let incidentDetailFilter;
let forestListFilter;
let forestDetailId;
let incidentRecord;
let incidentListRecords = [];
let incidentListProjection;
let incidentDetailProjection;
let createdIncident;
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

function queryResult(value, onSelect) {
  return {
    populate() { return this; },
    select(fields) {
      if (onSelect) onSelect(fields);
      return this;
    },
    sort() { return this; },
    limit() { return this; },
    lean: async () => value
  };
}

const incidentPath = require.resolve("../src/models/Incident");
require(incidentPath);
require.cache[incidentPath].exports = {
  find: filter => {
    incidentListFilter = filter;
    const records = filter.reportedBy
      ? incidentListRecords.filter(record =>
        String(record.reportedBy) === String(filter.reportedBy))
      : incidentListRecords;
    return queryResult(records, fields => { incidentListProjection = fields; });
  },
  findOne: filter => {
    incidentDetailFilter = filter;
    const matches = incidentRecord &&
      String(incidentRecord._id) === String(filter._id) &&
      (!filter.reportedBy || String(incidentRecord.reportedBy) === String(filter.reportedBy));
    return queryResult(
      matches ? incidentRecord : null,
      fields => { incidentDetailProjection = fields; }
    );
  },
  create: async value => {
    createdIncident = { ...value, _id: INCIDENT_ID };
    return createdIncident;
  },
  findByIdAndUpdate: async (id, update) => ({
    _id: id,
    category: "fire",
    locationName: "North Ridge",
    severity: "high",
    ...update.$set
  })
};

const forestPath = require.resolve("../src/models/Forest");
require(forestPath);
require.cache[forestPath].exports = {
  exists: async () => true,
  find: filter => {
    forestListFilter = filter;
    return queryResult([{ _id: FOREST_ID, name: "North Forest" }]);
  },
  findById: id => {
    forestDetailId = String(id);
    return queryResult({ _id: FOREST_ID, name: "North Forest" });
  }
};

const userPath = require.resolve("../src/models/User");
require(userPath);
require.cache[userPath].exports = {
  find: () => ({
    select() { return this; },
    sort() { return this; },
    lean: async () => []
  }),
  findOne: () => ({
    select: async () => ({ _id: USER_ID })
  })
};

for (const modelPath of [
  require.resolve("../src/models/AIAnalysis"),
  require.resolve("../src/models/Prediction"),
  require.resolve("../src/models/Notification")
]) {
  require(modelPath);
}
require.cache[require.resolve("../src/models/AIAnalysis")].exports = {};
require.cache[require.resolve("../src/models/Prediction")].exports = {};
require.cache[require.resolve("../src/models/Notification")].exports = {
  create: async () => ({})
};

const auditPath = require.resolve("../src/services/auditLogService");
require(auditPath);
require.cache[auditPath].exports = { recordAuditLog: async () => null };

const alertPath = require.resolve("../src/services/incidentAlertService");
require(alertPath);
require.cache[alertPath].exports = { createIncidentAlert: async () => 1 };

const gisRoutes = require("../src/routes/gis");

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/gis", gisRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ success: false, message: error.message });
  });
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/gis`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

async function request(path, role, options = {}, userId = USER_ID) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      "x-test-role": role,
      "x-test-user": userId,
      ...options.headers
    }
  });
}

function incidentWithInternalUserFields() {
  return {
    _id: INCIDENT_ID,
    category: "fire",
    type: "fire",
    severity: "high",
    status: "investigating",
    description: "Smoke visible near the northern trail.",
    locationName: "North Ridge",
    district: "Western District",
    verificationStatus: "verified",
    rejectionReason: null,
    reportedAt: "2026-01-15T12:00:00.000Z",
    latitude: 12.5,
    longitude: 77.6,
    createdAt: "2026-01-15T12:00:00.000Z",
    updatedAt: "2026-01-15T13:00:00.000Z",
    reportedBy: USER_ID,
    assignedTo: {
      _id: OTHER_USER_ID,
      name: "Assigned Officer",
      email: "officer@example.test",
      role: "forest_officer",
      passwordHash: "internal-password-hash"
    },
    assignedAt: "2026-01-15T12:30:00.000Z",
    verifiedBy: {
      _id: VERIFIER_ID,
      name: "Verifier",
      email: "verifier@example.test",
      role: "forest_officer",
      passwordHash: "another-internal-password-hash"
    },
    verifiedAt: "2026-01-15T13:00:00.000Z",
    verificationNote: "Internal review details.",
    internalFlag: "not-for-public"
  };
}

test("public incident list is constrained to the authenticated reporter", async () => {
  const response = await request("/incidents?status=reported", "public_user");

  assert.equal(response.status, 200);
  assert.equal(String(incidentListFilter.reportedBy), USER_ID);
});

test("public users cannot fetch another user's incident by ID", async () => {
  incidentRecord = {
    _id: INCIDENT_ID,
    reportedBy: OTHER_USER_ID
  };
  const response = await request(`/incidents/${INCIDENT_ID}`, "public_user");

  assert.equal(response.status, 404);
  assert.equal(String(incidentDetailFilter._id), INCIDENT_ID);
  assert.equal(String(incidentDetailFilter.reportedBy), USER_ID);
  assert.notEqual(String(incidentDetailFilter.reportedBy), OTHER_USER_ID);
});

test("public users can view their own complaint by ID", async () => {
  incidentRecord = {
    _id: INCIDENT_ID,
    reportedBy: USER_ID,
    category: "fire"
  };
  const response = await request(`/incidents/${INCIDENT_ID}`, "public_user");

  assert.equal(response.status, 200);
  assert.equal(String(incidentDetailFilter.reportedBy), USER_ID);
});

test("public incident list returns safe complaint fields without internal user data", async () => {
  const ownIncident = incidentWithInternalUserFields();
  incidentListRecords = [
    ownIncident,
    {
      ...incidentWithInternalUserFields(),
      _id: new mongoose.Types.ObjectId().toString(),
      reportedBy: OTHER_USER_ID,
      description: "Another user's private complaint."
    }
  ];
  incidentListProjection = undefined;

  const response = await request("/incidents", "public_user");
  const body = await response.json();
  const incident = body.data[0];

  assert.equal(response.status, 200);
  assert.equal(body.data.length, 1);
  assert.equal(incident._id, ownIncident._id);
  assert.equal(String(incidentListFilter.reportedBy), USER_ID);
  assert.equal(incident.description, "Smoke visible near the northern trail.");
  assert.equal(incident.locationName, "North Ridge");
  assert.equal(incident.status, "investigating");
  assert.equal(incident.createdAt, "2026-01-15T12:00:00.000Z");
  for (const field of [
    "reportedBy",
    "assignedTo",
    "assignedAt",
    "verifiedBy",
    "verifiedAt",
    "verificationNote",
    "internalFlag"
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(incident, field), false, `${field} must not be returned`);
  }
  assert.equal(incidentListProjection.includes("assignedTo"), false);
  assert.equal(incidentListProjection.includes("verifiedBy"), false);
});

test("public incident detail returns safe complaint fields without internal user data", async () => {
  incidentRecord = incidentWithInternalUserFields();
  incidentDetailProjection = undefined;

  const response = await request(`/incidents/${INCIDENT_ID}`, "public_user");
  const body = await response.json();
  const incident = body.data;

  assert.equal(response.status, 200);
  assert.equal(incident._id, INCIDENT_ID);
  assert.equal(incident.category, "fire");
  assert.equal(incident.description, "Smoke visible near the northern trail.");
  assert.equal(incident.locationName, "North Ridge");
  assert.equal(incident.status, "investigating");
  assert.equal(incident.reportedAt, "2026-01-15T12:00:00.000Z");
  for (const field of [
    "reportedBy",
    "assignedTo",
    "assignedAt",
    "verifiedBy",
    "verifiedAt",
    "verificationNote",
    "internalFlag"
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(incident, field), false, `${field} must not be returned`);
  }
  assert.equal(incidentDetailProjection.includes("assignedTo"), false);
  assert.equal(incidentDetailProjection.includes("verifiedBy"), false);
});

function publicComplaintPayload(overrides = {}) {
  return {
    category: "fire",
    description: "Smoke visible near the northern trail.",
    locationName: "North Ridge",
    district: "Western District",
    latitude: 12.5,
    longitude: 77.6,
    ...overrides
  };
}

test("public users can submit complaints without severity or status", async () => {
  createdIncident = null;
  const startedAt = Date.now();
  const response = await request("/incidents", "public_user", {
    method: "POST",
    body: JSON.stringify(publicComplaintPayload())
  });
  const completedAt = Date.now();
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.equal(createdIncident.severity, "medium");
  assert.equal(createdIncident.status, "reported");
  assert.equal(String(createdIncident.reportedBy), USER_ID);
  assert.ok(createdIncident.reportedAt instanceof Date);
  assert.ok(createdIncident.reportedAt.getTime() >= startedAt);
  assert.ok(createdIncident.reportedAt.getTime() <= completedAt);
});

test("public users cannot override protected incident fields", async () => {
  createdIncident = null;
  const startedAt = Date.now();
  const response = await request("/incidents", "public_user", {
    method: "POST",
    body: JSON.stringify(publicComplaintPayload({
      severity: "critical",
      status: "resolved",
      reportedAt: "2000-01-01T00:00:00.000Z",
      reportedBy: OTHER_USER_ID,
      reporterId: OTHER_USER_ID,
      assignedTo: OTHER_USER_ID,
      assignedAt: "2000-01-01T00:00:00.000Z",
      verificationStatus: "verified",
      verificationNote: "Spoofed internal note.",
      verifiedBy: OTHER_USER_ID,
      verifiedAt: "2000-01-01T00:00:00.000Z",
      rejectionReason: "Spoofed rejection.",
      internalNotes: "Private internal notes.",
      forestId: FOREST_ID
    }))
  });
  const completedAt = Date.now();
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.equal(createdIncident.severity, "medium");
  assert.equal(createdIncident.status, "reported");
  assert.equal(String(createdIncident.reportedBy), USER_ID);
  assert.equal(createdIncident.forestId, null);
  assert.ok(createdIncident.reportedAt.getTime() >= startedAt);
  assert.ok(createdIncident.reportedAt.getTime() <= completedAt);
  for (const field of [
    "reporterId",
    "assignedTo",
    "assignedAt",
    "verificationStatus",
    "verificationNote",
    "verifiedBy",
    "verifiedAt",
    "rejectionReason",
    "internalNotes"
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(createdIncident, field), false, `${field} must be ignored`);
  }
});

test("Forest Officers retain incident severity, status, and reported date behavior", async () => {
  createdIncident = null;
  const reportedAt = "2026-03-10T12:30:00.000Z";
  const response = await request("/incidents", "forest_officer", {
    method: "POST",
    body: JSON.stringify({
      ...publicComplaintPayload(),
      severity: "high",
      status: "investigating",
      reportedAt
    })
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.equal(createdIncident.severity, "high");
  assert.equal(createdIncident.status, "investigating");
  assert.equal(createdIncident.reportedAt.toISOString(), reportedAt);
  assert.equal(String(createdIncident.reportedBy), USER_ID);
});

test("public incident creation continues rejecting invalid complaint fields and coordinates", async () => {
  const invalidPayloads = [
    publicComplaintPayload({ category: "unauthorized_category" }),
    publicComplaintPayload({ description: "   " }),
    publicComplaintPayload({ latitude: 12.5, longitude: "" }),
    publicComplaintPayload({ latitude: 91, longitude: 77.6 })
  ];

  for (const payload of invalidPayloads) {
    createdIncident = null;
    const response = await request("/incidents", "public_user", {
      method: "POST",
      body: JSON.stringify(payload)
    });

    assert.equal(response.status, 400);
    assert.equal(createdIncident, null);
  }
});

test("Forest Officers can list and view registered forests", async () => {
  const listResponse = await request("/forests", "forest_officer");
  const detailResponse = await request(`/forests/${FOREST_ID}`, "forest_officer");

  assert.equal(listResponse.status, 200);
  assert.deepEqual(forestListFilter, {});
  assert.equal(detailResponse.status, 200);
  assert.equal(forestDetailId, FOREST_ID);
});

test("Forest Officers can view operational incidents and their details", async () => {
  incidentRecord = incidentWithInternalUserFields();
  incidentRecord.reportedBy = OTHER_USER_ID;
  incidentListRecords = [incidentRecord];
  const listResponse = await request("/incidents", "forest_officer");
  const detailResponse = await request(`/incidents/${INCIDENT_ID}`, "forest_officer");
  const listBody = await listResponse.json();
  const detailBody = await detailResponse.json();

  assert.equal(listResponse.status, 200);
  assert.equal(incidentListFilter.reportedBy, undefined);
  assert.equal(detailResponse.status, 200);
  assert.equal(incidentDetailFilter.reportedBy, undefined);
  assert.equal(listBody.data[0].assignedTo.email, "officer@example.test");
  assert.equal(listBody.data[0].verifiedBy.name, "Verifier");
  assert.equal(detailBody.data.assignedTo.email, "officer@example.test");
  assert.equal(detailBody.data.verifiedBy.name, "Verifier");
});

test("Field Staff cannot access global forests or incidents, including direct details", async () => {
  const responses = await Promise.all([
    request("/forests", "field_staff"),
    request(`/forests/${FOREST_ID}`, "field_staff"),
    request("/incidents", "field_staff"),
    request(`/incidents/${INCIDENT_ID}`, "field_staff")
  ]);
  assert.deepEqual(responses.map(response => response.status), [403, 403, 403, 403]);
});

test("Public Users cannot access registered forests", async () => {
  const responses = await Promise.all([
    request("/forests", "public_user"),
    request(`/forests/${FOREST_ID}`, "public_user")
  ]);
  assert.deepEqual(responses.map(response => response.status), [403, 403]);
});

test("forest officers can verify incidents", async () => {
  const response = await request(`/incidents/${INCIDENT_ID}/verify`, "forest_officer", {
    method: "POST",
    body: JSON.stringify({ note: "Confirmed on site." })
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.verificationStatus, "verified");
});

test("forest officers can reject public complaints", async () => {
  const response = await request(`/incidents/${INCIDENT_ID}/reject`, "forest_officer", {
    method: "POST",
    body: JSON.stringify({ reason: "Insufficient evidence." })
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.verificationStatus, "rejected");
  assert.equal(body.data.rejectionReason, "Insufficient evidence.");
});

test("Super Admin retains GIS forest and incident access", async () => {
  incidentListRecords = [incidentWithInternalUserFields()];
  incidentRecord = incidentListRecords[0];
  const forestResponse = await request("/forests", "super_admin");
  const incidentResponse = await request("/incidents", "super_admin");
  const incidentDetailResponse = await request(`/incidents/${INCIDENT_ID}`, "super_admin");
  const incidentBody = await incidentResponse.json();
  const incidentDetailBody = await incidentDetailResponse.json();

  assert.equal(forestResponse.status, 200);
  assert.equal(incidentResponse.status, 200);
  assert.equal(incidentDetailResponse.status, 200);
  assert.equal(incidentBody.data[0].assignedTo.email, "officer@example.test");
  assert.equal(incidentBody.data[0].verifiedBy.name, "Verifier");
  assert.equal(incidentDetailBody.data.assignedTo.email, "officer@example.test");
  assert.equal(incidentDetailBody.data.verifiedBy.name, "Verifier");
});
