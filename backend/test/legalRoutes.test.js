
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");

const TEST_USER_ID = new mongoose.Types.ObjectId();
const TEST_ACT_ID = new mongoose.Types.ObjectId();

let mockAct;
let createdAct;
let auditEntries = [];
let server;
let baseUrl;

// Mock authentication while retaining the real requireRole middleware.
const authPath = require.resolve("../src/middleware/auth");
const originalAuth = require(authPath);

require.cache[authPath].exports = {
  ...originalAuth,
  requireAuth: (req, res, next) => {
    const role = req.get("x-test-role");

    if (!role) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    req.authUser = {
      _id: TEST_USER_ID,
      role
    };

    return next();
  }
};

// Mock LegalAct database operations.
const legalActPath = require.resolve("../src/models/LegalAct");
const LegalActModel = require(legalActPath);

require.cache[legalActPath].exports = {
  create: async value => {
    createdAct = {
      ...value,
      _id: TEST_ACT_ID
    };

    return createdAct;
  },

  findById: async () => mockAct,

  findByIdAndDelete: async () => {
    const act = mockAct;
    mockAct = null;
    return act;
  }
};

// Mock audit logging.
const auditPath = require.resolve("../src/services/auditLogService");
require(auditPath);

require.cache[auditPath].exports = {
  recordAuditLog: async entry => {
    auditEntries.push(entry);
    return null;
  }
};

// Load routes after mocks.
const legalRoutes = require("../src/routes/legal");

const validActPayload = {
  title: "Forest Conservation Act",
  shortTitle: "FCA",
  jurisdiction: "India Central",
  category: "forest",
  year: 1980,
  actNumber: "69 of 1980",
  summary: "Forest conservation legislation.",
  sourceAuthority: "Government of India",
  officialSourceUrl: "https://www.indiacode.nic.in/",
  sourceReference: "Official legislation reference",
  sections: [
    {
      sectionNumber: "1",
      title: "Short title",
      summary: "Details of the section.",
      officialSourceUrl: "https://www.indiacode.nic.in/",
      sourceReference: "Section 1"
    }
  ]
};

function createMockAct(overrides = {}) {
  return {
    _id: TEST_ACT_ID,
    title: "Forest Conservation Act",
    sourceAuthority: "Government of India",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    sourceReference: "Official legislation reference",
    sourceStatus: "pending",
    sections: [],
    sourceVerifiedAt: null,
    sourceVerifiedBy: null,
    updatedBy: null,

    save: async function () {
      return this;
    },

    ...overrides
  };
}

