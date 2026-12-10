const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const User = require('../models/User');
const authRoutes = require('../routes/auth');
const { authenticate, authorize } = require('../middleware/auth');

const userId = '6b14069969a59eab5c8c27ef';
const jwtSecret = 'test-secret-with-at-least-32-characters';

test('login cookie is scoped across API routes and authenticates Wildlife reads', async () => {
  const previousSecret = process.env.JWT_SECRET;
  const originalFindOne = User.findOne;
  const originalFindById = User.findById;
  process.env.JWT_SECRET = jwtSecret;
  const user = {
    id: userId,
    _id: userId,
    name: 'Wildlife Reader',
    email: 'wildlife-reader@example.com',
    role: 'Wildlife Officer',
    isActive: true,
    comparePassword: async (password) => password === 'test-password',
  };
  User.findOne = () => ({ select: async () => user });
  User.findById = () => ({ select: async () => user });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.get('/api/wildlife', authenticate, authorize('Admin', 'Wildlife Officer', 'Forest Officer'), (req, res) => {
    res.json({ userId: req.user.id });
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, password: 'test-password' }),
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie');
    assert.match(setCookie, /Path=\//i);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const wildlife = await fetch(`${baseUrl}/api/wildlife`, {
      headers: { Cookie: setCookie.split(';', 1)[0] },
    });
    assert.equal(wildlife.status, 200);
    assert.deepEqual(await wildlife.json(), { userId });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    User.findOne = originalFindOne;
    User.findById = originalFindById;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
