const express = require("express");
const mongoose = require("mongoose");
const Forest = require("../models/Forest");
const Incident = require("../models/Incident");
const AIAnalysis = require("../models/AIAnalysis");
const Notification = require("../models/Notification");
const Prediction = require("../models/Prediction");
const User = require("../models/User");
const { requireAuth, requireRole } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");
const { createIncidentAlert } = require("../services/incidentAlertService");

const router = express.Router();
const incidentCategories = new Set([
  "fire",
  "deforestation",
  "illegal_logging",
  "forest_damage",
  "wildlife",
  "other"
]);
const incidentSeverities = new Set(["low", "medium", "high", "critical"]);
const publicIncidentDefaultSeverity = "medium";
const incidentStatuses = new Set([
  "reported",
  "investigating",
  "in_progress",
  "resolved",
  "closed"
]);
const publicIncidentFields = [
  "_id",
  "category",
  "type",
  "severity",
  "status",
  "description",
  "locationName",
  "district",
  "verificationStatus",
  "rejectionReason",
  "reportedAt",
  "latitude",
  "longitude",
  "createdAt",
  "updatedAt"
];
const forestHealthStatuses = new Set(["healthy", "watch", "degraded", "critical"]);
const forestRiskLevels = new Set(["low", "moderate", "high", "critical"]);

router.use(requireAuth);

function toPublicIncident(incident) {
  return publicIncidentFields.reduce((publicIncident, field) => {
    if (incident[field] !== undefined) publicIncident[field] = incident[field];
    return publicIncident;
  }, {});
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readCoordinates(body) {
  const rawLatitude = body.latitude;
  const rawLongitude = body.longitude;
  const hasLatitude = rawLatitude !== "" && rawLatitude !== null && rawLatitude !== undefined;
  const hasLongitude = rawLongitude !== "" && rawLongitude !== null && rawLongitude !== undefined;
  if (hasLatitude !== hasLongitude) {
    return { error: "Enter both latitude and longitude, or leave both empty." };
  }
  if (!hasLatitude) return { latitude: null, longitude: null };

  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return { error: "Coordinates must be valid latitude/longitude values." };
  }
  return { latitude, longitude };
}

function validPosition(position) {
  return Array.isArray(position) && position.length >= 2 &&
    Number.isFinite(Number(position[0])) && Math.abs(Number(position[0])) <= 180 &&
    Number.isFinite(Number(position[1])) && Math.abs(Number(position[1])) <= 90;
}

function validRing(ring) {
  return Array.isArray(ring) && ring.length >= 4 &&
    ring.every(validPosition) &&
    Number(ring[0][0]) === Number(ring[ring.length - 1][0]) &&
    Number(ring[0][1]) === Number(ring[ring.length - 1][1]);
}

function validPolygonGeometry(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return false;
  if (geometry.type === "Polygon") {
    return geometry.coordinates.length > 0 && geometry.coordinates.every(validRing);
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.length > 0 &&
      geometry.coordinates.every(polygon =>
        Array.isArray(polygon) && polygon.length > 0 && polygon.every(validRing)
      );
  }
  return false;
}

function validBoundary(boundary) {
  if (boundary?.type === "Feature") return validPolygonGeometry(boundary.geometry);
  if (boundary?.type === "FeatureCollection") {
    return Array.isArray(boundary.features) && boundary.features.length > 0 &&
      boundary.features.every(feature => feature?.type === "Feature" &&
        validPolygonGeometry(feature.geometry));
  }
  return validPolygonGeometry(boundary);
}

function readForest(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const district = typeof body.district === "string" ? body.district.trim() : "";
  const forestType = typeof body.forestType === "string" ? body.forestType.trim() : "";
  const areaHectares = Number(body.areaHectares);
  const coordinates = readCoordinates(body);
  const healthScore = body.healthScore === "" || body.healthScore == null
    ? null
    : Number(body.healthScore);
  const healthStatus = body.healthStatus || "";
  const riskLevel = body.riskLevel || "";
  let boundary = body.boundary;

  if (coordinates.error) return { error: coordinates.error };
  if (typeof boundary === "string" && boundary.trim()) {
    try {
      boundary = JSON.parse(boundary);
    } catch {
      return { error: "Forest boundary must be valid GeoJSON." };
    }
  }
  if (boundary != null && boundary !== "") {
    if (!validBoundary(boundary)) {
      return { error: "Forest boundary must be GeoJSON Polygon or MultiPolygon geometry." };
    }
  }
  if (!name || name.length > 160 || !district || district.length > 120 ||
    !forestType || forestType.length > 80 ||
    !Number.isFinite(areaHectares) || areaHectares <= 0 ||
    (healthScore !== null && (!Number.isFinite(healthScore) || healthScore < 0 || healthScore > 100)) ||
    (healthStatus && !forestHealthStatuses.has(healthStatus)) ||
    (riskLevel && !forestRiskLevels.has(riskLevel))) {
    return {
      error: "Provide a forest name, type, district, positive area, valid optional health/risk values, and valid coordinates."
    };
  }

  return {
    value: {
      name,
      forestName: name,
      district,
      forestType,
      areaHectares,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      location: coordinates.latitude === null
        ? null
        : { type: "Point", coordinates: [coordinates.longitude, coordinates.latitude] },
      healthScore,
      healthStatus,
      riskLevel,
      ...(boundary ? { boundary } : {})
    }
  };
}

