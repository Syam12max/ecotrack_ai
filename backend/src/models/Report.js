const mongoose = require("mongoose");

const reportSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  reportType: {
    type: String,
    required: true,
    enum: [
      "forests",
      "incidents",
      "predictions",
      "ai_analyses",
      "field_tasks",
      "officer_activity",
      "monthly_incidents"
    ]
  },
  format: { type: String, required: true, enum: ["csv", "pdf"] },
  status: {
    type: String,
    required: true,
    enum: ["prepared", "generated", "failed"],
    default: "prepared"
  },
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
  recordCount: { type: Number, min: 0, required: true, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  generatedAt: { type: Date, default: null }
}, {
  collection: "reports",
  strict: false,
  timestamps: true
});

reportSchema.index({ createdBy: 1, createdAt: -1 });
reportSchema.index({ reportType: 1, status: 1, createdAt: -1 });

module.exports = mongoose.models.Report ||
  mongoose.model("Report", reportSchema);
