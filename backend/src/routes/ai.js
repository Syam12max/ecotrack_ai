
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("node:path");

const Forest = require("../models/Forest");
const Incident = require("../models/Incident");
const AIAnalysis = require("../models/AIAnalysis");
const Notification = require("../models/Notification");
const Prediction = require("../models/Prediction");

const { analyzeWithAI } = require("../services/aiService");
const { requireAuth, requireRole } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");

const router = express.Router();

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE,
    files: 1
  },
  fileFilter: (req, file, callback) => {
    if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      return callback(null, true);
    }

    callback(new Error("Choose a JPG, JPEG, or PNG image."));
  }
});

function parseImageUpload(req, res, next) {
  upload.single("image")(req, res, error => {
    if (!error) {
      return next();
    }

    if (
      error instanceof multer.MulterError &&
      error.code === "LIMIT_FILE_SIZE"
    ) {
      return res.status(413).json({
        success: false,
        message: "Image size must be 10 MB or less."
      });
    }

    return res.status(400).json({
      success: false,
      message: error.message || "The image upload could not be read."
    });
  });
}

// Analysis history remains submitter-scoped for non-admin roles.
function getRecordAccessFilter(req) {
  const role = req.authUser?.role;

  if (["admin", "super_admin", "analyst"].includes(role)) {
    return {};
  }

  return {
    submittedBy: req.authUser._id
  };
}

function getPredictionAccessFilter(req) {
  if (req.authUser?.role === "forest_officer") {
    // Share operationally linked predictions without exposing unrelated submissions.
    return {
      $and: [{
        $or: [
          { submittedBy: req.authUser._id },
          { forestId: { $ne: null } },
          { incidentId: { $ne: null } }
        ]
      }]
    };
  }

  return getRecordAccessFilter(req);
}

router.use(requireAuth, requireRole("admin", "analyst", "forest_officer", "viewer"));

// GET ALL PREDICTIONS
router.get("/predictions", async (req, res, next) => {
  try {
    const filter = {
      ...getPredictionAccessFilter(req)
    };

    if (
      typeof req.query.category === "string" &&
      req.query.category !== "all"
    ) {
      filter.detectionType = req.query.category;
    }

    if (
      typeof req.query.search === "string" &&
      req.query.search.trim()
    ) {
      const escaped = req.query.search
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      filter.$or = [
        { detectionType: new RegExp(escaped, "i") },
        { modelName: new RegExp(escaped, "i") }
      ];
    }

    if (req.query.from || req.query.to) {
      const createdAt = {};

      if (req.query.from) {
        const from = new Date(req.query.from);

        if (Number.isNaN(from.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid start date."
          });
        }

        createdAt.$gte = from;
      }

      if (req.query.to) {
        const to = new Date(req.query.to);

        if (Number.isNaN(to.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid end date."
          });
        }

        to.setUTCHours(23, 59, 59, 999);
        createdAt.$lte = to;
      }

      if (
        createdAt.$gte &&
        createdAt.$lte &&
        createdAt.$gte > createdAt.$lte
      ) {
        return res.status(400).json({
          success: false,
          message: "Start date cannot be after end date."
        });
      }

      filter.createdAt = createdAt;
    }

    const predictions = await Prediction.find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    return res.json({
      success: true,
      data: predictions
    });
  } catch (error) {
    next(error);
  }
});

// GET ALL ANALYSES
router.get("/analyses", async (req, res, next) => {
  try {
    const filter = {
      ...getRecordAccessFilter(req)
    };

    if (
      typeof req.query.category === "string" &&
      req.query.category !== "all"
    ) {
      filter.detectionType = req.query.category;
    }

    if (
      typeof req.query.reviewStatus === "string" &&
      req.query.reviewStatus !== "all"
    ) {
      if (
        !["unreviewed", "confirmed", "false_positive"].includes(
          req.query.reviewStatus
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Unsupported review status."
        });
      }

      filter.reviewStatus = req.query.reviewStatus;
    }

    if (
      typeof req.query.search === "string" &&
      req.query.search.trim()
    ) {
      const escaped = req.query.search
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      filter.$or = [
        { detectionType: new RegExp(escaped, "i") },
        { modelName: new RegExp(escaped, "i") }
      ];
    }

    if (req.query.from || req.query.to) {
      const createdAt = {};

      if (req.query.from) {
        const from = new Date(req.query.from);

        if (Number.isNaN(from.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid start date."
          });
        }

        createdAt.$gte = from;
      }

      if (req.query.to) {
        const to = new Date(req.query.to);

        if (Number.isNaN(to.getTime())) {
          return res.status(400).json({
            success: false,
            message: "Invalid end date."
          });
        }

        to.setUTCHours(23, 59, 59, 999);
        createdAt.$lte = to;
      }

      if (
        createdAt.$gte &&
        createdAt.$lte &&
        createdAt.$gte > createdAt.$lte
      ) {
        return res.status(400).json({
          success: false,
          message: "Start date cannot be after end date."
        });
      }

      filter.createdAt = createdAt;
    }

    const analyses = await AIAnalysis.find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    return res.json({
      success: true,
      data: analyses
    });
  } catch (error) {
    next(error);
  }
});

