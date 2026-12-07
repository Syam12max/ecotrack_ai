const mongoose = require("mongoose");

const fieldEvidenceSchema = new mongoose.Schema({
  fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  filename: { type: String, required: true, trim: true, maxlength: 255 },
  contentType: { type: String, enum: ["image/jpeg", "image/png"], required: true },
  size: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
  notes: { type: String, trim: true, maxlength: 2000, default: "" },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  uploadedAt: { type: Date, required: true, default: Date.now }
});

const fieldTaskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 4000 },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", required: true },
  forestId: { type: mongoose.Schema.Types.ObjectId, ref: "Forest", default: null },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  assignedAt: { type: Date, default: null },
  priority: {
    type: String,
    enum: ["low", "medium", "high", "urgent"],
    default: "medium",
    required: true
  },
  status: {
    type: String,
    enum: ["unassigned", "assigned", "accepted", "in_progress", "completed", "cancelled"],
    default: "unassigned",
    required: true
  },
  dueAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  evidence: { type: [fieldEvidenceSchema], default: [] },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
  collection: "field_tasks",
  timestamps: true
});

fieldTaskSchema.index({ assignedTo: 1, status: 1, dueAt: 1 });
fieldTaskSchema.index({ incidentId: 1, createdAt: -1 });
fieldTaskSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.FieldTask ||
  mongoose.model("FieldTask", fieldTaskSchema);
