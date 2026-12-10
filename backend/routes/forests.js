const express = require('express');
const ForestRecord = require('../models/ForestRecord');
const WildlifeRecord = require('../models/WildlifeRecord');
const Inspection = require('../models/Inspection');
const { authenticate, authorize } = require('../middleware/auth');
const { createListQuery, findPage, badRequest } = require('../utils/listQuery');
const { onlyFields, parseObjectId, requireText, parseNumber } = require('../utils/request');
const { validateCoordinates, validatePolygon } = require('../utils/geo');

const router = express.Router();
const readRoles = ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'];
const writeRoles = ['Admin', 'Forest Officer'];
const forestStatuses = ['Healthy', 'At Risk', 'Critical'];
const fields = ['name', 'location', 'areaHectares', 'forestType', 'forestClass', 'status', 'description', 'coordinates', 'boundary'];

function validateForestInput(input, partial = false) {
  if (!partial || input.name !== undefined) input.name = requireText(input.name, 'name');
  if (!partial || input.location !== undefined) input.location = requireText(input.location, 'location');
  if (input.status !== undefined && !forestStatuses.includes(input.status)) throw badRequest('status is invalid');
  if (input.areaHectares !== undefined) input.areaHectares = parseNumber(input.areaHectares, 'areaHectares', { minimum: 0 });
  if (input.coordinates !== undefined) validateCoordinates(input.coordinates);
  if (input.boundary !== undefined && input.boundary !== null) {
    if (input.boundary.type !== 'Polygon') throw badRequest('boundary.type must be Polygon');
    validatePolygon(input.boundary.coordinates, 'boundary.coordinates');
  }
  return input;
}

function validatePlantationInput(input, partial = false) {
  if (!partial || input.speciesName !== undefined) input.speciesName = requireText(input.speciesName, 'speciesName');
  if (!partial || input.treesPlanted !== undefined) {
    input.treesPlanted = parseNumber(input.treesPlanted, 'treesPlanted', { integer: true, minimum: 0 });
  }
  if (input.plantedAt !== undefined && input.plantedAt !== '' && Number.isNaN(Date.parse(input.plantedAt))) {
    throw badRequest('plantedAt must be a valid date');
  }
  if (input.plantedAt === '') input.plantedAt = undefined;
  return input;
}

function validateActivityInput(input) {
  input.activityType = requireText(input.activityType, 'activityType');
  input.description = requireText(input.description, 'description');
  if (input.occurredAt !== undefined && input.occurredAt !== '' && Number.isNaN(Date.parse(input.occurredAt))) {
    throw badRequest('occurredAt must be a valid date');
  }
  if (input.occurredAt === '') input.occurredAt = undefined;
  return input;
}

router.use(authenticate);

router.get('/', authorize(...readRoles), async (req, res, next) => {
  try {
    const options = createListQuery(req.query, {
      searchFields: ['name', 'location', 'forestType', 'forestClass'],
      filters: {
        status: (value) => (forestStatuses.includes(value) ? value : undefined),
      },
      sortFields: ['name', 'location', 'areaHectares', 'status', 'createdAt'],
      defaultSort: 'name',
    });
    res.json(await findPage(ForestRecord, options, { populate: { path: 'createdBy', select: 'name role' } }));
  } catch (error) {
    next(error);
  }
});

router.post('/', authorize(...writeRoles), async (req, res, next) => {
  try {
    const input = validateForestInput(onlyFields(req.body, fields));
    const record = await ForestRecord.create({ ...input, createdBy: req.user.id });
    res.status(201).json(record);
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'forest id');
    const input = validateForestInput(onlyFields(req.body, fields), true);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');
    const record = await ForestRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Forest record not found' });
    Object.assign(record, input);
    await record.save();
    res.json(record);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'forest id');
    const [wildlife, inspections] = await Promise.all([
      WildlifeRecord.exists({ forestId: id }),
      Inspection.exists({ forestId: id }),
    ]);
    if (wildlife || inspections) return res.status(409).json({ message: 'Forest has linked wildlife or inspection records and cannot be deleted' });
    const record = await ForestRecord.findByIdAndDelete(id);
    if (!record) return res.status(404).json({ message: 'Forest record not found' });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post('/:id/plantations', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'forest id');
    const input = validatePlantationInput(onlyFields(req.body, ['speciesName', 'treesPlanted', 'plantedAt', 'notes']));
    const record = await ForestRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Forest record not found' });
    record.plantations.push(input);
    await record.save();
    res.status(201).json(record.plantations[record.plantations.length - 1]);
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/plantations/:plantationId', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'forest id');
    const plantationId = parseObjectId(req.params.plantationId, 'plantation id');
    const input = validatePlantationInput(onlyFields(req.body, ['speciesName', 'treesPlanted', 'plantedAt', 'notes']), true);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');
    const record = await ForestRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Forest record not found' });
    const plantation = record.plantations.id(plantationId);
    if (!plantation) return res.status(404).json({ message: 'Plantation record not found' });
    Object.assign(plantation, input);
    await record.save();
    res.json(plantation);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id/plantations/:plantationId', authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'forest id');
    const plantationId = parseObjectId(req.params.plantationId, 'plantation id');
    const record = await ForestRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Forest record not found' });
    const plantation = record.plantations.id(plantationId);
    if (!plantation) return res.status(404).json({ message: 'Plantation record not found' });
    plantation.deleteOne();
    await record.save();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post('/:id/activities', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'forest id');
    const input = validateActivityInput(onlyFields(req.body, ['activityType', 'description', 'occurredAt']));
    const record = await ForestRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Forest record not found' });
    record.activities.push({ ...input, reportedBy: req.user.id });
    await record.save();
    res.status(201).json(record.activities[record.activities.length - 1]);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
