const mongoose = require("mongoose");

const aiAnalysisSchema = new mongoose.Schema({
  detectionType: { type: String, required: true, trim: true, maxlength: 80 },
  detectedObjects: { type: [mongoose.Schema.Types.Mixed], default: [] },
  confidence: { type: Number, min: 0, max: 1, default: null },
  modelName: { type: String, required: true, trim: true, maxlength: 120 },
  modelProfile: { type: String, enum: ["generic", "forest"], default: "generic" },
  analysisStatus: { type: String, required: true, trim: true, maxlength: 40 },
  forestId: { type: mongoose.Schema.Types.ObjectId, ref: "Forest", default: null },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", default: null },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  predictionId: { type: mongoose.Schema.Types.ObjectId, ref: "Prediction", default: null },
  imageUrl: { type: String, trim: true, maxlength: 2048, default: null },
  imageName: { type: String, trim: true, maxlength: 255, default: null },
  imageType: { type: String, enum: ["image/jpeg", "image/png"], default: null },
  imageSize: { type: Number, min: 0, max: 10 * 1024 * 1024, default: null },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  location: mongoose.Schema.Types.Mixed,
  reviewStatus: {
    type: String,
    enum: ["unreviewed", "confirmed", "false_positive"],
    default: "unreviewed"
  },
  reviewNotes: { type: String, trim: true, maxlength: 2000, default: "" },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: { type: Date, default: null }
}, {
  collection: "aianalyses",
  strict: false,
  timestamps: true
});

aiAnalysisSchema.index({ submittedBy: 1, createdAt: -1 });
aiAnalysisSchema.index({ detectionType: 1, createdAt: -1 });
aiAnalysisSchema.index({ forestId: 1, createdAt: -1 });
aiAnalysisSchema.index({ incidentId: 1 });
aiAnalysisSchema.index({ reviewStatus: 1, createdAt: -1 });

module.exports = mongoose.models.AIAnalysis ||
  mongoose.model("AIAnalysis", aiAnalysisSchema);
