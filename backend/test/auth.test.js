const test = require('node:test');
const assert = require('node:assert/strict');
const { authorize } = require('../middleware/auth');

const invokeAuthorize = (role, allowedRoles) =>
  new Promise((resolve) => {
    const req = { user: { role } };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body });
      },
    };
    authorize(...allowedRoles)(req, res, () => resolve({ statusCode: 200 }));
  });

test('Admin passes all protected role checks', async () => {
  for (const roles of [['Admin'], ['Admin', 'Forest Officer'], ['Admin', 'Wildlife Officer'], ['Admin', 'Forest Inspector']]) {
    assert.equal((await invokeAuthorize('Admin', roles)).statusCode, 200);
  }
});

test('Forest Officer is restricted to authorized forest operations', async () => {
  assert.equal((await invokeAuthorize('Forest Officer', ['Admin', 'Forest Officer'])).statusCode, 200);
  assert.equal((await invokeAuthorize('Forest Officer', ['Admin', 'Wildlife Officer'])).statusCode, 403);
});

test('Wildlife Officer is restricted to authorized wildlife operations', async () => {
  assert.equal((await invokeAuthorize('Wildlife Officer', ['Admin', 'Wildlife Officer'])).statusCode, 200);
  assert.equal((await invokeAuthorize('Wildlife Officer', ['Admin', 'Forest Officer'])).statusCode, 403);
});

test('Forest Inspector is restricted to inspection operations', async () => {
  assert.equal((await invokeAuthorize('Forest Inspector', ['Admin', 'Forest Inspector'])).statusCode, 200);
  assert.equal((await invokeAuthorize('Forest Inspector', ['Admin', 'Forest Officer'])).statusCode, 403);
});