function readIncident(body, isPublicUser = false) {
  const category = typeof body.category === "string"
    ? body.category.trim().toLowerCase()
    : "";
  const severity = isPublicUser
    ? publicIncidentDefaultSeverity
    : typeof body.severity === "string"
    ? body.severity.trim().toLowerCase()
    : "";
  const status = isPublicUser
    ? "reported"
    : typeof body.status === "string"
    ? body.status.trim().toLowerCase().replace(/\s+/g, "_")
    : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const locationName = typeof body.locationName === "string" ? body.locationName.trim() : "";
  const district = typeof body.district === "string" ? body.district.trim() : "";
  const coordinates = readCoordinates(body);
  const reportedAt = isPublicUser || !body.reportedAt
    ? new Date()
    : new Date(body.reportedAt);
  const forestId = isPublicUser ? null : body.forestId || null;

  if (coordinates.error) return { error: coordinates.error };
  if (!incidentCategories.has(category) ||
    (!isPublicUser && !incidentSeverities.has(severity)) ||
    (!isPublicUser && !incidentStatuses.has(status)) ||
    !description || description.length > 4000 ||
    !locationName || locationName.length > 200 ||
    !district || district.length > 120 ||
    Number.isNaN(reportedAt.getTime())) {
    return {
      error: "Provide a valid category, severity, status, description, location, district, date, and optional coordinates."
    };
  }
  if (forestId && !mongoose.isValidObjectId(forestId)) {
    return { error: "Forest reference is invalid." };
  }

  return {
    value: {
      category,
      type: category,
      severity,
      status,
      description,
      locationName,
      district,
      forestId,
      reportedAt,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      location: coordinates.latitude === null
        ? null
        : { type: "Point", coordinates: [coordinates.longitude, coordinates.latitude] }
    }
  };
}

router.get(
  "/forests",
  requireRole("admin", "analyst", "forest_officer", "viewer"),
  async (req, res, next) => {
  try {
    const filter = {};
    const clauses = [];
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const search = new RegExp(escapeRegex(req.query.search.trim()), "i");
      clauses.push({ $or: [
        { name: search },
        { forestName: search },
        { district: search },
        { forestType: search }
      ] });
    }
    if (typeof req.query.risk === "string" && req.query.risk !== "all") {
      if (!forestRiskLevels.has(req.query.risk)) {
        return res.status(400).json({ success: false, message: "Unsupported forest risk filter." });
      }
      clauses.push({ $or: [
        { riskLevel: req.query.risk },
        { riskStatus: req.query.risk }
      ] });
    }
    if (clauses.length) filter.$and = clauses;
    const forests = await Forest.find(filter).sort({ createdAt: -1 }).limit(500).lean();
    return res.json({ success: true, data: forests });
  } catch (error) {
    return next(error);
  }
});

router.get(
  "/forests/:id",
  requireRole("admin", "analyst", "forest_officer", "viewer"),
  async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid forest ID." });
  }
  try {
    const forest = await Forest.findById(req.params.id).lean();
    if (!forest) {
      return res.status(404).json({ success: false, message: "Forest was not found." });
    }
    return res.json({ success: true, data: forest });
  } catch (error) {
    return next(error);
  }
});

