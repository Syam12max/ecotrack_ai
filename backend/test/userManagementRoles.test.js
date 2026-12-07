const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");

const USER_ID = new mongoose.Types.ObjectId().toString();
const TARGET_ID = new mongoose.Types.ObjectId().toString();
let createdUser;
let existingUser;
let activePrivilegedCount = 1;
const usersById = new Map();
let transactionMode = "success";
let transactionQueue = Promise.resolve();
let transientCountFailureUsed = false;
let transactionalCountCalls = 0;
let lockWriteCalls = 0;
let promoteDuringPasswordReset = false;
const originalStartSession = mongoose.connection.startSession;
const originalConnectionDb = mongoose.connection.db;
mongoose.connection.db = {
  collection: name => {
    assert.equal(name, "user_management_locks");
    return {
      updateOne: async (filter, update, options) => {
        assert.deepEqual(filter, { _id: "active_super_admins" });
        assert.deepEqual(update, { $inc: { version: 1 } });
        assert.ok(options.session);
        lockWriteCalls += 1;
        await options.session.acquireTransactionLock();
        return { matchedCount: 1 };
      }
    };
  }
};
mongoose.connection.startSession = async () => {
  let releaseLock;
  const session = {
    acquireTransactionLock: async () => {
      if (releaseLock) return;
      const previous = transactionQueue;
      transactionQueue = new Promise(resolve => {
        releaseLock = resolve;
      });
      await previous;
    },
    releaseTransactionLock: () => {
      if (releaseLock) {
        releaseLock();
        releaseLock = null;
      }
    },
    withTransaction: async operation => {
      if (transactionMode === "unsupported") {
        const error = new Error(
          "Transaction numbers are only allowed on a replica set member or mongos"
        );
        error.code = 20;
        throw error;
      }
      if (transactionMode === "failure") {
        throw new Error("transaction failed");
      }
      try {
        if (transactionMode === "retry-once") {
          try {
            return await operation();
          } catch (error) {
            if (!error.hasErrorLabel?.("TransientTransactionError")) {
              throw error;
            }
            session.releaseTransactionLock();
            transactionMode = "success";
            return await operation();
          }
        }
        return await operation();
      } finally {
        session.releaseTransactionLock();
      }
    },
    endSession: async () => session.releaseTransactionLock()
  };
  return session;
};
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
    req.authUser = { _id: USER_ID, role };
    return next();
  }
};

const userPath = require.resolve("../src/models/User");
require(userPath);
function currentUser(id) {
  return usersById.get(String(id)) ||
    (String(id) === TARGET_ID ? existingUser : null);
}

function userDocument(id) {
  const user = { ...(currentUser(id) || {}) };
  user.save = async () => {
    const { save, ...storedUser } = user;
    usersById.set(String(id), storedUser);
    existingUser = storedUser;
  };
  return user;
}

function userQuery(id) {
  const query = {
    select() {
      return this;
    },
    session() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(currentUser(id) ? userDocument(id) : null).then(resolve, reject);
    }
  };
  return query;
}

require.cache[userPath].exports = {
  create: async value => {
    createdUser = { _id: TARGET_ID, ...value };
    return createdUser;
  },
  findById: id => userQuery(id),
  findByIdAndUpdate: async (id, update) => {
    const user = {
      ...(currentUser(id) || {}),
      _id: id,
      ...update.$set
    };
    usersById.set(String(id), user);
    existingUser = user;
    return user;
  },
  findOneAndUpdate: async (filter, update) => {
    const user = currentUser(filter._id);
    if (promoteDuringPasswordReset && filter.role?.$ne) {
      usersById.set(String(filter._id), { ...user, role: "super_admin" });
      promoteDuringPasswordReset = false;
      return null;
    }
    if (!user || (
      filter.$nor &&
      user.role === "super_admin" &&
      user.isActive
    ) || (filter.role?.$ne && user.role === filter.role.$ne)) {
      return null;
    }
    const updatedUser = {
      ...user,
      ...update.$set,
      ...(update.$inc
        ? Object.fromEntries(
          Object.entries(update.$inc).map(([field, amount]) => [
            field,
            (user[field] || 0) + amount
          ])
        )
        : {})
    };
    usersById.set(String(filter._id), updatedUser);
    return updatedUser;
  },
  countDocuments: () => ({
    session: async () => {
      transactionalCountCalls += 1;
      if (transactionMode === "retry-once" && !transientCountFailureUsed) {
        transientCountFailureUsed = true;
        const error = new Error("transient transaction conflict");
        error.hasErrorLabel = label => label === "TransientTransactionError";
        throw error;
      }
      return usersById.size
        ? [...usersById.values()].filter(user => user.role === "super_admin" && user.isActive).length
        : activePrivilegedCount;
    }
  })
};

