const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  action: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", default: null },
  relatedModel: {
    type: String,
    enum: ["Forest", "Incident", "AIAnalysis", "Prediction", "User", "FieldTask"],
    default: null
  },
  relatedId: { type: mongoose.Schema.Types.ObjectId, default: null },
  isRead: { type: Boolean, default: false, required: true }
}, {
  collection: "audit_logs",
  timestamps: true
});

auditLogSchema.index({ userId:  1, createdAt: -1 });
auditLogSchema.index({ incidentId: 1, createdAt: -1 });
auditLogSchema.index({ isRead: 1, createdAt: -1 });
auditLogSchema.index({ relatedModel: 1, relatedId: 1, createdAt: -1 });

module.exports = mongoose.models.AuditLog ||
  mongoose.model("AuditLog", auditLogSchema);
