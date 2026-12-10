const mongoose = require('mongoose');
const { validatePolygon } = require('../utils/geo');

const coordinatesSchema = new mongoose.Schema(
  {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
  },
  { _id: false }
);

const plantationSchema = new mongoose.Schema(
  {
    speciesName: { type: String, required: true, trim: true },
    treesPlanted: { type: Number, required: true, min: 0 },
    plantedAt: Date,
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

const activitySchema = new mongoose.Schema(
  {
    activityType: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    occurredAt: { type: Date, required: true, default: Date.now },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

const forestRecordSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    areaHectares: { type: Number, min: 0 },
    forestType: { type: String, trim: true },
    status: { type: String, enum: ['Healthy', 'At Risk', 'Critical'], default: 'Healthy' },
    forestClass: { type: String, trim: true },
    description: { type: String, trim: true },
    coordinates: coordinatesSchema,
    boundary: {
      type: {
        type: String,
        enum: ['Polygon'],
      },
      coordinates: {
        type: mongoose.Schema.Types.Mixed,
        validate: {
          validator(value) {
            if (!value) return true;
            try {
              validatePolygon(value, 'boundary.coordinates');
              return true;
            } catch {
              return false;
            }
          },
          message: 'Boundary must contain valid, closed polygon rings',
        },
      },
    },
    plantations: { type: [plantationSchema], default: [] },
    activities: { type: [activitySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

forestRecordSchema.index({ name: 1 });
forestRecordSchema.index({ status: 1 });

module.exports = mongoose.model('ForestRecord', forestRecordSchema);
