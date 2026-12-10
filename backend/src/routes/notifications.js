const express = require("express");
const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const Incident = require("../models/Incident");
const User = require("../models/User");
const { requireAuth, requireRole } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");
const { createIncidentAlert } = require("../services/incidentAlertService");

const router = express.Router();
const notificationTypes = new Set([
  "incident.created",
  "incident.high_risk",
  "ai.analysis_completed",
  "custom"
]);
const severities = new Set(["info", "low", "medium", "high", "critical"]);

router.use(requireAuth);

function isAdmin(user) {
  return ["admin", "super_admin"].includes(user.role);
}

function recipientScope(req) {
  return { recipient: req.authUser._id };
}

router.get("/", async (req, res, next) => {
  if (req.query.unread !== undefined && !["true", "false"].includes(req.query.unread)) {
    return res.status(400).json({ success: false, message: "Invalid unread filter." });
  }
  try {
    const filter = recipientScope(req);
    if (req.query.unread !== undefined) filter.isRead = req.query.unread !== "true";
    const notifications = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    return res.json({ success: true, data: notifications });
  } catch (error) {
    return next(error);
  }
});

router.get("/history", async (req, res, next) => {
  const filter = recipientScope(req);
  if (req.query.unread !== undefined) {
    if (!["true", "false"].includes(req.query.unread)) {
      return res.status(400).json({ success: false, message: "Invalid unread filter." });
    }
    filter.isRead = req.query.unread !== "true";
  }
  if (typeof req.query.type === "string" && req.query.type.trim()) {
    if (!notificationTypes.has(req.query.type.trim())) {
      return res.status(400).json({ success: false, message: "Unsupported notification type." });
    }
    filter.type = req.query.type.trim();
  }

  const createdAt = {};
  for (const [parameter, operator] of [["from", "$gte"], ["to", "$lte"]]) {
    if (req.query[parameter] !== undefined) {
      const date = new Date(req.query[parameter]);
      if (Number.isNaN(date.getTime())) {
        return res.status(400).json({ success: false, message: `Invalid ${parameter} date.` });
      }
      createdAt[operator] = date;
    }
  }
  if (Object.keys(createdAt).length) filter.createdAt = createdAt;

  const requestedLimit = Number(req.query.limit);
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 200)
    : 50;
  try {
    const notifications = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return res.json({ success: true, data: notifications });
  } catch (error) {
    return next(error);
  }
});

router.put("/:id/read", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid notification ID." });
  }
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...recipientScope(req) },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: "after", runValidators: true }
    );
    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification was not found." });
    }
    return res.json({ success: true, data: notification });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/incidents/:incidentId/alert",
  requireRole("admin", "analyst", "forest_officer"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.incidentId)) {
      return res.status(400).json({ success: false, message: "Invalid incident ID." });
    }
    try {
      const incident = await Incident.findById(req.params.incidentId);
      if (!incident) {
        return res.status(404).json({ success: false, message: "Incident was not found." });
      }
      const highRisk = ["high", "critical"].includes(incident.severity);
      const recipientCount = await createIncidentAlert({
        incident,
        createdBy: req.authUser._id,
        type: highRisk ? "incident.high_risk" : "incident.created",
        title: highRisk ? "High-risk forest incident" : "Forest incident alert",
        message: `${incident.category} incident at ${incident.locationName}.`,
        severity: incident.severity || "info"
      });
      if (!recipientCount) {
        return res.status(409).json({
          success: false,
          message: "No active assigned officer, reporter, or administrator could receive this alert."
        });
      }
      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "incident.alert_sent",
        description: `Sent an alert for ${incident.category} incident at ${incident.locationName}.`,
        incidentId: incident._id,
        relatedModel: "Incident",
        relatedId: incident._id
      });
      return res.status(201).json({
        success: true,
        data: { incidentId: incident._id, recipientCount },
        ...(auditWarning ? { warning: auditWarning } : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.post("/", requireRole("admin", "analyst"), async (req, res, next) => {
  const { recipientId, type, title, message, severity, relatedModel, relatedId } = req.body || {};
  const targetId = recipientId || req.authUser._id;
  const normalizedTitle = typeof title === "string" ? title.trim() : "";
  const normalizedMessage = typeof message === "string" ? message.trim() : "";
  if (
    !mongoose.isValidObjectId(targetId) ||
    !notificationTypes.has(type) ||
    !normalizedTitle || normalizedTitle.length > 160 ||
    !normalizedMessage || normalizedMessage.length > 2000 ||
    !severities.has(severity || "info") ||
    (relatedModel && !["Forest", "Incident", "AIAnalysis", "Prediction", "Report"].includes(relatedModel)) ||
    (relatedId && !mongoose.isValidObjectId(relatedId))
  ) {
    return res.status(400).json({
      success: false,
      message: "Provide a valid recipient, type, title, message, severity, and optional related record."
    });
  }
  if (!isAdmin(req.authUser) && String(targetId) !== String(req.authUser._id)) {
    return res.status(403).json({
      success: false,
      message: "Only administrators can create notifications for another user."
    });
  }

  try {
    const recipientExists = await User.exists({ _id: targetId, isActive: true });
    if (!recipientExists) {
      return res.status(404).json({ success: false, message: "Active notification recipient was not found." });
    }
    const notification = await Notification.create({
      recipient: targetId,
      createdBy: req.authUser._id,
      type,
      title: normalizedTitle,
      message: normalizedMessage,
      severity: severity || "info",
      relatedModel: relatedModel || null,
      relatedId: relatedId || null
    });
    return res.status(201).json({ success: true, data: notification });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid notification ID." });
  }
  try {
    const notification = await Notification.findOne({
      _id: req.params.id,
      ...recipientScope(req)
    }).lean();
    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification was not found." });
    }
    return res.json({ success: true, data: notification });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid notification ID." });
  }
  const updates = {};
  const body = req.body || {};
  if (Object.prototype.hasOwnProperty.call(body, "isRead")) {
    if (typeof body.isRead !== "boolean") {
      return res.status(400).json({ success: false, message: "Notification read state must be boolean." });
    }
    updates.isRead = body.isRead;
    updates.readAt = body.isRead ? new Date() : null;
  }
  if (isAdmin(req.authUser) || req.authUser.role === "analyst") {
    for (const field of ["title", "message"]) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        const value = typeof body[field] === "string" ? body[field].trim() : "";
        const maxLength = field === "title" ? 160 : 2000;
        if (!value || value.length > maxLength) {
          return res.status(400).json({ success: false, message: `Notification ${field} is invalid.` });
        }
        updates[field] = value;
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, "severity")) {
      if (!severities.has(body.severity)) {
        return res.status(400).json({ success: false, message: "Unsupported notification severity." });
      }
      updates.severity = body.severity;
    }
  } else if (Object.keys(body).some(field => field !== "isRead")) {
    return res.status(403).json({
      success: false,
      message: "Recipients can only change a notification's read state."
    });
  }
  if (!Object.keys(updates).length) {
    return res.status(400).json({ success: false, message: "Provide notification fields to update." });
  }

  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...recipientScope(req) },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );
    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification was not found." });
    }
    return res.json({ success: true, data: notification });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid notification ID." });
  }
  try {
    const notification = await Notification.findOneAndDelete({
      _id: req.params.id,
      ...recipientScope(req)
    });
    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification was not found." });
    }
    return res.json({ success: true, message: "Notification deleted." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
