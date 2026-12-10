const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");
const mongoose = require("mongoose");

const USER_ID = new mongoose.Types.ObjectId().toString();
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

const protectedRoutes = [
  ["/api/ai", require("../src/routes/ai"), "/predictions"],
  ["/api/analytics", require("../src/routes/analytics"), "/incidents"],
  ["/api/reports", require("../src/routes/reports"), "/"],
  ["/api/audit-logs", require("../src/routes/auditLogs"), "/"],
  ["/api/legal", require("../src/routes/legal"), "/acts"],
  ["/api/gis", require("../src/routes/gis"), "/forests"]
];

test.before(async () => {
  const app = express();
  for (const [prefix, router] of protectedRoutes) {
    app.use(prefix, router);
  }
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

for (const [prefix, , path] of protectedRoutes) {
  test(`public users cannot access ${prefix}${path}`, async () => {
    const response = await fetch(`${baseUrl}${prefix}${path}`, {
      headers: { "x-test-role": "public_user" }
    });
    assert.equal(response.status, 403);
  });
}

for (const [prefix, , path] of protectedRoutes) {
  test(`field staff cannot access ${prefix}${path}`, async () => {
    const response = await fetch(`${baseUrl}${prefix}${path}`, {
      headers: { "x-test-role": "field_staff" }
    });
    assert.equal(response.status, 403);
  });
}
