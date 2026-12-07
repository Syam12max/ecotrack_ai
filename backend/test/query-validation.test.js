const test = require('node:test');
const assert = require('node:assert/strict');
const GISFeature = require('../models/GISFeature');
const { createListQuery } = require('../utils/listQuery');
const { onlyFields, parseNumber } = require('../utils/request');
const { validateCoordinates, validateGeometry } = require('../utils/geo');

test('list queries return bounded pagination, escaped search, filters, and whitelisted sort', () => {
  const options = createListQuery(
    { page: '2', pageSize: '50', q: 'forest.*', status: 'Healthy', sortBy: 'createdAt', order: 'desc' },
    {
      searchFields: ['name', 'location'],
      filters: { status: (value) => (value === 'Healthy' ? value : undefined) },
      sortFields: ['name', 'createdAt'],
      defaultSort: 'name',
    }
  );

  assert.equal(options.page, 2);
  assert.equal(options.pageSize, 50);
  assert.deepEqual(options.sort, { createdAt: -1 });
  assert.equal(options.filter.status, 'Healthy');
  assert.equal(options.filter.$or[0].name.$regex, 'forest\\.\\*');
});

test('list queries reject invalid pagination and sort inputs', () => {
  const config = { sortFields: ['name'], defaultSort: 'name' };
  assert.throws(() => createListQuery({ page: '0' }, config), { statusCode: 400 });
  assert.throws(() => createListQuery({ pageSize: '101' }, config), { statusCode: 400 });
  assert.throws(() => createListQuery({ sortBy: 'password' }, config), { statusCode: 400 });
});

test('coordinates enforce geographic ranges and complete coordinate pairs', () => {
  assert.doesNotThrow(() => validateCoordinates({ latitude: '35.2', longitude: '74.1' }));
  assert.throws(() => validateCoordinates({ latitude: 91, longitude: 74 }), { statusCode: 400 });
  assert.throws(() => validateCoordinates({ latitude: 35 }), { statusCode: 400 });
  assert.throws(() => validateCoordinates({ latitude: null, longitude: 0 }), { statusCode: 400 });
  assert.throws(() => validateCoordinates({ latitude: ' ', longitude: 0 }), { statusCode: 400 });
});

test('numeric input rejects blank values and enforces integer fields', () => {
  assert.throws(() => parseNumber('', 'treesPlanted', { integer: true, minimum: 0 }), { statusCode: 400 });
  assert.throws(() => parseNumber(2.5, 'treesPlanted', { integer: true, minimum: 0 }), { statusCode: 400 });
  assert.equal(parseNumber('12', 'treesPlanted', { integer: true, minimum: 0 }), 12);
});

test('record field allowlists reject audit history supplied as editable record data', () => {
  assert.throws(() => onlyFields({ activities: [{ reportedBy: 'untrusted' }] }, ['name']), { statusCode: 400 });
});

test('GeoJSON geometry accepts valid Point, Polygon, and MultiPolygon structures', () => {
  assert.doesNotThrow(() => validateGeometry({ type: 'Point', coordinates: [74.1, 35.2] }));
  assert.doesNotThrow(() => validateGeometry({ type: 'Point', coordinates: [82.3518, 17.8707] }));
  assert.doesNotThrow(() => validateGeometry({ type: 'Point', coordinates: ['74.1', '35.2'] }));
  assert.doesNotThrow(() => validateGeometry({
    type: 'Polygon',
    coordinates: [[[74, 35], [75, 35], [75, 36], [74, 36], [74, 35]]],
  }));
  assert.doesNotThrow(() => validateGeometry({
    type: 'MultiPolygon',
    coordinates: [
      [[[74, 35], [75, 35], [75, 36], [74, 35]]],
      [[[80, 40], [81, 40], [81, 41], [80, 40]]],
    ],
  }));
});

test('GeoJSON geometry rejects missing, null, malformed, and unsupported geometries', () => {
  assert.throws(() => validateGeometry(undefined), { statusCode: 400 });
  assert.throws(() => validateGeometry(null), { statusCode: 400 });
  assert.throws(() => validateGeometry({ type: 'Feature', geometry: { type: 'Point', coordinates: [74, 35] } }), { statusCode: 400 });
  assert.throws(() => validateGeometry({ type: 'Point', coordinates: [181, 35.2] }), { statusCode: 400 });
  assert.throws(() => validateGeometry({ type: 'Point', coordinates: null }), { statusCode: 400 });
  assert.throws(() => validateGeometry({
    type: 'Polygon',
    coordinates: [[[74, 35], [75, 35], [75, 36], [74, 36]]],
  }), { statusCode: 400 });
  assert.throws(() => validateGeometry({
    type: 'MultiPolygon',
    coordinates: [[[[74, 35], [75, 35], [75, 36], [74, 36]]]],
  }), { statusCode: 400 });
});

test('GIS feature model rejects out-of-range stored geometry', async () => {
  const feature = new GISFeature({
    name: 'Invalid feature',
    type: 'Other',
    geometry: { type: 'Point', coordinates: [181, 91] },
  });
  await assert.rejects(feature.validate());
});

test('GIS feature model accepts every supported geometry type and rejects an unsupported type', async () => {
  const geometries = [
    { type: 'Point', coordinates: [74, 35] },
    { type: 'Polygon', coordinates: [[[74, 35], [75, 35], [75, 36], [74, 35]]] },
    {
      type: 'MultiPolygon',
      coordinates: [
        [[[74, 35], [75, 35], [75, 36], [74, 35]]],
        [[[80, 40], [81, 40], [81, 41], [80, 40]]],
      ],
    },
  ];

  for (const [index, geometry] of geometries.entries()) {
    const feature = new GISFeature({ name: `Feature ${index}`, type: 'Forest', geometry });
    await assert.doesNotReject(feature.validate());
  }

  const unsupportedFeature = new GISFeature({
    name: 'Unsupported feature',
    type: 'Forest',
    geometry: { type: 'Feature', coordinates: {} },
  });
  await assert.rejects(unsupportedFeature.validate());
});
