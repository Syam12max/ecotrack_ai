const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const FieldTask = require("../models/FieldTask");
const Incident = require("../models/Incident");
const Forest = require("../models/Forest");
const User = require("../models/User");
const Notification = require("../models/Notification");
const AuditLog = require("../models/AuditLog");
const { requireAuth, requireRole } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");

const router = express.Router();
const taskStatuses = new Set([
  "unassigned",
  "assigned",
  "accepted",
  "in_progress",
  "completed",
  "cancelled"
]);
const taskPriorities = new Set(["low", "medium", "high", "urgent"]);
const MAX_EVIDENCE_FILE_SIZE = 10 * 1024 * 1024;
const allowedEvidenceTypes = new Set(["image/jpeg", "image/png"]);
const managers = new Set(["admin", "super_admin", "analyst", "forest_officer"]);
const operators = ["admin", "analyst", "forest_officer", "field_staff"];

router.use(requireAuth, requireRole(...operators));

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_EVIDENCE_FILE_SIZE,
    files: 1
  },
  fileFilter: (req, file, callback) => {
    if (allowedEvidenceTypes.has(file.mimetype)) {
      return callback(null, true);
    }
    return callback(new Error("Choose a JPG, JPEG, or PNG image."));
  }
});

function parseEvidenceUpload(req, res, next) {
  evidenceUpload.single("image")(req, res, error => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        success: false,
        message: "Evidence image size must be 10 MB or less."
      });
    }
    return res.status(400).json({
      success: false,
      message: error.message || "The evidence image upload could not be read."
    });
  });
}

function hasValidImageSignature(file) {
  if (file.mimetype === "image/jpeg") {
    return file.buffer.length >= 3 &&
      file.buffer[0] === 0xff &&
      file.buffer[1] === 0xd8 &&
      file.buffer[2] === 0xff;
  }
  if (file.mimetype === "image/png") {
    return file.buffer.length >= 8 &&
      file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  return false;
}

function getEvidenceBucket() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return null;
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: "field_evidence"
  });
}

function uploadEvidenceFile(bucket, file, metadata) {
  return new Promise((resolve, reject) => {
    const stream = bucket.openUploadStream(file.filename, { metadata });
    stream.once("error", reject);
    stream.once("finish", () => resolve(stream.id));
    stream.end(file.buffer);
  });
}

function isManager(user) {
  return managers.has(user.role);
}

function taskScope(user) {
  return isManager(user) ? {} : { assignedTo: user._id };
}

