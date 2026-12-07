const mongoose = require("mongoose");

const incidentSchema = new mongoose.Schema({
  category: {
    type: String,
    required: true,
    enum: ["fire", "deforestation", "illegal_logging", "forest_damage", "wildlife", "other"]
  },
  type: String,
  severity: {
    type: String,
    required: true,
    enum: ["low", "medium", "high", "critical"]
  },
  status: {
    type: String,
    required: true,
    enum: ["reported", "investigating", "in_progress", "resolved", "closed"],
    default: "reported"
  },
  description: { type: String, required: true, trim: true, maxlength: 4000 },
  locationName: { type: String, required: true, trim: true, maxlength: 200 },
  district: { type: String, required: true, trim: true, maxlength: 120 },
  forestId: { type: mongoose.Schema.Types.ObjectId, ref: "Forest", default: null },
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  assignedAt: { type: Date, default: null },
  verificationStatus: {
    type: String,
    enum: ["pending", "verified", "rejected"],
    default: "pending",
    required: true
  },
  verificationNote: { type: String, trim: true, maxlength: 2000, default: "" },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  verifiedAt: { type: Date, default: null },
  rejectionReason: { type: String, trim: true, maxlength: 2000, default: null },
  reportedAt: { type: Date, required: true, default: Date.now },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  location: mongoose.Schema.Types.Mixed
}, {
  collection: "incidents",
  strict: false,
  timestamps: true
});

incidentSchema.index({ reportedAt: -1 });
incidentSchema.index({ status: 1, severity: 1 });
incidentSchema.index({ forestId: 1 });
incidentSchema.index({ category: 1, createdAt: -1 });
incidentSchema.index({ assignedTo: 1, status: 1, reportedAt: -1 });
incidentSchema.index({ verificationStatus: 1, reportedAt: -1 });

module.exports = mongoose.models.Incident ||
  mongoose.model("Incident", incidentSchema);
