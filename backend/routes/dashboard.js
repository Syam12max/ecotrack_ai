const express = require('express');
const ForestRecord = require('../models/ForestRecord');
const WildlifeRecord = require('../models/WildlifeRecord');
const Inspection = require('../models/Inspection');
const GISFeature = require('../models/GISFeature');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

async function groupByStatus(model, filter = {}) {
  return model.aggregate([
    { $match: filter },
    { $group: { _id: '$status', count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
}

router.get('/summary', authenticate, async (req, res, next) => {
  try {
    const role = req.user.role;
    const canReadWildlife = ['Admin', 'Wildlife Officer', 'Forest Officer'].includes(role);
    const canReadAllInspections = ['Admin', 'Forest Officer'].includes(role);
    const inspectionFilter = role === 'Forest Inspector' ? { inspector: req.user._id } : {};
    const queries = [
      ForestRecord.countDocuments(),
      canReadWildlife ? WildlifeRecord.countDocuments() : Promise.resolve(0),
      Inspection.countDocuments(inspectionFilter),
      GISFeature.countDocuments(),
      groupByStatus(ForestRecord),
      groupByStatus(Inspection, inspectionFilter),
      Inspection.countDocuments({ ...inspectionFilter, incidentType: { $in: ['Illegal Logging', 'Encroachment', 'Fire', 'Other'] } }),
      canReadWildlife
        ? WildlifeRecord.countDocuments({ reports: { $elemMatch: { reportType: { $in: ['Conflict', 'Incident'] } } } })
        : Promise.resolve(0),
      ForestRecord.find().select('name createdAt status').sort({ createdAt: -1 }).limit(5).lean(),
      canReadWildlife
        ? WildlifeRecord.find().select('speciesName createdAt conservationStatus').sort({ createdAt: -1 }).limit(5).lean()
        : Promise.resolve([]),
      Inspection.find(inspectionFilter).select('title createdAt status incidentType').sort({ createdAt: -1 }).limit(5).lean(),
    ];
    if (!canReadAllInspections && role !== 'Forest Inspector') {
      queries[2] = Promise.resolve(0);
      queries[5] = Promise.resolve([]);
      queries[6] = Promise.resolve(0);
      queries[10] = Promise.resolve([]);
    }

    const [
      forests,
      wildlife,
      inspections,
      gisFeatures,
      forestsByStatus,
      inspectionsByStatus,
      inspectionIncidents,
      wildlifeIncidents,
      forestRecords,
      wildlifeRecords,
      inspectionRecords,
    ] = await Promise.all(queries);

    const recentActivities = [
      ...forestRecords.map((record) => ({ id: `forest-${record._id}`, type: 'Forest', title: record.name, detail: record.status, at: record.createdAt })),
      ...wildlifeRecords.map((record) => ({ id: `wildlife-${record._id}`, type: 'Wildlife', title: record.speciesName, detail: record.conservationStatus, at: record.createdAt })),
      ...inspectionRecords.map((record) => ({ id: `inspection-${record._id}`, type: 'Inspection', title: record.title, detail: record.incidentType === 'None' ? record.status : record.incidentType, at: record.createdAt })),
    ]
      .sort((left, right) => new Date(right.at) - new Date(left.at))
      .slice(0, 8);

    res.json({
      forests,
      wildlife,
      inspections,
      gisFeatures,
      forestsByStatus,
      inspectionsByStatus,
      incidents: { inspections: inspectionIncidents, wildlife: wildlifeIncidents, total: inspectionIncidents + wildlifeIncidents },
      recentActivities,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
