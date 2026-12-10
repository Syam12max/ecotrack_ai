const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");

const BOOTSTRAP_KEY = "test-bootstrap-key-0123456789-abcdef";
const JWT_SECRET = "test-only-jwt-secret-with-more-than-32-characters";
const TEST_EMAIL = "bootstrap@example.org";
const TEST_PASSWORD = "Test-bootstrap-password-123!";

let existingUsers = [];
let existingEmails = new Set();
let createdUsers = [];
let userExistsQueries = [];
let auditEntries = [];
let loginUser = null;
let server;
let baseUrl;
let requestNumber = 0;

const userPath = require.resolve("../src/models/User");
require(userPath);
require.cache[userPath].exports = {
  exists: async filter => {
    userExistsQueries.push(filter);

    if (filter.role) {
      assert.deepEqual(filter, {
        role: { $in: ["admin", "super_admin"] }
      });

      const matchingUser = existingUsers.find(user =>
        filter.role.$in.includes(user.role)
      );
      return matchingUser ? { _id: "existing-user-id" } : null;
    }

    if (filter.email) {
      const matchingUser = existingUsers.find(user =>
        user.email === filter.email
      );
      return matchingUser || existingEmails.has(filter.email)
        ? { _id: "existing-user-id" }
        : null;
    }

    assert.fail("Unexpected User.exists query.");
  },
  create: async values => {
    createdUsers.push({ ...values });
    return {
      ...values,
      _id: "0123456789abcdef01234567",
      authVersion: 0,
      createdAt: new Date("2026-01-01T00:00:00.000Z")
    };
  },
  findOne: filter => ({
    select: async selection => {
      assert.equal(selection, "+passwordHash +authVersion");
      return loginUser?.email === filter.email ? loginUser : null;
    }
  })
};

const authService = require("../src/services/authService");
const auditPath = require.resolve("../src/services/auditLogService");
require(auditPath);
require.cache[auditPath].exports = {
  recordAuditLog: async entry => {
    auditEntries.push(entry);
    return null;
  }
};

const authRoutes = require("../src/routes/auth");

test.before(async () => {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ success: false, message: error.message });
  });

  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
});

test.beforeEach(() => {
  process.env.ADMIN_BOOTSTRAP_KEY = BOOTSTRAP_KEY;
  process.env.JWT_SECRET = JWT_SECRET;
  existingUsers = [];
  existingEmails = new Set();
  createdUsers = [];
  userExistsQueries = [];
  auditEntries = [];
  loginUser = null;
});

test.after(async () => {
  delete process.env.ADMIN_BOOTSTRAP_KEY;
  delete process.env.JWT_SECRET;

  if (server) {
    await new Promise(resolve => server.close(resolve));
  }
});

async function requestBootstrap({
  key = BOOTSTRAP_KEY,
  email = TEST_EMAIL,
  includeKey = true
} = {}) {
  requestNumber += 1;
  const headers = {
    "Content-Type": "application/json",
    "X-Forwarded-For": `198.51.100.${requestNumber}`
  };
  if (includeKey) {
    headers["X-Bootstrap-Key"] = key;
  }

  return fetch(`${baseUrl}/bootstrap`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Bootstrap Test User",
      email,
      password: TEST_PASSWORD
    })
  });
}