const authServicePath = require.resolve("../src/services/authService");
const originalAuthService = require(authServicePath);
require.cache[authServicePath].exports = {
  ...originalAuthService,
  hashPassword: async () => "test-password-hash",
  isValidEmail: value => typeof value === "string" && value.includes("@"),
  normalizeEmail: value => typeof value === "string" ? value.trim().toLowerCase() : "",
  safeUser: user => ({
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive
  }),
  validatePassword: value => typeof value === "string" && value.length >= 12
};

const auditPath = require.resolve("../src/services/auditLogService");
require(auditPath);
require.cache[auditPath].exports = { recordAuditLog: async () => null };

const userRoutes = require("../src/routes/users");

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/users", userRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ success: false, message: error.message });
  });
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/users`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  mongoose.connection.startSession = originalStartSession;
  mongoose.connection.db = originalConnectionDb;
});

test.beforeEach(() => {
  transactionMode = "success";
  transactionQueue = Promise.resolve();
  transientCountFailureUsed = false;
  transactionalCountCalls = 0;
  lockWriteCalls = 0;
  promoteDuringPasswordReset = false;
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

test("Super Admin can create users with each required primary role", async () => {
  for (const role of ["super_admin", "forest_officer", "field_staff", "public_user"]) {
    createdUser = null;
    const response = await request("/", "super_admin", {
      method: "POST",
      body: JSON.stringify({
        name: "Role Test",
        email: `${role}@example.org`,
        role,
        password: "example-test-password"
      })
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.data.role, role);
    assert.equal(createdUser.role, role);
  }
});

test("user management rejects roles outside the supported role set", async () => {
  const createResponse = await request("/", "super_admin", {
    method: "POST",
    body: JSON.stringify({
      name: "Invalid Role",
      email: "invalid-role@example.org",
      role: "root",
      password: "example-test-password"
    })
  });
  assert.equal(createResponse.status, 400);

  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    isBootstrapAdmin: false
  });
  const updateResponse = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Invalid Role",
      email: "invalid-role-update@example.org",
      role: "root",
      isActive: true
    })
  });
  assert.equal(updateResponse.status, 400);
});

test("user creation only offers primary roles while existing legacy roles remain unchanged", async () => {
  for (const role of ["admin", "analyst", "viewer"]) {
    createdUser = null;
    const response = await request("/", "super_admin", {
      method: "POST",
      body: JSON.stringify({
        name: "Legacy Role",
        email: `${role}@example.org`,
        role,
        password: "example-test-password"
      })
    });

    assert.equal(response.status, 400);
    assert.equal(createdUser, null);
  }

  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    isBootstrapAdmin: false
  });
  const assigningLegacyRole = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Field Staff",
      email: "field-staff@example.org",
      role: "viewer",
      isActive: true
    })
  });
  assert.equal(assigningLegacyRole.status, 400);
  assert.equal(usersById.get(TARGET_ID).role, "field_staff");

  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "viewer",
    isActive: true,
    isBootstrapAdmin: false
  });
  const retainingLegacyRole = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Existing Viewer",
      email: "existing-viewer@example.org",
      role: "viewer",
      isActive: true
    })
  });
  assert.equal(retainingLegacyRole.status, 200);
  assert.equal(usersById.get(TARGET_ID).role, "viewer");
});

test("legacy admin cannot create a Super Admin but can create allowed roles", async () => {
  createdUser = null;
  const denied = await request("/", "admin", {
    method: "POST",
    body: JSON.stringify({
      name: "Escalation Attempt",
      email: "escalation@example.org",
      role: "super_admin",
      password: "example-test-password"
    })
  });
  assert.equal(denied.status, 403);
  assert.match((await denied.json()).message, /Only a Super Admin/);
  assert.equal(createdUser, null);

  const allowed = await request("/", "admin", {
    method: "POST",
    body: JSON.stringify({
      name: "Field Staff",
      email: "field-staff@example.org",
      role: "field_staff",
      password: "example-test-password"
    })
  });
  assert.equal(allowed.status, 201);
  assert.equal((await allowed.json()).data.role, "field_staff");
});

test("legacy admin cannot promote itself or another user to Super Admin", async () => {
  usersById.clear();
  usersById.set(USER_ID, {
    _id: USER_ID,
    role: "admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    isBootstrapAdmin: false
  });

  for (const id of [USER_ID, TARGET_ID]) {
    const response = await request(`/${id}`, "admin", {
      method: "PATCH",
      body: JSON.stringify({
        name: "Promoted User",
        email: `${id}@example.org`,
        role: "super_admin",
        isActive: true
      })
    });
    assert.equal(response.status, 403);
    assert.match((await response.json()).message, /Only a Super Admin/);
    assert.notEqual(usersById.get(id).role, "super_admin");
  }
});

test("Super Admin can create and assign the Super Admin role", async () => {
  const created = await request("/", "super_admin", {
    method: "POST",
    body: JSON.stringify({
      name: "New Super Admin",
      email: "new-super-admin@example.org",
      role: "super_admin",
      password: "example-test-password"
    })
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).data.role, "super_admin");

  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    isBootstrapAdmin: false
  });
  const promoted = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Promoted User",
      email: "promoted@example.org",
      role: "super_admin",
      isActive: true
    })
  });
  assert.equal(promoted.status, 200);
  assert.equal((await promoted.json()).data.role, "super_admin");
});

test("an administrator cannot change its own role", async () => {
  usersById.clear();
  usersById.set(USER_ID, {
    _id: USER_ID,
    role: "admin",
    isActive: true,
    isBootstrapAdmin: false
  });

  const response = await request(`/${USER_ID}`, "admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Administrator",
      email: "self-role-change@example.org",
      role: "analyst",
      isActive: true
    })
  });

  assert.equal(response.status, 403);
  assert.match((await response.json()).message, /cannot change your own role/);
  assert.equal(usersById.get(USER_ID).role, "admin");
});

test("legacy admin cannot demote or deactivate a Super Admin", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });

  for (const update of [
    { role: "forest_officer", isActive: true },
    { role: "super_admin", isActive: false }
  ]) {
    const response = await request(`/${TARGET_ID}`, "admin", {
      method: "PATCH",
      body: JSON.stringify({
        name: "Protected Super Admin",
        email: "protected-super-admin@example.org",
        ...update
      })
    });
    assert.equal(response.status, 403);
    assert.match((await response.json()).message, /Only a Super Admin/);
  }
  assert.equal(usersById.get(TARGET_ID).role, "super_admin");
  assert.equal(usersById.get(TARGET_ID).isActive, true);
  assert.equal(lockWriteCalls, 0);
});

test("Super Admin can demote or deactivate another Super Admin when one remains", async () => {
  for (const update of [
    { role: "forest_officer", isActive: true },
    { role: "super_admin", isActive: false }
  ]) {
    usersById.clear();
    const otherId = new mongoose.Types.ObjectId().toString();
    usersById.set(TARGET_ID, {
      _id: TARGET_ID,
      role: "super_admin",
      isActive: true,
      isBootstrapAdmin: false
    });
    usersById.set(otherId, {
      _id: otherId,
      role: "super_admin",
      isActive: true,
      isBootstrapAdmin: false
    });
    const response = await request(`/${TARGET_ID}`, "super_admin", {
      method: "PATCH",
      body: JSON.stringify({
        name: "Updated Super Admin",
        email: `updated-${update.isActive}@example.org`,
        ...update
      })
    });
    assert.equal(response.status, 200);
    assert.equal(usersById.get(TARGET_ID).role, update.role);
    assert.equal(usersById.get(TARGET_ID).isActive, update.isActive);
    assert.equal(
      [...usersById.values()].filter(user => user.role === "super_admin" && user.isActive).length,
      1
    );
  }
});

test("legacy admin cannot reset a Super Admin password", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    authVersion: 3,
    passwordHash: "existing-password-hash"
  });

  const response = await request(`/${TARGET_ID}/password`, "admin", {
    method: "PATCH",
    body: JSON.stringify({ password: "replacement-test-password" })
  });

  assert.equal(response.status, 403);
  assert.match((await response.json()).message, /Only a Super Admin/);
  assert.equal(usersById.get(TARGET_ID).authVersion, 3);
  assert.equal(usersById.get(TARGET_ID).passwordHash, "existing-password-hash");
});

test("legacy admin password reset fails if the target is promoted concurrently", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    authVersion: 3,
    passwordHash: "existing-password-hash"
  });
  promoteDuringPasswordReset = true;

  const response = await request(`/${TARGET_ID}/password`, "admin", {
    method: "PATCH",
    body: JSON.stringify({ password: "replacement-test-password" })
  });

  assert.equal(response.status, 403);
  assert.equal(usersById.get(TARGET_ID).role, "super_admin");
  assert.equal(usersById.get(TARGET_ID).authVersion, 3);
  assert.equal(usersById.get(TARGET_ID).passwordHash, "existing-password-hash");
});

test("Super Admin can reset another Super Admin password and revoke sessions", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    authVersion: 3,
    passwordHash: "existing-password-hash"
  });

  const response = await request(`/${TARGET_ID}/password`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({ password: "replacement-test-password" })
  });

  assert.equal(response.status, 200);
  assert.equal(usersById.get(TARGET_ID).passwordHash, "test-password-hash");
  assert.equal(usersById.get(TARGET_ID).authVersion, 4);
});

test("admin can still reset a normal user's password", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    authVersion: 1,
    passwordHash: "existing-password-hash"
  });

  const response = await request(`/${TARGET_ID}/password`, "admin", {
    method: "PATCH",
    body: JSON.stringify({ password: "replacement-test-password" })
  });

  assert.equal(response.status, 200);
  assert.equal(usersById.get(TARGET_ID).passwordHash, "test-password-hash");
  assert.equal(usersById.get(TARGET_ID).authVersion, 2);
});

test("bootstrap Super Admin cannot be demoted or deactivated", async () => {
  usersById.clear();
  existingUser = {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: true
  };

  for (const update of [
    { role: "field_staff", isActive: true },
    { role: "super_admin", isActive: false }
  ]) {
    const response = await request(`/${TARGET_ID}`, "super_admin", {
      method: "PATCH",
      body: JSON.stringify({
        name: "Bootstrap Admin",
        email: `bootstrap-${update.isActive}@example.org`,
        ...update
      })
    });
    assert.equal(response.status, 409);
  }
});

test("the last active Super Admin cannot be demoted", async () => {
  usersById.clear();
  existingUser = {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  };
  activePrivilegedCount = 1;
  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Administrator",
      email: "admin@example.org",
      role: "forest_officer",
      isActive: true
    })
  });

  assert.equal(response.status, 409);
});

test("legacy admins do not count as active Super Admins", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  usersById.set(new mongoose.Types.ObjectId().toString(), {
    role: "admin",
    isActive: true
  });
  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Last Super Admin",
      email: "last-super-admin@example.org",
      role: "forest_officer",
      isActive: true
    })
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /last active Super Admin/);
});

test("the last active Super Admin cannot be deactivated", async () => {
  usersById.clear();
  existingUser = {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  };
  activePrivilegedCount = 1;
  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Last Super Admin",
      email: "last-super-admin@example.org",
      role: "super_admin",
      isActive: false
    })
  });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /last active Super Admin/);
});

test("concurrent changes cannot remove all active Super Admins", async () => {
  usersById.clear();
  const secondId = new mongoose.Types.ObjectId().toString();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  usersById.set(secondId, {
    _id: secondId,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });

  const makeRequest = id => request(`/${id}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Updated User",
      email: `${id}@example.org`,
      role: "forest_officer",
      isActive: true
    })
  });
  const responses = await Promise.all([makeRequest(TARGET_ID), makeRequest(secondId)]);

  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal(lockWriteCalls, 2);
  assert.equal(
    [...usersById.values()].filter(user => user.role === "super_admin" && user.isActive).length,
    1
  );
});