function escapedSearch(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function findAccessibleTask(id, user) {
  if (!mongoose.isValidObjectId(id)) return null;
  return FieldTask.findOne({ _id: id, ...taskScope(user) });
}

async function appendTaskAudit(userId, action, description, task) {
  return recordAuditLog({
    userId,
    action: `field_task.${action}`,
    description,
    incidentId: task.incidentId,
    relatedModel: "FieldTask",
    relatedId: task._id
  });
}

async function notifyAssignee(task, actorId) {
  if (!task.assignedTo) return null;
  try {
    await Notification.create({
      recipient: task.assignedTo,
      createdBy: actorId,
      type: "field_task.assigned",
      title: "Field task assigned",
      message: `You have been assigned: ${task.title}`,
      severity: task.priority === "urgent" ? "high" : "info",
      relatedModel: "FieldTask",
      relatedId: task._id
    });
    return null;
  } catch (error) {
    console.error("Field task notification could not be stored:", error.message);
    return "The task was saved, but its notification could not be stored.";
  }
}

async function resolveStatus(req, res, next, task, status) {
  if (!taskStatuses.has(status) || status === "unassigned") {
    return res.status(400).json({ success: false, message: "Unsupported task status." });
  }
  if (!isManager(req.authUser)) {
    if (String(task.assignedTo) !== String(req.authUser._id) ||
      !["accepted", "in_progress", "completed"].includes(status)) {
      return res.status(403).json({
        success: false,
        message: "You may update only your assigned task to an operational status."
      });
    }
  }
  if (status !== "completed" && task.status === "completed") {
    return res.status(409).json({
      success: false,
      message: "A completed task cannot be reopened through the status API."
    });
  }

  task.status = status;
  task.completedAt = status === "completed" ? new Date() : null;
  task.lastUpdatedBy = req.authUser._id;
  try {
    await task.save();
    const auditWarning = await appendTaskAudit(
      req.authUser._id,
      status === "completed" ? "completed" : "status_updated",
      `Changed field task "${task.title}" to ${status}.`,
      task
    );
    return res.json({
      success: true,
      data: task,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
}

router.get("/assignees", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  try {
    const users = await User.find({
      role: { $in: ["field_staff", "forest_officer"] },
      isActive: true
    }).select("_id name email role").sort({ name: 1 }).lean();
    return res.json({ success: true, data: users });
  } catch (error) {
    return next(error);
  }
});

router.get("/", async (req, res, next) => {
  const filter = taskScope(req.authUser);
  if (typeof req.query.status === "string" && req.query.status !== "all") {
    if (!taskStatuses.has(req.query.status)) {
      return res.status(400).json({ success: false, message: "Unsupported task status filter." });
    }
    filter.status = req.query.status;
  }
  if (typeof req.query.incidentId === "string") {
    if (!mongoose.isValidObjectId(req.query.incidentId)) {
      return res.status(400).json({ success: false, message: "Invalid incident ID." });
    }
    filter.incidentId = req.query.incidentId;
  }
  if (isManager(req.authUser) && typeof req.query.assignedTo === "string") {
    if (!mongoose.isValidObjectId(req.query.assignedTo)) {
      return res.status(400).json({ success: false, message: "Invalid assignee ID." });
    }
    filter.assignedTo = req.query.assignedTo;
  }
  try {
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const term = new RegExp(escapedSearch(req.query.search.trim()), "i");
      const incidents = await Incident.find({
        $or: [{ category: term }, { locationName: term }, { description: term }]
      }).select("_id").lean();
      const incidentIds = incidents.map(incident => incident._id);
      filter.$or = [{ title: term }, { description: term }, { incidentId: { $in: incidentIds } }];
    }
    const tasks = await FieldTask.find(filter)
      .populate("assignedTo", "_id name email role")
      .populate("assignedBy", "_id name role")
      .populate("incidentId", "_id category status severity locationName district")
      .populate("forestId", "_id name district")
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    return res.json({ success: true, data: tasks });
  } catch (error) {
    return next(error);
  }
});

router.post("/", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  const body = req.body || {};
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const priority = body.priority || "medium";
  if (!title || title.length > 160 || !description || description.length > 4000 ||
    !mongoose.isValidObjectId(body.incidentId) || !taskPriorities.has(priority)) {
    return res.status(400).json({
      success: false,
      message: "Provide a task title, description, valid incident, and supported priority."
    });
  }
  const dueAt = body.dueAt ? new Date(body.dueAt) : null;
  if (body.dueAt && Number.isNaN(dueAt.getTime())) {
    return res.status(400).json({ success: false, message: "Invalid task due date." });
  }
  try {
    const incident = await Incident.findById(body.incidentId).select("_id forestId");
    if (!incident) {
      return res.status(400).json({ success: false, message: "Referenced incident was not found." });
    }
    const forestId = body.forestId || incident.forestId || null;
    if (forestId && (!mongoose.isValidObjectId(forestId) || !(await Forest.exists({ _id: forestId })))) {
      return res.status(400).json({ success: false, message: "Referenced forest was not found." });
    }
    let assignedTo = null;
    if (body.assignedTo) {
      if (!mongoose.isValidObjectId(body.assignedTo)) {
        return res.status(400).json({ success: false, message: "Invalid task assignee." });
      }
      const assignee = await User.findOne({
        _id: body.assignedTo,
        role: { $in: ["field_staff", "forest_officer"] },
        isActive: true
      }).select("_id");
      if (!assignee) {
        return res.status(400).json({
          success: false,
          message: "The selected field assignee is not active or was not found."
        });
      }
      assignedTo = assignee._id;
    }
    const task = await FieldTask.create({
      title,
      description,
      incidentId: incident._id,
      forestId,
      assignedTo,
      assignedBy: req.authUser._id,
      assignedAt: assignedTo ? new Date() : null,
      priority,
      status: assignedTo ? "assigned" : "unassigned",
      dueAt,
      lastUpdatedBy: req.authUser._id
    });
    const warnings = [
      await appendTaskAudit(
        req.authUser._id,
        "created",
        `Created field task "${task.title}".`,
        task
      ),
      await notifyAssignee(task, req.authUser._id)
    ].filter(Boolean);
    return res.status(201).json({
      success: true,
      data: task,
      ...(warnings.length ? { warning: warnings.join(" ") } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id/history", async (req, res, next) => {
  try {
    const task = await findAccessibleTask(req.params.id, req.authUser);
    if (!task) {
      return res.status(
        mongoose.isValidObjectId(req.params.id) ? 404 : 400
      ).json({
        success: false,
        message: mongoose.isValidObjectId(req.params.id)
          ? "Field task was not found."
          : "Invalid task ID."
      });
    }
    const entries = await AuditLog.find({
      relatedModel: "FieldTask",
      relatedId: task._id
    }).sort({ createdAt: -1 }).limit(200).lean();
    return res.json({ success: true, data: entries });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid task ID." });
    }
    const task = await FieldTask.findOne({
      _id: req.params.id,
      ...taskScope(req.authUser)
    })
      .populate("assignedTo", "_id name email role")
      .populate("assignedBy", "_id name role")
      .populate("incidentId", "_id category status severity locationName district")
      .populate("forestId", "_id name district")
      .lean();
    if (!task) {
      return res.status(404).json({ success: false, message: "Field task was not found." });
    }
    return res.json({ success: true, data: task });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id/assign", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.body?.assignedTo)) {
    return res.status(400).json({ success: false, message: "Provide valid task and assignee IDs." });
  }
  try {
    const assignee = await User.findOne({
      _id: req.body.assignedTo,
      role: { $in: ["field_staff", "forest_officer"] },
      isActive: true
    }).select("_id");
    if (!assignee) {
      return res.status(400).json({
        success: false,
        message: "The selected field assignee is not active or was not found."
      });
    }
    const task = await FieldTask.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: "Field task was not found." });
    }
    if (task.status === "completed" || task.status === "cancelled") {
      return res.status(409).json({ success: false, message: "Completed or cancelled tasks cannot be reassigned." });
    }
    task.assignedTo = assignee._id;
    task.assignedBy = req.authUser._id;
    task.assignedAt = new Date();
    task.status = "assigned";
    task.lastUpdatedBy = req.authUser._id;
    await task.save();
    const warnings = [
      await appendTaskAudit(
        req.authUser._id,
        "assigned",
        `Assigned field task "${task.title}".`,
        task
      ),
      await notifyAssignee(task, req.authUser._id)
    ].filter(Boolean);
    return res.json({
      success: true,
      data: task,
      ...(warnings.length ? { warning: warnings.join(" ") } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  const body = req.body || {};
  const updates = {};
  if (Object.prototype.hasOwnProperty.call(body, "title")) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 160) {
      return res.status(400).json({ success: false, message: "Task title is invalid." });
    }
    updates.title = title;
  }
  if (Object.prototype.hasOwnProperty.call(body, "description")) {
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (!description || description.length > 4000) {
      return res.status(400).json({ success: false, message: "Task description is invalid." });
    }
    updates.description = description;
  }
  if (Object.prototype.hasOwnProperty.call(body, "priority")) {
    if (!taskPriorities.has(body.priority)) {
      return res.status(400).json({ success: false, message: "Unsupported task priority." });
    }
    updates.priority = body.priority;
  }
  if (Object.prototype.hasOwnProperty.call(body, "dueAt")) {
    const dueAt = body.dueAt ? new Date(body.dueAt) : null;
    if (body.dueAt && Number.isNaN(dueAt.getTime())) {
      return res.status(400).json({ success: false, message: "Invalid task due date." });
    }
    updates.dueAt = dueAt;
  }
  if (!Object.keys(updates).length) {
    return res.status(400).json({ success: false, message: "Provide task fields to update." });
  }
  try {
    const task = await findAccessibleTask(req.params.id, req.authUser);
    if (!task) {
      return res.status(
        mongoose.isValidObjectId(req.params.id) ? 404 : 400
      ).json({
        success: false,
        message: mongoose.isValidObjectId(req.params.id)
          ? "Field task was not found."
          : "Invalid task ID."
      });
    }
    if (!isManager(req.authUser) && task.status === "completed") {
      return res.status(409).json({ success: false, message: "Completed tasks cannot be changed." });
    }
    Object.assign(task, updates, { lastUpdatedBy: req.authUser._id });
    await task.save();
    const auditWarning = await appendTaskAudit(
      req.authUser._id,
      "updated",
      `Updated field task "${task.title}".`,
      task
    );
    return res.json({
      success: true,
      data: task,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id/status", async (req, res, next) => {
  try {
    const task = await findAccessibleTask(req.params.id, req.authUser);
    if (!task) {
      return res.status(
        mongoose.isValidObjectId(req.params.id) ? 404 : 400
      ).json({
        success: false,
        message: mongoose.isValidObjectId(req.params.id)
          ? "Field task was not found."
          : "Invalid task ID."
      });
    }
    return resolveStatus(req, res, next, task, req.body?.status);
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/complete", async (req, res, next) => {
  try {
    const task = await findAccessibleTask(req.params.id, req.authUser);
    if (!task) {
      return res.status(
        mongoose.isValidObjectId(req.params.id) ? 404 : 400
      ).json({
        success: false,
        message: mongoose.isValidObjectId(req.params.id)
          ? "Field task was not found."
          : "Invalid task ID."
      });
    }
    return resolveStatus(req, res, next, task, "completed");
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/evidence", parseEvidenceUpload, async (req, res, next) => {
  try {
    const task = await findAccessibleTask(req.params.id, req.authUser);
    if (!task) {
      return res.status(
        mongoose.isValidObjectId(req.params.id) ? 404 : 400
      ).json({
        success: false,
        message: mongoose.isValidObjectId(req.params.id)
          ? "Field task was not found."
          : "Invalid task ID."
      });
    }
    if (String(task.assignedTo) !== String(req.authUser._id)) {
      return res.status(403).json({
        success: false,
        message: "Only the assigned field worker can submit evidence for this task."
      });
    }
    if (!req.file || !hasValidImageSignature(req.file)) {
      return res.status(400).json({
        success: false,
        message: "Provide a valid JPG or PNG evidence image."
      });
    }

    const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
    if (notes.length > 2000) {
      return res.status(400).json({ success: false, message: "Evidence notes are too long." });
    }

    const rawLatitude = req.body?.latitude;
    const rawLongitude = req.body?.longitude;
    const hasLatitude = rawLatitude !== "" && rawLatitude !== undefined;
    const hasLongitude = rawLongitude !== "" && rawLongitude !== undefined;
    if (hasLatitude !== hasLongitude) {
      return res.status(400).json({
        success: false,
        message: "Enter both latitude and longitude, or leave both empty."
      });
    }
    const latitude = hasLatitude ? Number(rawLatitude) : null;
    const longitude = hasLongitude ? Number(rawLongitude) : null;
    if (hasLatitude && (
      !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180
    )) {
      return res.status(400).json({
        success: false,
        message: "Evidence coordinates must be valid latitude/longitude values."
      });
    }

    const bucket = getEvidenceBucket();
    if (!bucket) {
      return res.status(503).json({
        success: false,
        message: "MongoDB is unavailable, so field evidence cannot be saved."
      });
    }

    const filename = (req.file.originalname || "field-evidence")
      .replace(/[\\/]/g, "_")
      .replace(/[\r\n"]/g, "_")
      .slice(0, 255);
    let fileId;
    try {
      fileId = await uploadEvidenceFile(bucket, {
        ...req.file,
        filename
      }, {
        taskId: String(task._id),
        uploadedBy: String(req.authUser._id),
        contentType: req.file.mimetype
      });
      task.evidence.push({
        fileId,
        filename,
        contentType: req.file.mimetype,
        size: req.file.size,
        notes,
        latitude,
        longitude,
        uploadedBy: req.authUser._id,
        uploadedAt: new Date()
      });
      task.lastUpdatedBy = req.authUser._id;
      await task.save();
    } catch (error) {
      if (fileId) {
        try {
          await bucket.delete(fileId);
        } catch (cleanupError) {
          console.error("Field evidence upload cleanup failed:", cleanupError.message);
        }
      }
      return next(error);
    }

    const evidence = task.evidence[task.evidence.length - 1];
    const auditWarning = await appendTaskAudit(
      req.authUser._id,
      "evidence_submitted",
      `Submitted evidence for field task "${task.title}".`,
      task
    );
    return res.status(201).json({
      success: true,
      data: {
        _id: evidence._id,
        filename: evidence.filename,
        contentType: evidence.contentType,
        size: evidence.size,
        notes: evidence.notes,
        latitude: evidence.latitude,
        longitude: evidence.longitude,
        uploadedBy: evidence.uploadedBy,
        uploadedAt: evidence.uploadedAt,
        downloadUrl: `/api/field-tasks/${task._id}/evidence/${evidence._id}`
      },
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id/evidence/:evidenceId", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.evidenceId)) {
    return res.status(400).json({ success: false, message: "Invalid evidence ID." });
  }
  try {
    const task = await findAccessibleTask(req.params.id, req.authUser);
    if (!task) {
      return res.status(
        mongoose.isValidObjectId(req.params.id) ? 404 : 400
      ).json({
        success: false,
        message: mongoose.isValidObjectId(req.params.id)
          ? "Field task was not found."
          : "Invalid task ID."
      });
    }
    const evidence = (task.evidence || []).find(item =>
      String(item._id) === req.params.evidenceId
    );
    if (!evidence || !allowedEvidenceTypes.has(evidence.contentType)) {
      return res.status(404).json({ success: false, message: "Field evidence was not found." });
    }
    const bucket = getEvidenceBucket();
    if (!bucket) {
      return res.status(503).json({
        success: false,
        message: "MongoDB is unavailable, so field evidence cannot be retrieved."
      });
    }
    const file = await bucket.find({ _id: evidence.fileId }).next();
    if (!file) {
      return res.status(404).json({ success: false, message: "Field evidence was not found." });
    }
    res.set({
      "Content-Type": evidence.contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store"
    });
    const download = bucket.openDownloadStream(evidence.fileId);
    download.once("error", next);
    return download.pipe(res);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
