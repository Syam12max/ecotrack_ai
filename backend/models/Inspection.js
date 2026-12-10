const mongoose = require('mongoose');

const coordinatesSchema = new mongoose.Schema(
  {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  { _id: false }
);

const evidenceSchema = new mongoose.Schema(
  {
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true, min: 1 },
    uploadedAt: { type: Date, required: true, default: Date.now },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false }
);

const inspectionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    forestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ForestRecord', required: true },
    forestRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'ForestRecord' },
    inspector: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    scheduledAt: Date,
    status: { type: String, enum: ['Scheduled', 'In Progress', 'Completed', 'Cancelled'], default: 'Scheduled' },
    observations: { type: String, trim: true },
    findings: { type: String, trim: true },
    recommendations: { type: String, trim: true },
    incidentType: { type: String, enum: ['None', 'Illegal Logging', 'Encroachment', 'Fire', 'Other'], default: 'None' },
    severity: { type: String, enum: ['Low', 'Moderate', 'High', 'Critical'] },
    coordinates: coordinatesSchema,
    evidence: { type: [evidenceSchema], default: [] },
  },
  { timestamps: true }
);

inspectionSchema.index({ forestId: 1 });
inspectionSchema.index({ inspector: 1, status: 1 });

module.exports = mongoose.model('Inspection', inspectionSchema);
