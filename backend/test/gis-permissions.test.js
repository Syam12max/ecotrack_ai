const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const GISFeature = require('../models/GISFeature');
const ForestRecord = require('../models/ForestRecord');
const WildlifeRecord = require('../models/WildlifeRecord');
const Inspection = require('../models/Inspection');
const User = require('../models/User');
const gisRoutes = require('../routes/gis');

const authorizedRoles = ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'];
const featureId = '507f1f77bcf86cd799439011';
const jwtSecret = 'test-secret-with-at-least-32-characters';

function queryResult(items) {
  return {
    select() { return this; },
    limit() { return this; },
    lean: async () => items,
  };
}

async function withGisServer(run, wildlifeRecords = null, sourceRecords = {}) {
  const previousSecret = process.env.JWT_SECRET;
  const originals = [
    [User, 'findById'],
    [GISFeature, 'find'],
    [GISFeature, 'findById'],
    [ForestRecord, 'find'],
    [WildlifeRecord, 'find'],
    [Inspection, 'find'],
  ].map(([model, method]) => [model, method, model[method]]);
  process.env.JWT_SECRET = jwtSecret;

  const wildlifeId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439012');
  const reportId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439013');
  const sourceQueries = { forests: [], wildlife: [], inspections: [] };
  User.findById = (id) => ({
    select: async () => ({ id, role: id, isActive: true }),
  });
  GISFeature.find = () => queryResult(sourceRecords.gisFeatures || []);
  GISFeature.findById = async (id) => ({
    _id: id,
    name: 'Before',
    type: 'Other',
    geometry: { type: 'Point', coordinates: [82.3518, 17.8707] },
    properties: {},
    save: async () => {},
  });
  ForestRecord.find = (filter) => {
    sourceQueries.forests.push(filter);
    return queryResult(sourceRecords.forests || []);
  };
  const wildlifeDocuments = wildlifeRecords || [{
    _id: wildlifeId,
    speciesName: 'Tiger',
    scientificName: 'Panthera tigris',
    conservationStatus: 'Endangered',
    populationEstimate: 1,
    coordinates: { longitude: 82.3518, latitude: 17.8707 },
    reports: [{
      _id: reportId,
      reportType: 'Sighting',
      reportedAt: new Date('2026-01-01T00:00:00.000Z'),
      description: 'Sighting recorded',
      coordinates: { longitude: 82.3518, latitude: 17.8707 },
    }],
  }];
  WildlifeRecord.find = (filter) => {
    sourceQueries.wildlife.push(filter);
    return queryResult(wildlifeDocuments);
  };
  Inspection.find = (filter) => {
    sourceQueries.inspections.push(filter);
    return queryResult(sourceRecords.inspections || []);
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/gis', gisRoutes);
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/gis`;

  try {
    await run({ baseUrl, wildlifeId: String(wildlifeId), reportId: String(reportId), sourceQueries });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    for (const [model, method, original] of originals) model[method] = original;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

function authCookie(role) {
  const token = jwt.sign({ sub: role }, jwtSecret);
  return `accessToken=${token}`;
}

test('GIS layer responses identify source records without exposing user fields', async () => {
  await withGisServer(async ({ baseUrl, wildlifeId, reportId }) => {
    const response = await fetch(`${baseUrl}/layers`, { headers: { Cookie: authCookie('Admin') } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.total, 2);
    assert.deepEqual(body.items.map((feature) => feature.sourceRecord.kind), ['WildlifeRecord', 'WildlifeRecord']);
    assert.equal(body.items[0].sourceRecord.id, wildlifeId);
    assert.equal(body.items[1].sourceRecord.id, wildlifeId);
    assert.equal(body.items[1].sourceRecord.reportId, reportId);
    assert.equal(body.items[0].sourceRecord.name, 'Tiger');
    assert.equal(body.items[1].sourceRecord.reportType, 'Sighting');
    assert.equal(body.items[1].properties.description, 'Sighting recorded');
    assert.equal(JSON.stringify(body).includes('password'), false);
  });
});

test('GIS forest layer search includes stored classification without changing role scope', async () => {
  const forest = {
    _id: '507f1f77bcf86cd799439031',
    name: 'North reserve',
    location: 'North district',
    forestType: 'Evergreen',
    forestClass: 'Reserved',
    status: 'Healthy',
    areaHectares: 240,
    boundary: {
      type: 'Polygon',
      coordinates: [[[82, 17], [83, 17], [83, 18], [82, 17]]],
    },
  };
  await withGisServer(async ({ baseUrl, sourceQueries }) => {
    const response = await fetch(`${baseUrl}/layers?q=reserved`, { headers: { Cookie: authCookie('Forest Officer') } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(sourceQueries.forests[0].$or[3].forestClass.$regex, 'reserved');
    assert.equal(body.items[0].properties.forestClass, 'Reserved');
    assert.equal(body.items[0].sourceRecord.forestClass, 'Reserved');
    assert.equal(body.items[0].sourceRecord.areaHectares, 240);
  }, [], { forests: [forest] });
});

test('GIS location search includes valid MultiPolygon features', async () => {
  const feature = {
    _id: featureId,
    name: 'Two-part reserve',
    type: 'Forest',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [[[10, 10], [10.1, 10], [10.1, 10.1], [10, 10]]],
        [[[10.2, 10.2], [10.3, 10.2], [10.3, 10.3], [10.2, 10.2]]],
      ],
    },
    properties: {},
  };
  await withGisServer(async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/layers?latitude=10.05&longitude=10.05&radiusKm=20`, {
      headers: { Cookie: authCookie('Admin') },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.total, 1);
    assert.equal(body.items[0].geometry.type, 'MultiPolygon');
  }, null, { gisFeatures: [feature] });
});

