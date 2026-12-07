const mongoose = require("mongoose");

const sectionSchema = new mongoose.Schema({
  sectionNumber: { type: String, required: true, trim: true, maxlength: 40 },
  title: { type: String, trim: true, maxlength: 240, default: "" },
  summary: { type: String, trim: true, maxlength: 2000, default: "" },
  officialSourceUrl: { type: String, trim: true, maxlength: 2048, default: "" },
  sourceReference: { type: String, trim: true, maxlength: 240, default: "" }
}, { _id: false });

const legalActSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 240 },
  shortTitle: { type: String, trim: true, maxlength: 160, default: "" },
  jurisdiction: {
    type: String,
    required: true,
    enum: ["India Central", "Telangana"]
  },
  category: {
    type: String,
    required: true,
    enum: ["forest", "wildlife", "environment", "land", "fire", "other"]
  },
  year: { type: Number, min: 1800, max: 2200, default: null },
  actNumber: { type: String, trim: true, maxlength: 80, default: "" },
  summary: { type: String, trim: true, maxlength: 2000, default: "" },
  sourceAuthority: { type: String, required: true, trim: true, maxlength: 160 },
  officialSourceUrl: { type: String, required: true, trim: true, maxlength: 2048 },
  sourceReference: { type: String, required: true, trim: true, maxlength: 240 },
  sourceStatus: {
    type: String,
    enum: ["pending", "verified"],
    default: "pending",
    required: true
  },
  sourceVerifiedAt: { type: Date, default: null },
  sourceVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  sections: { type: [sectionSchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
  collection: "legal_acts",
  timestamps: true
});

legalActSchema.index({ jurisdiction: 1, category: 1, year: -1 });
legalActSchema.index({ title: "text", shortTitle: "text", "sections.title": "text" });

module.exports = mongoose.models.LegalAct ||
  mongoose.model("LegalAct", legalActSchema);
