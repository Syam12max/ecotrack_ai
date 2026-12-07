const mongoose = require('mongoose');

const coordinatesSchema = new mongoose.Schema(
  {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  { _id: false }
);

const wildlifeReportSchema = new mongoose.Schema(
  {
    reportType: { type: String, enum: ['Sighting', 'Population', 'Conflict', 'Incident'], required: true },
    reportedAt: { type: Date, required: true, default: Date.now },
    populationCount: { type: Number, min: 0 },
    severity: { type: String, enum: ['Low', 'Moderate', 'High', 'Critical'] },
    description: { type: String, trim: true, required: true },
    coordinates: coordinatesSchema,
    resolved: { type: Boolean, default: false },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

const wildlifeRecordSchema = new mongoose.Schema(
  {
    speciesName: { type: String, required: true, trim: true },
    forestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ForestRecord', required: true },
    scientificName: { type: String, trim: true },
    conservationStatus: { type: String, trim: true },
    populationEstimate: { type: Number, min: 0 },
    habitatArea: { type: String, trim: true },
    sightings: { type: Number, min: 0, default: 0 },
    notes: { type: String, trim: true },
    coordinates: coordinatesSchema,
    reports: { type: [wildlifeReportSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

wildlifeRecordSchema.index({ forestId: 1 });
wildlifeRecordSchema.index({ speciesName: 1 });

module.exports = mongoose.model('WildlifeRecord', wildlifeRecordSchema);
