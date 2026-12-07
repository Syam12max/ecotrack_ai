const express = require("express");
const mongoose = require("mongoose");
const Report = require("../models/Report");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();
const reportTypes = new Set([
  "forests",
  "incidents",
  "predictions",
  "ai_analyses",
  "field_tasks",
  "officer_activity",
  "monthly_incidents"
]);
const reportFormats = new Set(["csv", "pdf"]);
const reportStatuses = new Set(["prepared", "generated", "failed"]);

router.use(
  requireAuth,
  requireRole("admin", "analyst", "forest_officer", "viewer")
);

function reportScope(req) {
  return ["admin", "super_admin", "analyst", "forest_officer"].includes(req.authUser.role)
    ? {}
    : { createdBy: req.authUser._id };
}

function validFilters(filters) {
  if (filters == null) return true;
  return typeof filters === "object" && !Array.isArray(filters);
}

router.get("/", async (req, res, next) => {
  try {
    const filter = reportScope(req);
    if (typeof req.query.reportType === "string" && req.query.reportType !== "all") {
      if (!reportTypes.has(req.query.reportType)) {
        return res.status(400).json({ success: false, message: "Unsupported report type." });
      }
      filter.reportType = req.query.reportType;
    }
    if (typeof req.query.status === "string" && req.query.status !== "all") {
      if (!reportStatuses.has(req.query.status)) {
        return res.status(400).json({ success: false, message: "Unsupported report status." });
      }
      filter.status = req.query.status;
    }
    const reports = await Report.find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    return res.json({ success: true, data: reports });
  } catch (error) {
    return next(error);
  }
});

router.post("/", async (req, res, next) => {
  const { title, reportType, format, filters, recordCount } = req.body || {};
  const normalizedTitle = typeof title === "string" ? title.trim() : "";
  const count = Number(recordCount);
  if (
    !normalizedTitle || normalizedTitle.length > 120 ||
    !reportTypes.has(reportType) || !reportFormats.has(format) ||
    !validFilters(filters) || !Number.isInteger(count) || count < 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Provide a title, supported report type and format, object filters, and a non-negative record count."
    });
  }

  try {
    const report = await Report.create({
      title: normalizedTitle,
      reportType,
      format,
      filters: filters || {},
      recordCount: count,
      status: "prepared",
      createdBy: req.authUser._id
    });
    return res.status(201).json({ success: true, data: report });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid report ID." });
  }
  try {
    const report = await Report.findOne({
      _id: req.params.id,
      ...reportScope(req)
    }).lean();
    if (!report) {
      return res.status(404).json({ success: false, message: "Report was not found." });
    }
    return res.json({ success: true, data: report });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid report ID." });
  }
  const updates = {};
  if (Object.prototype.hasOwnProperty.call(req.body || {}, "title")) {
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    if (!title || title.length > 120) {
      return res.status(400).json({ success: false, message: "Report title is invalid." });
    }
    updates.title = title;
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, "status")) {
    if (!reportStatuses.has(req.body.status)) {
      return res.status(400).json({ success: false, message: "Unsupported report status." });
    }
    updates.status = req.body.status;
    updates.generatedAt = req.body.status === "generated" ? new Date() : null;
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, "filters")) {
    if (!validFilters(req.body.filters)) {
      return res.status(400).json({ success: false, message: "Report filters must be an object." });
    }
    updates.filters = req.body.filters;
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, "recordCount")) {
    const count = Number(req.body.recordCount);
    if (!Number.isInteger(count) || count < 0) {
      return res.status(400).json({ success: false, message: "Report record count is invalid." });
    }
    updates.recordCount = count;
  }
  if (!Object.keys(updates).length) {
    return res.status(400).json({ success: false, message: "Provide report metadata to update." });
  }

  try {
    const report = await Report.findOneAndUpdate(
      { _id: req.params.id, ...reportScope(req) },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );
    if (!report) {
      return res.status(404).json({ success: false, message: "Report was not found." });
    }
    return res.json({ success: true, data: report });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid report ID." });
  }
  try {
    const report = await Report.findOneAndDelete({
      _id: req.params.id,
      ...reportScope(req)
    });
    if (!report) {
      return res.status(404).json({ success: false, message: "Report was not found." });
    }
    return res.json({ success: true, message: "Report metadata deleted." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