router.post("/forests", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  const result = readForest(req.body || {});
  if (result.error) {
    return res.status(400).json({ success: false, message: result.error });
  }
  try {
    const forest = await Forest.create(result.value);
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "forest.created",
      description: `Created forest record "${forest.name}".`,
      relatedModel: "Forest",
      relatedId: forest._id
    });
    return res.status(201).json({
      success: true,
      data: forest,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.put("/forests/:id", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid forest ID." });
  }
  const result = readForest(req.body || {});
  if (result.error) {
    return res.status(400).json({ success: false, message: result.error });
  }
  try {
    const forest = await Forest.findByIdAndUpdate(
      req.params.id,
      { $set: result.value },
      { returnDocument: "after", runValidators: true }
    );
    if (!forest) {
      return res.status(404).json({ success: false, message: "Forest was not found." });
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "forest.updated",
      description: `Updated forest record "${forest.name}".`,
      relatedModel: "Forest",
      relatedId: forest._id
    });
    return res.json({
      success: true,
      data: forest,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/forests/:id", requireRole("admin"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid forest ID." });
  }
  try {
    const [linkedPredictions, linkedAnalyses] = await Promise.all([
      Prediction.countDocuments({ forestId: req.params.id }),
      AIAnalysis.countDocuments({ forestId: req.params.id })
    ]);
    const linkedIncidents = await Incident.countDocuments({ forestId: req.params.id });
    if (linkedPredictions || linkedAnalyses || linkedIncidents) {
      return res.status(409).json({
        success: false,
        message: "This forest is referenced by incident or AI history records and cannot be deleted."
      });
    }
    const forest = await Forest.findByIdAndDelete(req.params.id);
    if (!forest) {
      return res.status(404).json({ success: false, message: "Forest was not found." });
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "forest.deleted",
      description: `Deleted forest record "${forest.name}".`,
      relatedModel: "Forest",
      relatedId: forest._id
    });
    return res.json({
      success: true,
      message: "Forest record deleted.",
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.get(
  "/incidents",
  requireRole("admin", "analyst", "forest_officer", "viewer", "public_user"),
  async (req, res, next) => {
  try {
    const filter = req.authUser.role === "public_user"
      ? { reportedBy: req.authUser._id }
      : {};
    const category = typeof req.query.category === "string"
      ? req.query.category.trim().toLowerCase()
      : "all";
    const status = typeof req.query.status === "string"
      ? req.query.status.trim().toLowerCase().replace(/\s+/g, "_")
      : "all";
    if (category !== "all") {
      if (!incidentCategories.has(category)) {
        return res.status(400).json({ success: false, message: "Unsupported incident category." });
      }
      filter.$or = [
        { category: new RegExp(`^${category}$`, "i") },
        { type: new RegExp(`^${category}$`, "i") }
      ];
    }
    if (status !== "all") {
      if (!incidentStatuses.has(status)) {
        return res.status(400).json({ success: false, message: "Unsupported incident status." });
      }
      filter.status = new RegExp(`^${status.replace(/_/g, "[ _]")}$`, "i");
    }
    if (typeof req.query.severity === "string" && req.query.severity !== "all") {
      const severity = req.query.severity.trim().toLowerCase();
      if (!incidentSeverities.has(severity)) {
        return res.status(400).json({ success: false, message: "Unsupported incident severity." });
      }
      filter.severity = new RegExp(`^${severity}$`, "i");
    }
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const search = new RegExp(escapeRegex(req.query.search.trim()), "i");
      const searchFilter = {
        $or: [
          { description: search },
          { locationName: search },
          { district: search },
          { category: search },
          { type: search }
        ]
      };
      if (filter.$or) filter.$and = [{ $or: filter.$or }, searchFilter];
      else Object.assign(filter, searchFilter);
      delete filter.$or;
    }
    const isPublicUser = req.authUser.role === "public_user";
    let incidentQuery = Incident.find(filter);
    if (isPublicUser) {
      incidentQuery = incidentQuery.select(publicIncidentFields.join(" "));
    } else {
      incidentQuery = incidentQuery
        .populate("assignedTo", "_id name email role")
        .populate("verifiedBy", "_id name role");
    }
    const incidents = await incidentQuery
      .sort({ reportedAt: -1, createdAt: -1 })
      .limit(500)
      .lean();
    const data = isPublicUser ? incidents.map(toPublicIncident) : incidents;
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
});

router.get(
  "/incidents/assignees",
  requireRole("admin", "analyst"),
  async (req, res, next) => {
    try {
      const users = await User.find({
        role: "forest_officer",
        isActive: true
      }).select("_id name email role").sort({ name: 1 }).lean();
      return res.json({ success: true, data: users });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/incidents/:id",
  requireRole("admin", "analyst", "forest_officer", "viewer", "public_user"),
  async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid incident ID." });
  }
  try {
    const filter = { _id: req.params.id };
    if (req.authUser.role === "public_user") {
      filter.reportedBy = req.authUser._id;
    }
    const isPublicUser = req.authUser.role === "public_user";
    let incidentQuery = Incident.findOne(filter);
    if (isPublicUser) {
      incidentQuery = incidentQuery.select(publicIncidentFields.join(" "));
    } else {
      incidentQuery = incidentQuery
        .populate("assignedTo", "_id name email role")
        .populate("verifiedBy", "_id name role");
    }
    const incident = await incidentQuery.lean();
    if (!incident) {
      return res.status(404).json({ success: false, message: "Incident was not found." });
    }
    return res.json({
      success: true,
      data: isPublicUser ? toPublicIncident(incident) : incident
    });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/incidents/:id/verify",
  requireRole("admin", "analyst", "forest_officer"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid incident ID." });
    }
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    if (note.length > 2000) {
      return res.status(400).json({ success: false, message: "Verification note is too long." });
    }
    try {
      const incident = await Incident.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            verificationStatus: "verified",
            verificationNote: note,
            rejectionReason: null,
            verifiedBy: req.authUser._id,
            verifiedAt: new Date()
          }
        },
        { returnDocument: "after", runValidators: true }
      );
      if (!incident) {
        return res.status(404).json({ success: false, message: "Incident was not found." });
      }
      let warning;
      try {
        await createIncidentAlert({
          incident,
          createdBy: req.authUser._id,
          type: "incident.verified",
          title: "Incident report verified",
          message: `The ${incident.category} incident at ${incident.locationName} was verified.`,
          severity: incident.severity || "info"
        });
      } catch (notificationError) {
        console.error("Incident verification notification failed:", notificationError.message);
        warning = "Incident was verified, but notifications could not be stored.";
      }
      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "incident.verified",
        description: `Verified ${incident.category} incident at ${incident.locationName}.`,
        incidentId: incident._id,
        relatedModel: "Incident",
        relatedId: incident._id
      });
      return res.json({
        success: true,
        data: incident,
        ...([warning, auditWarning].filter(Boolean).length
          ? { warning: [warning, auditWarning].filter(Boolean).join(" ") }
          : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/incidents/:id/reject",
  requireRole("admin", "analyst", "forest_officer"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid incident ID." });
    }
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason || reason.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Provide a rejection reason of no more than 2000 characters."
      });
    }
    try {
      const incident = await Incident.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            verificationStatus: "rejected",
            verificationNote: "",
            rejectionReason: reason,
            verifiedBy: req.authUser._id,
            verifiedAt: new Date()
          }
        },
        { returnDocument: "after", runValidators: true }
      );
      if (!incident) {
        return res.status(404).json({ success: false, message: "Incident was not found." });
      }
      let warning;
      try {
        await createIncidentAlert({
          incident,
          createdBy: req.authUser._id,
          type: "incident.rejected",
          title: "Incident report rejected",
          message: `The ${incident.category} incident at ${incident.locationName} was rejected.`,
          severity: incident.severity || "info"
        });
      } catch (notificationError) {
        console.error("Incident rejection notification failed:", notificationError.message);
        warning = "Incident was rejected, but notifications could not be stored.";
      }
      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "incident.rejected",
        description: `Rejected ${incident.category} incident at ${incident.locationName}.`,
        incidentId: incident._id,
        relatedModel: "Incident",
        relatedId: incident._id
      });
      return res.json({
        success: true,
        data: incident,
        ...([warning, auditWarning].filter(Boolean).length
          ? { warning: [warning, auditWarning].filter(Boolean).join(" ") }
          : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/incidents",
  requireRole("admin", "analyst", "forest_officer", "public_user"),
  async (req, res, next) => {
  const isPublicUser = req.authUser.role === "public_user";
  const result = readIncident(req.body || {}, isPublicUser);
  if (result.error) {
    return res.status(400).json({ success: false, message: result.error });
  }
  try {
    if (result.value.forestId && !(await Forest.exists({ _id: result.value.forestId }))) {
      return res.status(400).json({ success: false, message: "Referenced forest was not found." });
    }
    const incidentData = { ...result.value };
    if (isPublicUser) {
      incidentData.status = "reported";
    }
    const incident = await Incident.create({
      ...incidentData,
      reportedBy: req.authUser._id
    });
    let notificationWarning;
    try {
      const highRisk = ["high", "critical"].includes(incident.severity);
      await Notification.create({
        recipient: req.authUser._id,
        createdBy: req.authUser._id,
        type: highRisk ? "incident.high_risk" : "incident.created",
        title: highRisk ? "High-risk forest alert" : "Forest incident reported",
        message: `${incident.category} reported at ${incident.locationName}.`,
        severity: incident.severity,
        relatedModel: "Incident",
        relatedId: incident._id
      });
    } catch (error) {
      console.error("Incident notification could not be stored:", error.message);
      notificationWarning = "Incident saved, but its notification could not be stored.";
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "incident.created",
      description: `Created ${incident.category} incident at ${incident.locationName}.`,
      incidentId: incident._id,
      relatedModel: "Incident",
      relatedId: incident._id
    });
    const warnings = [notificationWarning, auditWarning].filter(Boolean);
    return res.status(201).json({
      success: true,
      data: incident,
      ...(warnings.length ? { warning: warnings.join(" ") } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.put("/incidents/:id", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid incident ID." });
  }
  const result = readIncident(req.body || {});
  if (result.error) {
    return res.status(400).json({ success: false, message: result.error });
  }
  try {
    if (result.value.forestId && !(await Forest.exists({ _id: result.value.forestId }))) {
      return res.status(400).json({ success: false, message: "Referenced forest was not found." });
    }
    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      { $set: result.value },
      { returnDocument: "after", runValidators: true }
    );
    if (!incident) {
      return res.status(404).json({ success: false, message: "Incident was not found." });
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "incident.updated",
      description: `Updated ${incident.category} incident at ${incident.locationName}.`,
      incidentId: incident._id,
      relatedModel: "Incident",
      relatedId: incident._id
    });
    return res.json({
      success: true,
      data: incident,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/incidents/:id/status", requireRole("admin", "analyst", "forest_officer"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid incident ID." });
  }
  const status = typeof req.body?.status === "string"
    ? req.body.status.trim().toLowerCase().replace(/\s+/g, "_")
    : "";
  if (!incidentStatuses.has(status)) {
    return res.status(400).json({ success: false, message: "Unsupported incident status." });
  }
  try {
    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { returnDocument: "after" }
    );
    if (!incident) {
      return res.status(404).json({ success: false, message: "Incident was not found." });
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "incident.status_updated",
      description: `Changed ${incident.category} incident status to ${incident.status}.`,
      incidentId: incident._id,
      relatedModel: "Incident",
      relatedId: incident._id
    });
    return res.json({
      success: true,
      data: incident,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

router.patch(
  "/incidents/:id/assign",
  requireRole("admin", "analyst"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid incident ID." });
    }
    const assignedTo = req.body?.assignedTo;
    if (!mongoose.isValidObjectId(assignedTo)) {
      return res.status(400).json({ success: false, message: "Select a valid Forest Officer." });
    }
    try {
      const assignee = await User.findOne({
        _id: assignedTo,
        role: "forest_officer",
        isActive: true
      }).select("_id");
      if (!assignee) {
        return res.status(400).json({
          success: false,
          message: "The selected Forest Officer is not active or was not found."
        });
      }
      const incident = await Incident.findByIdAndUpdate(
        req.params.id,
        { $set: { assignedTo: assignee._id, assignedAt: new Date() } },
        { returnDocument: "after", runValidators: true }
      ).populate("assignedTo", "_id name email role");
      if (!incident) {
        return res.status(404).json({ success: false, message: "Incident was not found." });
      }
      let warning;
      try {
        await createIncidentAlert({
          incident,
          createdBy: req.authUser._id,
          type: "incident.assigned",
          title: "Incident assigned",
          message: `The ${incident.category} incident at ${incident.locationName} was assigned to you.`,
          severity: incident.severity || "info"
        });
      } catch (notificationError) {
        console.error("Incident assignment notification failed:", notificationError.message);
        warning = "Incident was assigned, but notifications could not be stored.";
      }
      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "incident.assigned",
        description: `Assigned ${incident.category} incident at ${incident.locationName}.`,
        incidentId: incident._id,
        relatedModel: "Incident",
        relatedId: incident._id
      });
      const warnings = [warning, auditWarning].filter(Boolean);
      return res.json({
        success: true,
        data: incident,
        ...(warnings.length ? { warning: warnings.join(" ") } : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.delete("/incidents/:id", requireRole("admin"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid incident ID." });
  }
  try {
    const [linkedPredictions, linkedAnalyses] = await Promise.all([
      Prediction.countDocuments({ incidentId: req.params.id }),
      AIAnalysis.countDocuments({ incidentId: req.params.id })
    ]);
    if (linkedPredictions || linkedAnalyses) {
      return res.status(409).json({
        success: false,
        message: "This incident is referenced by AI history and cannot be deleted."
      });
    }
    const incident = await Incident.findByIdAndDelete(req.params.id);
    if (!incident) {
      return res.status(404).json({ success: false, message: "Incident was not found." });
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "incident.deleted",
      description: `Deleted ${incident.category} incident at ${incident.locationName}.`,
      incidentId: incident._id,
      relatedModel: "Incident",
      relatedId: incident._id
    });
    return res.json({
      success: true,
      message: "Incident record deleted.",
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
