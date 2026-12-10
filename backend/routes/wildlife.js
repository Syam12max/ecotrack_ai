const express = require('express');
const mongoose = require('mongoose');
const WildlifeRecord = require('../models/WildlifeRecord');
const ForestRecord = require('../models/ForestRecord');
const { authenticate, authorize } = require('../middleware/auth');
const { createListQuery, findPage, badRequest } = require('../utils/listQuery');
const { onlyFields, parseObjectId, requireText, parseNumber } = require('../utils/request');
const { validateCoordinates } = require('../utils/geo');
const { validateReportInput, requireSeverityForReport } = require('../utils/wildlifeReports');

const router = express.Router();
const readRoles = ['Admin', 'Wildlife Officer', 'Forest Officer'];
const writeRoles = ['Admin', 'Wildlife Officer'];
const fields = ['speciesName', 'scientificName', 'forestId', 'conservationStatus', 'populationEstimate', 'habitatArea', 'sightings', 'notes', 'coordinates'];

function validateWildlifeInput(input, partial = false) {
  if (!partial || input.speciesName !== undefined) input.speciesName = requireText(input.speciesName, 'speciesName');
  if (!partial || input.forestId !== undefined) input.forestId = parseObjectId(input.forestId, 'forestId');
  if (input.populationEstimate !== undefined) {
    input.populationEstimate = parseNumber(input.populationEstimate, 'populationEstimate', { minimum: 0 });
  }
  if (input.sightings !== undefined) {
    input.sightings = parseNumber(input.sightings, 'sightings', { integer: true, minimum: 0 });
  }
  if (input.coordinates !== undefined) validateCoordinates(input.coordinates);
  return input;
}

router.use(authenticate);

router.get('/conservation-statuses', authorize(...readRoles), async (req, res, next) => {
  try {
    const values = await WildlifeRecord.distinct('conservationStatus');
    const items = [...new Set(values
      .filter((value) => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

router.get('/', authorize(...readRoles), async (req, res, next) => {
  try {
    const options = createListQuery(req.query, {
      searchFields: ['speciesName', 'scientificName', 'conservationStatus', 'habitatArea', 'notes'],
      filters: {
        forestId: (value) => (mongoose.isValidObjectId(value) ? value : undefined),
        conservationStatus: (value) => value,
      },
      sortFields: ['speciesName', 'populationEstimate', 'sightings', 'createdAt'],
      defaultSort: 'speciesName',
    });
    if (req.query.recordId !== undefined) {
      options.filter = { _id: parseObjectId(req.query.recordId, 'recordId') };
    }
    res.json(await findPage(WildlifeRecord, options, { populate: [{ path: 'createdBy', select: 'name role' }, { path: 'forestId', select: 'name location' }] }));
  } catch (error) {
    next(error);
  }
});

router.post('/', authorize(...writeRoles), async (req, res, next) => {
  try {
    const input = validateWildlifeInput(onlyFields(req.body, fields));
    if (!await ForestRecord.exists({ _id: input.forestId })) return res.status(400).json({ message: 'forestId does not reference an existing forest' });
    res.status(201).json(await WildlifeRecord.create({ ...input, createdBy: req.user.id }));
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'wildlife id');
    const input = validateWildlifeInput(onlyFields(req.body, fields), true);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');
    if (input.forestId && !await ForestRecord.exists({ _id: input.forestId })) {
      return res.status(400).json({ message: 'forestId does not reference an existing forest' });
    }
    const record = await WildlifeRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Wildlife record not found' });
    Object.assign(record, input);
    await record.save();
    res.json(record);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'wildlife id');
    const record = await WildlifeRecord.findByIdAndDelete(id);
    if (!record) return res.status(404).json({ message: 'Wildlife record not found' });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.post('/:id/reports', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'wildlife id');
    const input = validateReportInput(onlyFields(req.body, ['reportType', 'reportedAt', 'populationCount', 'severity', 'description', 'coordinates', 'resolved']));
    requireSeverityForReport(input.reportType, input.severity);
    const record = await WildlifeRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Wildlife record not found' });
    record.reports.push({ ...input, reportedBy: req.user.id });
    await record.save();
    res.status(201).json(record.reports[record.reports.length - 1]);
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/reports/:reportId', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'wildlife id');
    const reportId = parseObjectId(req.params.reportId, 'report id');
    const input = validateReportInput(onlyFields(req.body, ['reportType', 'reportedAt', 'populationCount', 'severity', 'description', 'coordinates', 'resolved']), true);
    if (!Object.keys(input).length) throw badRequest('At least one editable field is required');
    const record = await WildlifeRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Wildlife record not found' });
    const report = record.reports.id(reportId);
    if (!report) return res.status(404).json({ message: 'Wildlife report not found' });
    requireSeverityForReport(input.reportType || report.reportType, input.severity === undefined ? report.severity : input.severity);
    Object.assign(report, input);
    await record.save();
    res.json(report);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id/reports/:reportId', authorize(...writeRoles), async (req, res, next) => {
  try {
    const id = parseObjectId(req.params.id, 'wildlife id');
    const reportId = parseObjectId(req.params.reportId, 'report id');
    const record = await WildlifeRecord.findById(id);
    if (!record) return res.status(404).json({ message: 'Wildlife record not found' });
    const report = record.reports.id(reportId);
    if (!report) return res.status(404).json({ message: 'Wildlife report not found' });
    report.deleteOne();
    await record.save();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