test("transient transaction errors are retried before applying a demotion", async () => {
  usersById.clear();
  const secondId = new mongoose.Types.ObjectId().toString();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  usersById.set(secondId, {
    _id: secondId,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  transactionMode = "retry-once";

  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Updated User",
      email: "retry@example.org",
      role: "forest_officer",
      isActive: true
    })
  });

  assert.equal(response.status, 200);
  assert.equal(transactionalCountCalls, 2);
  assert.equal(
    [...usersById.values()].filter(user => user.role === "super_admin" && user.isActive).length,
    1
  );
});

test("unsupported transaction deployments fail closed without changing the user", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  transactionMode = "unsupported";

  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Last Super Admin",
      email: "unsupported@example.org",
      role: "forest_officer",
      isActive: true
    })
  });

  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /does not support transactions/);
  assert.equal(usersById.get(TARGET_ID).role, "super_admin");
});

test("ordinary user updates remain available when transactions are unsupported", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "field_staff",
    isActive: true,
    isBootstrapAdmin: false
  });
  transactionMode = "unsupported";

  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Updated Staff",
      email: "ordinary-update@example.org",
      role: "forest_officer",
      isActive: true
    })
  });

  assert.equal(response.status, 200);
  assert.equal(usersById.get(TARGET_ID).role, "forest_officer");
  assert.equal(lockWriteCalls, 0);
});

test("transaction failures return 503 without falling back to an update", async () => {
  usersById.clear();
  usersById.set(TARGET_ID, {
    _id: TARGET_ID,
    role: "super_admin",
    isActive: true,
    isBootstrapAdmin: false
  });
  transactionMode = "failure";

  const response = await request(`/${TARGET_ID}`, "super_admin", {
    method: "PATCH",
    body: JSON.stringify({
      name: "Last Super Admin",
      email: "failure@example.org",
      role: "forest_officer",
      isActive: true
    })
  });

  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /could not be completed safely/);
  assert.equal(usersById.get(TARGET_ID).role, "super_admin");
});

test("Forest Officers cannot access user administration", async () => {
  const response = await request("/", "forest_officer");
  assert.equal(response.status, 403);
});
