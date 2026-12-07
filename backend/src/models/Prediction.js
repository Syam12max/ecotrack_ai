const mongoose = require("mongoose");

const predictionSchema = new mongoose.Schema({
  detectionType: { type: String, required: true, trim: true, maxlength: 80 },
  detectedObjects: [mongoose.Schema.Types.Mixed],
  confidence: { type: Number, min: 0, max: 1, default: null },
  modelName: { type: String, required: true, trim: true, maxlength: 120 },
  modelProfile: { type: String, enum: ["generic", "forest"], default: "generic" },
  analysisStatus: { type: String, required: true, trim: true, maxlength: 40 },
  analysisId: { type: mongoose.Schema.Types.ObjectId, ref: "AIAnalysis", default: null },
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", default: null },
  forestId: { type: mongoose.Schema.Types.ObjectId, ref: "Forest", default: null },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  imageUrl: { type: String, trim: true, maxlength: 2048, default: null },
  imageName: { type: String, trim: true, maxlength: 255, default: null },
  imageType: { type: String, enum: ["image/jpeg", "image/png"], default: null },
  imageSize: { type: Number, min: 0, max: 10 * 1024 * 1024, default: null },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  location: mongoose.Schema.Types.Mixed
}, {
  collection: "ai_predictions",
  strict: false,
  timestamps: true
});

predictionSchema.index({ detectionType: 1, createdAt: -1 });
predictionSchema.index({ submittedBy: 1, createdAt: -1 });
predictionSchema.index({ analysisId: 1 });
predictionSchema.index({ forestId: 1 });
predictionSchema.index({ incidentId: 1 });

module.exports = mongoose.models.Prediction ||
  mongoose.model("Prediction", predictionSchema);
