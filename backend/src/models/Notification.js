const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  type: {
    type: String,
    required: true,
    enum: [
      "incident.created",
      "incident.high_risk",
      "incident.assigned",
      "incident.verified",
      "incident.rejected",
      "ai.analysis_completed",
      "field_task.assigned",
      "field_task.updated",
      "custom"
    ]
  },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  severity: {
    type: String,
    required: true,
    enum: ["info", "low", "medium", "high", "critical"],
    default: "info"
  },
  isRead: { type: Boolean, default: false, required: true },
  readAt: { type: Date, default: null },
  relatedModel: {
    type: String,
    enum: ["Forest", "Incident", "AIAnalysis", "Prediction", "Report", "FieldTask"],
    default: null
  },
  relatedId: { type: mongoose.Schema.Types.ObjectId, default: null }
}, {
  collection: "notifications",
  strict: false,
  timestamps: true
});

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ relatedModel: 1, relatedId: 1 });

module.exports = mongoose.models.Notification ||
  mongoose.model("Notification", notificationSchema);
