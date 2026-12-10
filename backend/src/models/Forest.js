const mongoose = require("mongoose");

const forestSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  forestName: { type: String, trim: true, maxlength: 160 },
  forestType: { type: String, required: true, trim: true, maxlength: 80 },
  district: { type: String, required: true, trim: true, maxlength: 120 },
  areaHectares: { type: Number, required: true, min: 0.01 },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  healthScore: { type: Number, min: 0, max: 100, default: null },
  healthStatus: {
    type: String,
    enum: ["", "healthy", "watch", "degraded", "critical"],
    default: ""
  },
  riskLevel: {
    type: String,
    enum: ["", "low", "moderate", "high", "critical"],
    default: ""
  },
  riskStatus: String,
  location: mongoose.Schema.Types.Mixed,
  boundary: mongoose.Schema.Types.Mixed,
  geometry: mongoose.Schema.Types.Mixed
}, {
  collection: "forests",
  strict: false,
  timestamps: true
});

forestSchema.index({ name: 1 });
forestSchema.index({ district: 1, riskLevel: 1 });
forestSchema.index({ forestType: 1 });

module.exports = mongoose.models.Forest ||
  mongoose.model("Forest", forestSchema);