test('GIS layer responses preserve each supported stored geometry type', async () => {
  const geometries = [
    { type: 'Point', coordinates: [10, 10] },
    { type: 'Polygon', coordinates: [[[10, 10], [10.1, 10], [10.1, 10.1], [10, 10]]] },
    {
      type: 'MultiPolygon',
      coordinates: [
        [[[10, 10], [10.1, 10], [10.1, 10.1], [10, 10]]],
        [[[10.2, 10.2], [10.3, 10.2], [10.3, 10.3], [10.2, 10.2]]],
      ],
    },
  ];
  const features = geometries.map((geometry, index) => ({
    _id: `507f1f77bcf86cd7994390${index + 1}`,
    name: `Stored geometry ${index + 1}`,
    type: 'Other',
    geometry,
    properties: {},
  }));

  await withGisServer(async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/layers`, { headers: { Cookie: authCookie('Admin') } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.items.map((feature) => feature.geometry), geometries);
  }, [], { gisFeatures: features });
});

test('GIS location search skips legacy features with invalid geometry instead of failing', async () => {
  const features = [
    { _id: '507f1f77bcf86cd799439041', name: 'Missing geometry', type: 'Other', geometry: null, properties: {} },
    { _id: '507f1f77bcf86cd799439042', name: 'Unsupported geometry', type: 'Other', geometry: { type: 'Feature' }, properties: {} },
    { _id: '507f1f77bcf86cd799439043', name: 'Malformed point', type: 'Other', geometry: { type: 'Point', coordinates: [181, 91] }, properties: {} },
    { _id: '507f1f77bcf86cd799439044', name: 'Valid point', type: 'Other', geometry: { type: 'Point', coordinates: [10, 10] }, properties: {} },
  ];

  await withGisServer(async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/layers?latitude=10&longitude=10&radiusKm=10`, {
      headers: { Cookie: authCookie('Admin') },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.items.map((feature) => feature.name), ['Valid point']);
  }, [], { gisFeatures: features });
});

test('deleted Wildlife source records do not produce dangling GIS layer features', async () => {
  await withGisServer(async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/layers`, { headers: { Cookie: authCookie('Admin') } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { items: [], total: 0 });
  }, []);
});

test('GIS derived layers enforce source-module roles and inspector assignment scope', async () => {
  const forest = {
    _id: '507f1f77bcf86cd799439021',
    name: 'Forest source',
    location: 'North',
    coordinates: { longitude: 82, latitude: 17 },
  };
  const inspection = {
    _id: '507f1f77bcf86cd799439022',
    title: 'Inspection source',
    status: 'Scheduled',
    incidentType: 'None',
    coordinates: { longitude: 83, latitude: 18 },
  };

  await withGisServer(async ({ baseUrl, sourceQueries }) => {
    const fetchLayers = async (role) => {
      const response = await fetch(`${baseUrl}/layers`, { headers: { Cookie: authCookie(role) } });
      assert.equal(response.status, 200);
      return (await response.json()).items;
    };

    const adminLayers = await fetchLayers('Admin');
    assert.deepEqual(new Set(adminLayers.map((feature) => feature.type)), new Set(['Forest', 'Wildlife', 'Inspection']));

    const forestOfficerLayers = await fetchLayers('Forest Officer');
    assert.deepEqual(new Set(forestOfficerLayers.map((feature) => feature.type)), new Set(['Forest', 'Wildlife', 'Inspection']));

    const wildlifeOfficerLayers = await fetchLayers('Wildlife Officer');
    assert.deepEqual(new Set(wildlifeOfficerLayers.map((feature) => feature.type)), new Set(['Forest', 'Wildlife']));

    const inspectorLayers = await fetchLayers('Forest Inspector');
    assert.deepEqual(new Set(inspectorLayers.map((feature) => feature.type)), new Set(['Forest', 'Inspection']));
    assert.deepEqual(sourceQueries.inspections.at(-1), { inspector: 'Forest Inspector' });
    assert.equal(sourceQueries.wildlife.length, 3);
  }, null, { forests: [forest], inspections: [inspection] });
});

test('GIS feature PATCH enforces the existing role allowlist and rejects derived feature ids', async () => {
  await withGisServer(async ({ baseUrl }) => {
    for (const role of authorizedRoles) {
      const response = await fetch(`${baseUrl}/features/${featureId}`, {
        method: 'PATCH',
        headers: { Cookie: authCookie(role), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `${role} updated` }),
      });
      assert.equal(response.status, 200, `${role} should retain GIS edit access`);
    }

    const forbidden = await fetch(`${baseUrl}/features/${featureId}`, {
      method: 'PATCH',
      headers: { Cookie: authCookie('Community Member'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauthorized update' }),
    });
    assert.equal(forbidden.status, 403);

    const derived = await fetch(`${baseUrl}/features/wildlife-${featureId}-${featureId}`, {
      method: 'PATCH',
      headers: { Cookie: authCookie('Wildlife Officer'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Derived feature update' }),
    });
    assert.equal(derived.status, 400);
  });
});