async function requestLogin(email, password = TEST_PASSWORD) {
  requestNumber += 1;
  return fetch(`${baseUrl}/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": `198.51.100.${requestNumber}`
    },
    body: JSON.stringify({ email, password })
  });
}

test("login returns the stored primary role for all four required roles", async () => {
  const passwordHash = await authService.hashPassword(TEST_PASSWORD);
  const roles = [
    "super_admin",
    "forest_officer",
    "field_staff",
    "public_user"
  ];

  for (const [index, role] of roles.entries()) {
    loginUser = {
      _id: `0123456789abcdef0123456${index}`,
      name: "Login Test User",
      email: `${role}@example.org`,
      passwordHash,
      role,
      isActive: true,
      authVersion: index,
      createdAt: new Date("2026-01-01T00:00:00.000Z")
    };

    const response = await requestLogin(loginUser.email);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.data.user.role, role);
    assert.equal(body.data.user.id, loginUser._id);
    assert.equal(
      Object.prototype.hasOwnProperty.call(body.data.user, "passwordHash"),
      false
    );
    assert.equal(authService.verifyAccessToken(body.data.token).sub, loginUser._id);
  }
});

test("successful bootstrap creates a super_admin account", async () => {
  const response = await requestBootstrap();
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(createdUsers.length, 1);
  assert.equal(createdUsers[0].role, "super_admin");
  assert.equal(body.data.user.role, "super_admin");
  assert.equal(auditEntries.length, 1);
});

test("successful bootstrap marks the account as the bootstrap administrator", async () => {
  const response = await requestBootstrap();
  await response.json();

  assert.equal(response.status, 201);
  assert.equal(createdUsers.length, 1);
  assert.equal(createdUsers[0].isBootstrapAdmin, true);
});

test("an existing legacy admin blocks bootstrap", async () => {
  existingUsers = [{ role: "admin", isActive: true }];

  const response = await requestBootstrap();

  assert.equal(response.status, 409);
  assert.equal(createdUsers.length, 0);
  assert.deepEqual(userExistsQueries[0], {
    role: { $in: ["admin", "super_admin"] }
  });
});

test("an existing super_admin blocks bootstrap", async () => {
  existingUsers = [{ role: "super_admin", isActive: true }];

  const response = await requestBootstrap();

  assert.equal(response.status, 409);
  assert.equal(createdUsers.length, 0);
});

test("an inactive legacy admin blocks bootstrap", async () => {
  existingUsers = [{ role: "admin", isActive: false }];

  const response = await requestBootstrap();

  assert.equal(response.status, 409);
  assert.equal(createdUsers.length, 0);
});

test("an inactive super_admin blocks bootstrap", async () => {
  existingUsers = [{ role: "super_admin", isActive: false }];

  const response = await requestBootstrap();

  assert.equal(response.status, 409);
  assert.equal(createdUsers.length, 0);
});

test("an invalid bootstrap key is rejected", async () => {
  const response = await requestBootstrap({ key: "invalid-bootstrap-key" });

  assert.equal(response.status, 401);
  assert.match((await response.json()).message, /Invalid administrator setup key/);
  assert.equal(userExistsQueries.length, 0);
  assert.equal(createdUsers.length, 0);
});

test("a missing bootstrap key header is rejected with a clear message", async () => {
  const response = await requestBootstrap({ includeKey: false });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.match(body.message, /X-Bootstrap-Key header is required/);
  assert.equal(userExistsQueries.length, 0);
  assert.equal(createdUsers.length, 0);
});

test("missing bootstrap configuration is rejected", async () => {
  delete process.env.ADMIN_BOOTSTRAP_KEY;

  const response = await requestBootstrap();

  assert.equal(response.status, 503);
  assert.equal(userExistsQueries.length, 0);
  assert.equal(createdUsers.length, 0);
});

test("a bootstrap key shorter than 32 bytes is rejected as unconfigured", async () => {
  process.env.ADMIN_BOOTSTRAP_KEY = "too-short";

  const response = await requestBootstrap();

  assert.equal(response.status, 503);
  assert.equal(userExistsQueries.length, 0);
  assert.equal(createdUsers.length, 0);
});

test("a duplicate email is rejected", async () => {
  existingEmails.add(TEST_EMAIL);

  const response = await requestBootstrap();

  assert.equal(response.status, 409);
  assert.equal(createdUsers.length, 0);
});

test("the bootstrap response never includes the password hash", async () => {
  const response = await requestBootstrap();
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(typeof createdUsers[0].passwordHash, "string");
  assert.equal(
    Object.prototype.hasOwnProperty.call(body.data.user, "passwordHash"),
    false
  );
  assert.equal(
    JSON.stringify(body).includes(createdUsers[0].passwordHash),
    false
  );
});
