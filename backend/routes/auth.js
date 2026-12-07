const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticate, authorize } = require('../middleware/auth');
const { createListQuery, findPage, badRequest } = require('../utils/listQuery');
const { onlyFields, parseObjectId, parseBoolean, requireText } = require('../utils/request');

const router = express.Router();

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.COOKIE_SAMESITE || (process.env.NODE_ENV === 'production' ? 'none' : 'lax'),
  path: '/',
  maxAge: 8 * 60 * 60 * 1000,
});

const issueSession = (res, user) => {
  const token = jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });
  res.cookie('accessToken', token, cookieOptions());
};

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

    const user = await User.findOne({ email }).select('+password');
    if (!user || !user.isActive || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    issueSession(res, user);
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', authenticate, (req, res) => {
  res.clearCookie('accessToken', {
    httpOnly: true,
    sameSite: process.env.COOKIE_SAMESITE || (process.env.NODE_ENV === 'production' ? 'none' : 'lax'),
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
  res.json({ message: 'Logged out successfully' });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role } });
});

router.get('/users', authenticate, authorize('Admin'), async (req, res, next) => {
  try {
    const options = createListQuery(req.query, {
      searchFields: ['name', 'email'],
      filters: {
        role: (value) => (User.allowedRoles.includes(value) ? value : undefined),
        isActive: parseBoolean,
      },
      sortFields: ['name', 'email', 'role', 'createdAt'],
      defaultSort: 'name',
    });
    res.json(await findPage(User, options, { populate: null }));
  } catch (error) {
    next(error);
  }
});

router.post('/users', authenticate, authorize('Admin'), async (req, res, next) => {
  try {
    const input = onlyFields(req.body, ['name', 'email', 'password', 'role', 'isActive']);
    const name = requireText(input.name, 'name');
    const email = requireText(input.email, 'email').toLowerCase();
    const password = String(input.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('email must be valid');
    if (!User.allowedRoles.includes(input.role)) throw badRequest('role is invalid');
    if (password.length < 12) throw badRequest('Password must be at least 12 characters');
    if (input.isActive !== undefined && typeof input.isActive !== 'boolean') throw badRequest('isActive must be a boolean');

    const user = await User.create({ name, email, password, role: input.role, isActive: input.isActive });
    res.status(201).json({ id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A user with that email already exists' });
    next(error);
  }
});

router.patch('/users/:id', authenticate, authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'user id');
    const input = onlyFields(req.body, ['name', 'isActive', 'role', 'password']);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');

    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const wasActiveAdmin = user.role === 'Admin' && user.isActive;
    if (input.name !== undefined) user.name = requireText(input.name, 'name');
    if (input.isActive !== undefined) {
      if (typeof input.isActive !== 'boolean') throw badRequest('isActive must be a boolean');
      if (user.id === req.user.id && !input.isActive) throw badRequest('You cannot deactivate your own account');
      user.isActive = input.isActive;
    }
    if (input.role !== undefined) {
      if (!User.allowedRoles.includes(input.role)) throw badRequest('role is invalid');
      if (user.id === req.user.id && input.role !== 'Admin') throw badRequest('You cannot remove your own Admin role');
      user.role = input.role;
    }
    if (wasActiveAdmin && (input.isActive === false || (input.role !== undefined && input.role !== 'Admin'))) {
      const activeAdmins = await User.countDocuments({ role: 'Admin', isActive: true });
      if (activeAdmins <= 1) return res.status(409).json({ message: 'The last active Admin cannot be deactivated or demoted' });
    }
    if (input.password !== undefined) {
      if (typeof input.password !== 'string' || input.password.length < 12) {
        throw badRequest('Password must be at least 12 characters');
      }
      user.password = input.password;
    }
    await user.save();
    user.password = undefined;
    res.json({ id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive });
  } catch (error) {
    next(error);
  }
});

router.delete('/users/:id', authenticate, authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'user id');
    if (id === req.user.id) return res.status(400).json({ message: 'You cannot delete your own account' });
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role === 'Admin' && user.isActive) {
      const activeAdmins = await User.countDocuments({ role: 'Admin', isActive: true });
      if (activeAdmins <= 1) return res.status(409).json({ message: 'The last active Admin cannot be deleted' });
    }
    await user.deleteOne();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
