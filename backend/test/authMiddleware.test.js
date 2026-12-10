const test = require("node:test");
const assert = require("node:assert/strict");
const { requireRole } = require("../src/middleware/auth");

function runRoleCheck(userRole, allowedRoles) {
  const req = userRole === undefined ? {} : { authUser: { role: userRole } };
  const res = {
    statusCode: null,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  let nextCalled = false;

  requireRole(...allowedRoles)(req, res, () => {
    nextCalled = true;
  });

  return { res, nextCalled };
}

test('admin passes when "admin" is allowed', () => {
  const { res, nextCalled } = runRoleCheck("admin", ["admin"]);

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});

test('super_admin passes when "admin" is allowed', () => {
  const { res, nextCalled } = runRoleCheck("super_admin", ["admin"]);

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});

test('super_admin passes when only "super_admin" is allowed', () => {
  const { res, nextCalled } = runRoleCheck("super_admin", ["super_admin"]);

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, null);
});

test('admin is denied when only "super_admin" is allowed', () => {
  const { res, nextCalled } = runRoleCheck("admin", ["super_admin"]);

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

test('forest_officer is denied by an admin-only gate', () => {
  const { res, nextCalled } = runRoleCheck("forest_officer", ["admin"]);

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

test("analyst retains exact role matching", () => {
  const allowed = runRoleCheck("analyst", ["analyst"]);
  const denied = runRoleCheck("analyst", ["admin"]);

  assert.equal(allowed.nextCalled, true);
  assert.equal(allowed.res.statusCode, null);
  assert.equal(denied.nextCalled, false);
  assert.equal(denied.res.statusCode, 403);
});

test("viewer retains exact role matching", () => {
  const allowed = runRoleCheck("viewer", ["viewer"]);
  const denied = runRoleCheck("viewer", ["admin"]);

  assert.equal(allowed.nextCalled, true);
  assert.equal(allowed.res.statusCode, null);
  assert.equal(denied.nextCalled, false);
  assert.equal(denied.res.statusCode, 403);
});

test("missing req.authUser is denied with HTTP 403", () => {
  const { res, nextCalled } = runRoleCheck(undefined, ["admin"]);

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
});

test("an unrelated role is denied", () => {
  const { res, nextCalled } = runRoleCheck("public_user", ["admin", "analyst"]);

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});