// GET ANALYSIS BY ID
router.get("/analyses/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid analysis ID."
    });
  }

  try {
    const analysis = await AIAnalysis.findOne({
      _id: req.params.id,
      ...getRecordAccessFilter(req)
    }).lean();

    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: "Analysis was not found."
      });
    }

    return res.json({
      success: true,
      data: analysis
    });
  } catch (error) {
    next(error);
  }
});

// UPDATE ANALYSIS REVIEW
router.patch(
  "/analyses/:id/review",
  requireRole("admin", "analyst"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid analysis ID."
      });
    }

    const { reviewStatus, reviewNotes } = req.body || {};

    if (
      !["unreviewed", "confirmed", "false_positive"].includes(
        reviewStatus
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Unsupported review status."
      });
    }

    if (
      typeof reviewNotes !== "undefined" &&
      (
        typeof reviewNotes !== "string" ||
        reviewNotes.trim().length > 2000
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Review notes are invalid."
      });
    }

    try {
      const analysis = await AIAnalysis.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            reviewStatus,
            reviewNotes:
              typeof reviewNotes === "string"
                ? reviewNotes.trim()
                : "",
            reviewedBy:
              reviewStatus === "unreviewed"
                ? null
                : req.authUser._id,
            reviewedAt:
              reviewStatus === "unreviewed"
                ? null
                : new Date()
          }
        },
        {
          returnDocument: "after",
          runValidators: true
        }
      );

      if (!analysis) {
        return res.status(404).json({
          success: false,
          message: "Analysis was not found."
        });
      }

      return res.json({
        success: true,
        data: analysis
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE ANALYSIS
router.delete(
  "/analyses/:id",
  requireRole("admin", "analyst"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid analysis ID."
      });
    }

    try {
      const analysis = await AIAnalysis.findById(req.params.id);

      if (!analysis) {
        return res.status(404).json({
          success: false,
          message: "Analysis was not found."
        });
      }

      await Prediction.deleteMany({
        $or: [
          { _id: analysis._id },
          { analysisId: analysis._id }
        ]
      });

      await AIAnalysis.deleteOne({
        _id: analysis._id
      });

      return res.json({
        success: true,
        message: "Analysis history record deleted."
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET PREDICTION BY ID
router.get("/predictions/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid prediction ID."
      });
    }

    const prediction = await Prediction.findOne({
      _id: req.params.id,
      ...getPredictionAccessFilter(req)
    }).lean();

    if (!prediction) {
      return res.status(404).json({
        success: false,
        message: "Prediction was not found."
      });
    }

    return res.json({
      success: true,
      data: prediction
    });
  } catch (error) {
    next(error);
  }
});

// DELETE PREDICTION
router.delete(
  "/predictions/:id",
  requireRole("admin", "analyst"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid prediction ID."
      });
    }

    try {
      const prediction = await Prediction.findById(req.params.id);

      if (!prediction) {
        return res.status(404).json({
          success: false,
          message: "Prediction was not found."
        });
      }

      await AIAnalysis.deleteOne({
        _id: prediction.analysisId || prediction._id
      });

      await prediction.deleteOne();

      return res.json({
        success: true,
        message: "Analysis history record deleted."
      });
    } catch (error) {
      next(error);
    }
  }
);

