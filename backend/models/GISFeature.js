const mongoose = require('mongoose');
const { validateGeometry } = require('../utils/geo');

const geometrySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['Point', 'Polygon', 'MultiPolygon'],
      required: true,
    },
    coordinates: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      validate: {
        validator(value) {
          try {
            validateGeometry({ type: this.type, coordinates: value });
            return true;
          } catch {
            return false;
          }
        },
        message: 'Geometry coordinates are invalid',
      },
    },
  },
  { _id: false }
);

const gisFeatureSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['Forest', 'Wildlife', 'Inspection', 'Other'], required: true },
    geometry: { type: geometrySchema, required: true },
    properties: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

gisFeatureSchema.index({ type: 1 });
gisFeatureSchema.index({ name: 1 });

module.exports = mongoose.model('GISFeature', gisFeatureSchema);
