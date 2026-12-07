const express = require('express');
const mongoose = require('mongoose');
const GISFeature = require('../models/GISFeature');
const ForestRecord = require('../models/ForestRecord');
const WildlifeRecord = require('../models/WildlifeRecord');
const Inspection = require('../models/Inspection');
const { authenticate, authorize } = require('../middleware/auth');
const { createListQuery, findPage, badRequest } = require('../utils/listQuery');
const { onlyFields, parseObjectId, requireText } = require('../utils/request');
const { validateCoordinates, validateGeometry } = require('../utils/geo');

const router = express.Router();
const featureTypes = ['Forest', 'Wildlife', 'Inspection', 'Other'];
const fields = ['name', 'type', 'geometry', 'properties'];

function validateFeatureInput(input, partial = false) {
  if (!partial || input.name !== undefined) input.name = requireText(input.name, 'name');
  if (input.type !== undefined && !featureTypes.includes(input.type)) throw badRequest('type is invalid');
  if (!partial || input.geometry !== undefined) validateGeometry(input.geometry);
  if (input.properties !== undefined && (!input.properties || typeof input.properties !== 'object' || Array.isArray(input.properties))) {
    throw badRequest('properties must be an object');
  }
  return input;
}

function regexFor(search) {
  const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return search ? { $regex: escaped, $options: 'i' } : undefined;
}

function toFeature(type, document, geometry, properties = {}, name = document.name, sourceRecord = null) {
  return {
    id: `${type.toLowerCase()}-${document._id}`,
    name,
    type,
    geometry,
    properties: { ...properties, source: type.toLowerCase() },
    sourceRecord,
  };
}

function makePoint(coordinates) {
  if (!coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)) return null;
  if (coordinates.latitude < -90 || coordinates.latitude > 90 || coordinates.longitude < -180 || coordinates.longitude > 180) return null;
  return { type: 'Point', coordinates: [coordinates.longitude, coordinates.latitude] };
}

function getFeatureCenter(feature) {
  const geometry = feature?.geometry;
  if (!geometry || typeof geometry !== 'object' || Array.isArray(geometry)) return null;
  try {
    validateGeometry(geometry);
  } catch (error) {
    if (error.statusCode === 400) return null;
    throw error;
  }
  if (geometry.type === 'Point') {
    const [longitude, latitude] = geometry.coordinates;
    return { latitude, longitude };
  }
  const outerRings = geometry.type === 'MultiPolygon'
    ? geometry.coordinates.map((polygon) => polygon[0])
    : [geometry.coordinates[0]];
  if (!outerRings?.length || outerRings.some((ring) => !Array.isArray(ring))) return null;
  const points = outerRings.flatMap((ring) => ring.slice(0, -1));
  if (!points.length) return null;
  if (points.some((point) => !Array.isArray(point) || point.length !== 2
    || !Number.isFinite(Number(point[0])) || !Number.isFinite(Number(point[1])))) return null;
  return {
    latitude: points.reduce((sum, point) => sum + Number(point[1]), 0) / points.length,
    longitude: points.reduce((sum, point) => sum + Number(point[0]), 0) / points.length,
  };
}

function distanceKm(first, second) {
  const radians = (value) => (value * Math.PI) / 180;
  const latitudeDelta = radians(second.latitude - first.latitude);
  const longitudeDelta = radians(second.longitude - first.longitude);
  const calculation = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(first.latitude)) * Math.cos(radians(second.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(calculation), Math.sqrt(1 - calculation));
}

router.use(authenticate);

router.get('/features', async (req, res, next) => {
  try {
    const options = createListQuery(req.query, {
      searchFields: ['name'],
      filters: { type: (value) => (featureTypes.includes(value) ? value : undefined) },
      sortFields: ['name', 'type', 'createdAt'],
      defaultSort: 'name',
    });
    res.json(await findPage(GISFeature, options));
  } catch (error) {
    next(error);
  }
});