// AI IMAGE ANALYSIS
router.post("/analyze", parseImageUpload, async (req, res, next) => {
  if (!req.is("multipart/form-data")) {
    return res.status(415).json({
      success: false,
      message: "Submit an image using multipart/form-data."
    });
  }

  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: "Image file is missing. Send the image in the 'image' field."
    });
  }

  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message:
          "MongoDB is unavailable, so AI analysis results cannot be saved."
      });
    }

    const result = await analyzeWithAI(req);

    if (
      result.forestId &&
      !mongoose.isValidObjectId(result.forestId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Analysis returned an invalid forest reference."
      });
    }

    if (
      result.incidentId &&
      !mongoose.isValidObjectId(result.incidentId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Analysis returned an invalid incident reference."
      });
    }

    const [forestExists, incidentExists] = await Promise.all([
      result.forestId
        ? Forest.exists({ _id: result.forestId })
        : true,
      result.incidentId
        ? Incident.exists({ _id: result.incidentId })
        : true
    ]);

    if (!forestExists || !incidentExists) {
      return res.status(400).json({
        success: false,
        message:
          "The linked forest or incident record does not exist."
      });
    }

    const rawLatitude =
      result.location?.latitude ??
      result.location?.lat ??
      null;

    const rawLongitude =
      result.location?.longitude ??
      result.location?.lng ??
      null;

    const hasLatitude =
      rawLatitude !== null && rawLatitude !== "";

    const hasLongitude =
      rawLongitude !== null && rawLongitude !== "";

    const latitude = hasLatitude
      ? Number(rawLatitude)
      : null;

    const longitude = hasLongitude
      ? Number(rawLongitude)
      : null;

    if (
      hasLatitude !== hasLongitude ||
      (
        latitude !== null &&
        (!Number.isFinite(latitude) || Math.abs(latitude) > 90)
      ) ||
      (
        longitude !== null &&
        (!Number.isFinite(longitude) || Math.abs(longitude) > 180)
      )
    ) {
      return res.status(502).json({
        success: false,
        message:
          "AI service returned invalid geographical coordinates."
      });
    }

    const analysisId = new mongoose.Types.ObjectId();

    const imageMetadata = {
      imageName: path
        .basename(req.file.originalname || "image")
        .slice(0, 255),
      imageType: req.file.mimetype,
      imageSize: req.file.size
    };

    const analysis = await AIAnalysis.create({
      _id: analysisId,
      detectionType: result.detectionType,
      detectedObjects: result.detectedObjects,
      confidence: result.confidence,
      modelName: result.modelName,
      modelProfile: result.modelProfile,
      analysisStatus: result.analysisStatus,
      incidentId: result.incidentId,
      forestId: result.forestId,
      location: result.location,
      latitude,
      longitude,
      imageUrl: null,
      ...imageMetadata,
      submittedBy: req.authUser._id,
      predictionId: analysisId
    });

    let prediction;

    try {
      prediction = await Prediction.create({
        _id: analysisId,
        analysisId,
        detectionType: result.detectionType,
        detectedObjects: result.detectedObjects,
        confidence: result.confidence,
        modelName: result.modelName,
        modelProfile: result.modelProfile,
        analysisStatus: result.analysisStatus,
        incidentId: result.incidentId,
        forestId: result.forestId,
        location: result.location,
        latitude,
        longitude,
        imageUrl: null,
        ...imageMetadata,
        submittedBy: req.authUser._id
      });
    } catch (error) {
      await AIAnalysis.deleteOne({
        _id: analysis._id
      });

      throw error;
    }

    let notificationWarning;

    try {
      await Notification.create({
        recipient: req.authUser._id,
        createdBy: req.authUser._id,
        type: "ai.analysis_completed",
        title: "AI analysis completed",
        message:
          `The image analysis identified ${result.detectionType}.`,
        severity:
          result.detectionType === "fire"
            ? "high"
            : "info",
        relatedModel: "AIAnalysis",
        relatedId: analysis._id
      });
    } catch (error) {
      console.error(
        "AI analysis notification could not be stored:",
        error.message
      );

      notificationWarning =
        "Analysis saved, but its notification could not be stored.";
    }

    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "ai.analysis_completed",
      description:
        `AI analysis identified ${result.detectionType} using ${result.modelName}.`,
      incidentId: result.incidentId || null,
      relatedModel: "AIAnalysis",
      relatedId: analysis._id
    });

    const warnings = [
      notificationWarning,
      auditWarning
    ].filter(Boolean);

    return res.json({
      success: true,
      data: prediction.toObject(),
      ...(warnings.length
        ? { warning: warnings.join(" ") }
        : {})
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
