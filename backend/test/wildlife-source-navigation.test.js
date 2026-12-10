const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const WildlifeRecord = require('../models/WildlifeRecord');
const User = require('../models/User');
const wildlifeRoutes = require('../routes/wildlife');

const recordId = '6b14069969a59eab5c8c27ef';
const reportId = '6b140b7229b0161372462f2d';
const jwtSecret = 'test-secret-with-at-least-32-characters';
const wildlifeRecord = {
  _id: recordId,
  speciesName: 'tiger',
  scientificName: 'Panthera tigris',
  conservationStatus: 'Endangered (EN)',
  coordinates: { longitude: 82.3518, latitude: 17.8707 },
  reports: [{
    _id: reportId,
    reportType: 'Sighting',
    description: 'Sighting recorded',
    coordinates: { longitude: 82.3518, latitude: 17.8707 },
  }],
};

async function withWildlifeServer(run) {
  const previousSecret = process.env.JWT_SECRET;
  const originalUserFindById = User.findById;
  const originalWildlifeFind = WildlifeRecord.find;
  const originalCountDocuments = WildlifeRecord.countDocuments;
  const originalWildlifeDistinct = WildlifeRecord.distinct;
  process.env.JWT_SECRET = jwtSecret;
  User.findById = (id) => ({
    select: async () => ({ id, role: id, isActive: true }),
  });
  WildlifeRecord.find = (filter) => {
    const records = String(filter._id || '') === recordId ? [wildlifeRecord] : [];
    return {
      populate() { return this; },
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => records,
    };
  };
  WildlifeRecord.countDocuments = async (filter) => (String(filter._id || '') === recordId ? 1 : 0);
  WildlifeRecord.distinct = async (field) => (field === 'conservationStatus'
    ? ['Endangered', 'Vulnerable', 'Endangered', '', null]
    : []);

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/wildlife', wildlifeRoutes);
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/wildlife`;

  try {
    await run({ baseUrl });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    User.findById = originalUserFindById;
    WildlifeRecord.find = originalWildlifeFind;
    WildlifeRecord.countDocuments = originalCountDocuments;
    WildlifeRecord.distinct = originalWildlifeDistinct;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

function authCookie(role) {
  return `accessToken=${jwt.sign({ sub: role }, jwtSecret)}`;
}

test('Wildlife recordId filtering returns only the source record for authorized read roles', async () => {
  await withWildlifeServer(async ({ baseUrl }) => {
    for (const role of ['Admin', 'Wildlife Officer', 'Forest Officer']) {
      const response = await fetch(`${baseUrl}?recordId=${recordId}`, { headers: { Cookie: authCookie(role) } });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.total, 1);
      assert.equal(body.items[0]._id, recordId);
      assert.equal(body.items[0].reports[0]._id, reportId);
    }

    const withConflictingFilters = await fetch(
      `${baseUrl}?recordId=${recordId}&conservationStatus=Vulnerable&q=non-matching`,
      { headers: { Cookie: authCookie('Wildlife Officer') } }
    );
    assert.equal(withConflictingFilters.status, 200);
    const selectedRecord = await withConflictingFilters.json();
    assert.equal(selectedRecord.total, 1);
    assert.equal(selectedRecord.items[0]._id, recordId);

    const forbidden = await fetch(`${baseUrl}?recordId=${recordId}`, {
      headers: { Cookie: authCookie('Forest Inspector') },
    });
    assert.equal(forbidden.status, 403);
  });
});

test('Wildlife recordId filtering validates malformed source references', async () => {
  await withWildlifeServer(async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}?recordId=not-an-object-id`, {
      headers: { Cookie: authCookie('Admin') },
    });
    assert.equal(response.status, 400);
  });
});

test('conservation-status options return unique stored values to authorized Wildlife readers', async () => {
  await withWildlifeServer(async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/conservation-statuses`, {
      headers: { Cookie: authCookie('Forest Officer') },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { items: ['Endangered', 'Vulnerable'] });

    const forbidden = await fetch(`${baseUrl}/conservation-statuses`, {
      headers: { Cookie: authCookie('Forest Inspector') },
    });
    assert.equal(forbidden.status, 403);
  });
});
