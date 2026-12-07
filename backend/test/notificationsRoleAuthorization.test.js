const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");

const USER_ID = new mongoose.Types.ObjectId().toString();
const OTHER_USER_ID = new mongoose.Types.ObjectId().toString();
const OWN_NOTIFICATION_ID = new mongoose.Types.ObjectId().toString();
const OTHER_NOTIFICATION_ID = new mongoose.Types.ObjectId().toString();
let listFilter;
let detailFilter;
let updateFilter;
let deleteFilter;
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

const notifications = [
  { _id: OWN_NOTIFICATION_ID, recipient: USER_ID, title: "Own notification" },
  { _id: OTHER_NOTIFICATION_ID, recipient: OTHER_USER_ID, title: "Private notification" }
];

function queryResult(value) {
  return {
    sort() { return this; },
    limit() { return this; },
    lean: async () => value
  };
}

function matchesRecipient(notification, filter) {
  return notification &&
    String(notification._id) === String(filter._id) &&
    (!filter.recipient || String(notification.recipient) === String(filter.recipient));
}

const notificationPath = require.resolve("../src/models/Notification");
require(notificationPath);
require.cache[notificationPath].exports = {
  find: filter => {
    listFilter = filter;
    return queryResult(notifications.filter(notification =>
      !filter.recipient || String(notification.recipient) === String(filter.recipient)
    ));
  },
  findOne: filter => {
    detailFilter = filter;
    return queryResult(notifications.find(notification =>
      matchesRecipient(notification, filter)
    ) || null);
  },
  findOneAndUpdate: async filter => {
    updateFilter = filter;
    return notifications.find(notification =>
      matchesRecipient(notification, filter)
    ) || null;
  },
  findOneAndDelete: async filter => {
    deleteFilter = filter;
    return notifications.find(notification =>
      matchesRecipient(notification, filter)
    ) || null;
  }
};

for (const modelPath of [
  require.resolve("../src/models/Incident"),
  require.resolve("../src/models/User")
]) {
  require(modelPath);
  require.cache[modelPath].exports = {};
}

const auditPath = require.resolve("../src/services/auditLogService");
require(auditPath);
require.cache[auditPath].exports = { recordAuditLog: async () => null };

const alertPath = require.resolve("../src/services/incidentAlertService");
require(alertPath);
require.cache[alertPath].exports = { createIncidentAlert: async () => 1 };

const notificationRoutes = require("../src/routes/notifications");

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/notifications", notificationRoutes);
  app.use((error, req, res, next) => {
    res.status(500).json({ success: false, message: error.message });
  });
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/notifications`;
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

test("notification lists and history are recipient-scoped for every role", async () => {
  for (const role of [
    "public_user",
    "field_staff",
    "forest_officer",
    "analyst",
    "admin",
    "super_admin"
  ]) {
    for (const path of ["/", "/history"]) {
      const response = await request(path, role);
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.data.length, 1, `${role} received another user's notification`);
      assert.equal(String(body.data[0].recipient), USER_ID);
      assert.equal(String(listFilter.recipient), USER_ID);
    }
  }
});

test("administrators cannot read or mutate another recipient's notification", async () => {
  for (const role of ["admin", "super_admin"]) {
    const detailResponse = await request(`/${OTHER_NOTIFICATION_ID}`, role);
    assert.equal(detailResponse.status, 404);
    assert.equal(String(detailFilter.recipient), USER_ID);

    const readResponse = await request(`/${OTHER_NOTIFICATION_ID}/read`, role, {
      method: "PUT"
    });
    assert.equal(readResponse.status, 404);
    assert.equal(String(updateFilter.recipient), USER_ID);

    const updateResponse = await request(`/${OTHER_NOTIFICATION_ID}`, role, {
      method: "PATCH",
      body: JSON.stringify({ title: "Changed title" })
    });
    assert.equal(updateResponse.status, 404);
    assert.equal(String(updateFilter.recipient), USER_ID);

    const deleteResponse = await request(`/${OTHER_NOTIFICATION_ID}`, role, {
      method: "DELETE"
    });
    assert.equal(deleteResponse.status, 404);
    assert.equal(String(deleteFilter.recipient), USER_ID);
  }
});

test("recipients can still mark their own notifications as read", async () => {
  const response = await request(`/${OWN_NOTIFICATION_ID}/read`, "field_staff", {
    method: "PUT"
  });
  assert.equal(response.status, 200);
  assert.equal(String(updateFilter.recipient), USER_ID);
});