// Start test server.
test.before(async () => {
  const app = express();

  app.use(express.json());
  app.use("/api/legal", legalRoutes);

  app.use((error, req, res, next) => {
    res.status(500).json({
      success: false,
      message: error.message
    });
  });

  server = http.createServer(app);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}/api/legal`;
});

// Close test server.
test.after(async () => {
  if (server) {
    await new Promise(resolve => server.close(resolve));
  }
});

// HTTP request helper.
async function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers
    }
  });
}

// TEST 1
test("Legal API rejects requests without authentication", async () => {
  const response = await request("/acts");
  assert.equal(response.status, 401);
});

// TEST 2
test("Analyst can create a legal act with an official source", async () => {
  createdAct = null;

  const response = await request("/acts", {
    method: "POST",
    headers: {
      "x-test-role": "analyst"
    },
    body: JSON.stringify(validActPayload)
  });

  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.ok(createdAct);
  assert.equal(createdAct.sourceStatus, "pending");
  assert.equal(createdAct.sourceVerifiedAt, null);
  assert.equal(createdAct.sourceVerifiedBy, null);
  assert.equal(String(createdAct.createdBy), String(TEST_USER_ID));
});

// TEST 3
// Forest Officer can submit, but cannot verify a legal act.
test("Forest Officer can submit a legal act for admin verification", async () => {
  createdAct = null;

  const response = await request("/acts", {
    method: "POST",
    headers: {
      "x-test-role": "forest_officer"
    },
    body: JSON.stringify(validActPayload)
  });

  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.ok(createdAct);
  assert.equal(createdAct.sourceStatus, "pending");
  assert.equal(createdAct.sourceVerifiedAt, null);
  assert.equal(createdAct.sourceVerifiedBy, null);
  assert.equal(String(createdAct.createdBy), String(TEST_USER_ID));
});

// TEST 4
test("Client cannot create an already verified legal act", async () => {
  const response = await request("/acts", {
    method: "POST",
    headers: {
      "x-test-role": "admin"
    },
    body: JSON.stringify({
      ...validActPayload,
      sourceStatus: "verified"
    })
  });

  assert.equal(response.status, 403);
});

// TEST 5
test("Legal API rejects non-government source URLs", async () => {
  const response = await request("/acts", {
    method: "POST",
    headers: {
      "x-test-role": "admin"
    },
    body: JSON.stringify({
      ...validActPayload,
      officialSourceUrl: "https://example.com/legal"
    })
  });

  assert.equal(response.status, 400);
});

// TEST 6
test("Legal API rejects invalid section source URLs", async () => {
  const response = await request("/acts", {
    method: "POST",
    headers: {
      "x-test-role": "admin"
    },
    body: JSON.stringify({
      ...validActPayload,
      sections: [
        {
          sectionNumber: "1",
          title: "Section one",
          officialSourceUrl: "https://example.com/fake"
        }
      ]
    })
  });

  assert.equal(response.status, 400);
});

// TEST 7
test("Analyst cannot verify a legal act", async () => {
  mockAct = createMockAct();

  const response = await request(
    `/acts/${TEST_ACT_ID}/verify`,
    {
      method: "PATCH",
      headers: {
        "x-test-role": "analyst"
      }
    }
  );

  assert.equal(response.status, 403);
});

// TEST 8
test("Admin can verify a legal act with valid official source metadata", async () => {
  mockAct = createMockAct();
  auditEntries = [];

  const response = await request(
    `/acts/${TEST_ACT_ID}/verify`,
    {
      method: "PATCH",
      headers: {
        "x-test-role": "admin"
      }
    }
  );

  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(mockAct.sourceStatus, "verified");
  assert.ok(mockAct.sourceVerifiedAt);
  assert.equal(
    String(mockAct.sourceVerifiedBy),
    String(TEST_USER_ID)
  );
  assert.equal(body.data.sourceStatus, "verified");
  assert.equal(
    new Date(body.data.sourceVerifiedAt).getTime(),
    mockAct.sourceVerifiedAt.getTime()
  );
  assert.equal(
    String(body.data.sourceVerifiedBy),
    String(TEST_USER_ID)
  );
  assert.equal(auditEntries.length, 1);
  assert.equal(auditEntries[0].action, "legal_act.verified");
  assert.equal(String(auditEntries[0].userId), String(TEST_USER_ID));
  assert.equal(String(auditEntries[0].relatedId), String(TEST_ACT_ID));
});

// TEST 9
test("Admin cannot verify a legal act with an invalid source URL", async () => {
  mockAct = createMockAct({
    officialSourceUrl: "https://example.com/fake"
  });

  const response = await request(
    `/acts/${TEST_ACT_ID}/verify`,
    {
      method: "PATCH",
      headers: {
        "x-test-role": "admin"
      }
    }
  );

  assert.equal(response.status, 400);
  assert.equal(mockAct.sourceStatus, "pending");
});

// TEST 10
test("Already verified legal act cannot be verified again", async () => {
  mockAct = createMockAct({
    sourceStatus: "verified",
    sourceVerifiedAt: new Date(),
    sourceVerifiedBy: TEST_USER_ID
  });

  const response = await request(
    `/acts/${TEST_ACT_ID}/verify`,
    {
      method: "PATCH",
      headers: {
        "x-test-role": "admin"
      }
    }
  );

  assert.equal(response.status, 409);
});

test("Admin can create a legal act, but it is still pending verification", async () => {
  createdAct = null;

  const response = await request("/acts", {
    method: "POST",
    headers: {
      "x-test-role": "admin"
    },
    body: JSON.stringify(validActPayload)
  });

  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.data.sourceStatus, "pending");
  assert.equal(createdAct.sourceStatus, "pending");
});

test("Forest Officer cannot edit, verify, or delete legal acts", async () => {
  mockAct = createMockAct();

  const editResponse = await request(`/acts/${TEST_ACT_ID}`, {
    method: "PUT",
    headers: {
      "x-test-role": "forest_officer"
    },
    body: JSON.stringify(validActPayload)
  });
  const verifyResponse = await request(`/acts/${TEST_ACT_ID}/verify`, {
    method: "PATCH",
    headers: {
      "x-test-role": "forest_officer"
    }
  });
  const deleteResponse = await request(`/acts/${TEST_ACT_ID}`, {
    method: "DELETE",
    headers: {
      "x-test-role": "forest_officer"
    }
  });

  assert.equal(editResponse.status, 403);
  assert.equal(verifyResponse.status, 403);
  assert.equal(deleteResponse.status, 403);
  assert.equal(mockAct.sourceStatus, "pending");
});

test("Analyst can edit legal acts and edits remain pending", async () => {
  mockAct = createMockAct({
    sourceStatus: "verified",
    sourceVerifiedAt: new Date("2025-01-01T00:00:00.000Z"),
    sourceVerifiedBy: new mongoose.Types.ObjectId()
  });

  const response = await request(`/acts/${TEST_ACT_ID}`, {
    method: "PUT",
    headers: {
      "x-test-role": "analyst"
    },
    body: JSON.stringify({
      ...validActPayload,
      title: "Updated Forest Conservation Act"
    })
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.title, "Updated Forest Conservation Act");
  assert.equal(body.data.sourceStatus, "pending");
  assert.equal(body.data.sourceVerifiedAt, null);
  assert.equal(body.data.sourceVerifiedBy, null);
  assert.equal(String(body.data.updatedBy), String(TEST_USER_ID));
});

test("Analyst cannot delete a legal act", async () => {
  mockAct = createMockAct();

  const response = await request(`/acts/${TEST_ACT_ID}`, {
    method: "DELETE",
    headers: {
      "x-test-role": "analyst"
    }
  });

  assert.equal(response.status, 403);
  assert.ok(mockAct);
});

test("Admin can edit a legal act and reset its verification metadata", async () => {
  mockAct = createMockAct({
    sourceStatus: "verified",
    sourceVerifiedAt: new Date("2025-01-01T00:00:00.000Z"),
    sourceVerifiedBy: new mongoose.Types.ObjectId()
  });

  const response = await request(`/acts/${TEST_ACT_ID}`, {
    method: "PUT",
    headers: {
      "x-test-role": "admin"
    },
    body: JSON.stringify({
      ...validActPayload,
      title: "Edited by Admin"
    })
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.title, "Edited by Admin");
  assert.equal(body.data.sourceStatus, "pending");
  assert.equal(body.data.sourceVerifiedAt, null);
  assert.equal(body.data.sourceVerifiedBy, null);
});

test("Admin can delete a legal act", async () => {
  mockAct = createMockAct();

  const response = await request(`/acts/${TEST_ACT_ID}`, {
    method: "DELETE",
    headers: {
      "x-test-role": "admin"
    }
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(mockAct, null);
});

test("Legal Act schema enforces supported fields and section requirements", async () => {
  const validAct = new LegalActModel({
    ...validActPayload,
    createdBy: TEST_USER_ID
  });
  await validAct.validate();

  const invalidAct = new LegalActModel({
    ...validActPayload,
    title: " ".repeat(241),
    jurisdiction: "Unsupported",
    category: "unsupported",
    year: 2201,
    sourceAuthority: "A".repeat(161),
    sourceReference: "R".repeat(241),
    sections: [{ title: "Missing section number" }],
    createdBy: TEST_USER_ID
  });

  await assert.rejects(invalidAct.validate(), error => {
    for (const field of [
      "title",
      "jurisdiction",
      "category",
      "year",
      "sourceAuthority",
      "sourceReference",
      "sections.0.sectionNumber"
    ]) {
      assert.ok(error.errors[field], `Expected validation error for ${field}`);
    }
    return true;
  });
});