router.get('/layers', async (req, res, next) => {
  try {
    const type = req.query.type;
    if (type !== undefined && !['Forest', 'Wildlife', 'Inspection', 'Other', 'All'].includes(type)) {
      throw badRequest('type is invalid');
    }
    const search = String(req.query.q || '').trim();
    if (search.length > 100) throw badRequest('Search text cannot exceed 100 characters');
    const pattern = regexFor(search);
    const matcher = search ? new RegExp(pattern.$regex, pattern.$options) : null;
    let location = null;
    if (req.query.latitude !== undefined || req.query.longitude !== undefined) {
      location = { latitude: req.query.latitude, longitude: req.query.longitude };
      validateCoordinates(location, 'location');
    }
    const radiusKm = req.query.radiusKm === undefined ? 50 : Number(req.query.radiusKm);
    if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 5000) throw badRequest('radiusKm must be greater than 0 and no greater than 5000');
    const canReadWildlife = ['Admin', 'Wildlife Officer', 'Forest Officer'].includes(req.user.role);
    const canReadInspections = ['Admin', 'Forest Officer', 'Forest Inspector'].includes(req.user.role);
    const includeType = (itemType) => {
      if (itemType === 'Wildlife' && !canReadWildlife) return false;
      if (itemType === 'Inspection' && !canReadInspections) return false;
      return !type || type === 'All' || type === itemType;
    };
    const inspectionFilter = req.user.role === 'Forest Inspector' ? { inspector: req.user.id } : {};
    const inspectionSearchFilter = pattern
      ? { $or: [{ title: pattern }, { incidentType: pattern }, { findings: pattern }] }
      : {};

    const [stored, forests, wildlife, inspections] = await Promise.all([
      GISFeature.find(type && type !== 'All' ? { type } : {})
        .select('name type geometry properties')
        .limit(5000)
        .lean(),
      includeType('Forest')
        ? ForestRecord.find(pattern ? { $or: [{ name: pattern }, { location: pattern }, { forestType: pattern }, { forestClass: pattern }] } : {})
          .select('name location areaHectares forestType forestClass status coordinates boundary')
          .limit(5000)
          .lean()
        : [],
      includeType('Wildlife')
        ? WildlifeRecord.find(pattern ? { $or: [{ speciesName: pattern }, { scientificName: pattern }, { conservationStatus: pattern }] } : {})
          .select('speciesName scientificName conservationStatus populationEstimate forestId coordinates reports')
          .limit(5000)
          .lean()
        : [],
      includeType('Inspection')
        ? Inspection.find({ ...inspectionFilter, ...inspectionSearchFilter })
          .select('title status incidentType severity forestId coordinates')
          .limit(5000)
          .lean()
        : [],
    ]);

    const items = [];
    for (const feature of stored) {
      if (type && type !== 'All' && feature.type !== type) continue;
      if (matcher && !matcher.test(feature.name)) continue;
      items.push(toFeature(feature.type, feature, feature.geometry, feature.properties || {}, feature.name, {
        kind: 'GISFeature',
        id: String(feature._id),
        name: feature.name,
      }));
    }
    for (const forest of forests) {
      const sourceRecord = {
        kind: 'ForestRecord',
        name: forest.name,
        location: forest.location,
        forestType: forest.forestType,
        forestClass: forest.forestClass,
        status: forest.status,
        areaHectares: forest.areaHectares,
      };
      if (forest.boundary?.coordinates) {
        items.push(toFeature('Forest', forest, { type: 'Polygon', coordinates: forest.boundary.coordinates }, {
          forestType: forest.forestType,
          forestClass: forest.forestClass,
          status: forest.status,
          areaHectares: forest.areaHectares,
        }, forest.name, sourceRecord));
      }
      const point = makePoint(forest.coordinates);
      if (point) items.push(toFeature('Forest', { ...forest, _id: `${forest._id}-location` }, point, {
        forestType: forest.forestType,
        status: forest.status,
      }, forest.name, sourceRecord));
    }
    for (const record of wildlife) {
      const sourceRecord = {
        kind: 'WildlifeRecord',
        id: String(record._id),
        name: record.speciesName,
        scientificName: record.scientificName,
        conservationStatus: record.conservationStatus,
        populationEstimate: record.populationEstimate,
      };
      const point = makePoint(record.coordinates);
      if (point) items.push(toFeature('Wildlife', record, point, {
        speciesName: record.speciesName,
        conservationStatus: record.conservationStatus,
        populationEstimate: record.populationEstimate,
      }, record.speciesName, sourceRecord));
      for (const report of record.reports || []) {
        const reportPoint = makePoint(report.coordinates);
        if (reportPoint) {
          items.push(toFeature('Wildlife', { ...record, _id: `${record._id}-${report._id}` }, reportPoint, {
            speciesName: record.speciesName,
            reportType: report.reportType,
            description: report.description,
            severity: report.severity,
          }, `${record.speciesName} — ${report.reportType}`, {
            ...sourceRecord,
            reportId: String(report._id),
            reportType: report.reportType,
            reportReportedAt: report.reportedAt,
          }));
        }
      }
    }
    for (const inspection of inspections) {
      const point = makePoint(inspection.coordinates);
      if (point) items.push(toFeature('Inspection', inspection, point, {
        status: inspection.status,
        incidentType: inspection.incidentType,
        severity: inspection.severity,
      }, inspection.title, {
        kind: 'Inspection',
        name: inspection.title,
        status: inspection.status,
        incidentType: inspection.incidentType,
        severity: inspection.severity,
      }));
    }
    const filteredItems = location
      ? items.filter((feature) => {
        const center = getFeatureCenter(feature);
        return center && distanceKm(location, center) <= radiusKm;
      })
      : items;
    res.json({ items: filteredItems, total: filteredItems.length });
  } catch (error) {
    next(error);
  }
});

router.post('/features', authorize('Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'), async (req, res, next) => {
  try {
    const input = validateFeatureInput(onlyFields(req.body, fields));
    const feature = await GISFeature.create(input);
    res.status(201).json(feature);
  } catch (error) {
    next(error);
  }
});

router.patch('/features/:id', authorize('Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'feature id');
    const input = validateFeatureInput(onlyFields(req.body, fields), true);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');
    const feature = await GISFeature.findById(id);
    if (!feature) return res.status(404).json({ message: 'GIS feature not found' });
    Object.assign(feature, input);
    await feature.save();
    res.json(feature);
  } catch (error) {
    next(error);
  }
});

router.delete('/features/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'feature id');
    const feature = await GISFeature.findByIdAndDelete(id);
    if (!feature) return res.status(404).json({ message: 'GIS feature not found' });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
