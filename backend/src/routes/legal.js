
const express = require("express");
const mongoose = require("mongoose");
const LegalAct = require("../models/LegalAct");
const { requireAuth, requireRole } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");

const router = express.Router();

const jurisdictions = new Set(["India Central", "Telangana"]);

const categories = new Set([
  "forest",
  "wildlife",
  "environment",
  "land",
  "fire",
  "other"
]);

// Forest officers can submit.
// Analysts can submit and edit.
// Admins can submit, edit, verify and delete.
const submitters = ["admin", "analyst", "forest_officer"];
const editors = ["admin", "analyst"];

router.use(
  requireAuth,
  requireRole("admin", "analyst", "forest_officer", "viewer")
);

// Only HTTPS official government sources are accepted.
function isOfficialUrl(value) {
  if (typeof value !== "string") return false;

  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();

    return (
      url.protocol === "https:" &&
      (
        host === "indiacode.nic.in" ||
        host.endsWith(".indiacode.nic.in") ||
        host.endsWith(".gov.in") ||
        host.endsWith(".nic.in")
      )
    );
  } catch {
    return false;
  }
}

function escapedSearch(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function rejectClientVerification(body) {
  return body?.sourceStatus === "verified";
}

// Build validated data for a new or updated legal act.
// Verification metadata is never accepted from the client.
function readAct(body, userId, existing = null) {
  const title =
    typeof body.title === "string" ? body.title.trim() : "";

  const jurisdiction = body.jurisdiction;
  const category = body.category;

  const year =
    body.year === "" || body.year == null
      ? null
      : Number(body.year);

  const sourceAuthority =
    typeof body.sourceAuthority === "string"
      ? body.sourceAuthority.trim()
      : "";

  const officialSourceUrl =
    typeof body.officialSourceUrl === "string"
      ? body.officialSourceUrl.trim()
      : "";

  const sourceReference =
    typeof body.sourceReference === "string"
      ? body.sourceReference.trim()
      : "";

  const sections =
    body.sections === undefined
      ? existing?.sections || []
      : body.sections;

  if (
    !title ||
    title.length > 240 ||
    !jurisdictions.has(jurisdiction) ||
    !categories.has(category) ||
    (
      year !== null &&
      (!Number.isInteger(year) || year < 1800 || year > 2200)
    ) ||
    !sourceAuthority ||
    sourceAuthority.length > 160 ||
    !isOfficialUrl(officialSourceUrl) ||
    !sourceReference ||
    sourceReference.length > 240 ||
    !Array.isArray(sections) ||
    sections.length > 500
  ) {
    return {
      error:
        "Provide a title, supported jurisdiction/category, official HTTPS government source, source citation, and valid sections."
    };
  }

  for (const section of sections) {
    if (
      !section ||
      typeof section !== "object" ||
      typeof section.sectionNumber !== "string" ||
      !section.sectionNumber.trim() ||
      section.sectionNumber.length > 40 ||
      (
        section.title != null &&
        (
          typeof section.title !== "string" ||
          section.title.length > 240
        )
      ) ||
      (
        section.summary != null &&
        (
          typeof section.summary !== "string" ||
          section.summary.length > 2000
        )
      ) ||
      (
        section.officialSourceUrl &&
        !isOfficialUrl(section.officialSourceUrl)
      ) ||
      (
        section.sourceReference != null &&
        (
          typeof section.sourceReference !== "string" ||
          section.sourceReference.length > 240
        )
      )
    ) {
      return {
        error:
          "Each legal section must include a section number and valid official source metadata."
      };
    }
  }

  const value = {
    title,
    shortTitle:
      typeof body.shortTitle === "string"
        ? body.shortTitle.trim()
        : "",
    jurisdiction,
    category,
    year,
    actNumber:
      typeof body.actNumber === "string"
        ? body.actNumber.trim()
        : "",
    summary:
      typeof body.summary === "string"
        ? body.summary.trim()
        : "",
    sourceAuthority,
    officialSourceUrl,
    sourceReference,

    // Every create/edit operation returns the act to pending.
    sourceStatus: "pending",
    sourceVerifiedAt: null,
    sourceVerifiedBy: null,

    sections: sections.map((section) => ({
      sectionNumber: section.sectionNumber.trim(),
      title: (section.title || "").trim(),
      summary: (section.summary || "").trim(),
      officialSourceUrl: (section.officialSourceUrl || "").trim(),
      sourceReference: (section.sourceReference || "").trim()
    })),

    updatedBy: userId
  };

  if (!existing) {
    value.createdBy = userId;
  }

  return { value };
}

// GET all legal acts with optional filters.
router.get("/acts", async (req, res, next) => {
  const filter = {};

  if (
    typeof req.query.jurisdiction === "string" &&
    req.query.jurisdiction !== "all"
  ) {
    if (!jurisdictions.has(req.query.jurisdiction)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported legal jurisdiction."
      });
    }

    filter.jurisdiction = req.query.jurisdiction;
  }

  if (
    typeof req.query.category === "string" &&
    req.query.category !== "all"
  ) {
    if (!categories.has(req.query.category)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported legal category."
      });
    }

    filter.category = req.query.category;
  }

  if (
    typeof req.query.sourceStatus === "string" &&
    req.query.sourceStatus !== "all"
  ) {
    if (!["pending", "verified"].includes(req.query.sourceStatus)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported source verification status."
      });
    }

    filter.sourceStatus = req.query.sourceStatus;
  }

  if (
    typeof req.query.search === "string" &&
    req.query.search.trim()
  ) {
    const term = new RegExp(
      escapedSearch(req.query.search.trim()),
      "i"
    );

    filter.$or = [
      { title: term },
      { shortTitle: term },
      { actNumber: term },
      { sourceReference: term },
      { "sections.sectionNumber": term },
      { "sections.title": term }
    ];
  }

  try {
    const acts = await LegalAct.find(filter)
      .sort({ jurisdiction: 1, year: -1, title: 1 })
      .limit(500)
      .lean();

    return res.json({
      success: true,
      data: acts
    });
  } catch (error) {
    return next(error);
  }
});

// Search legal references.
router.get("/references/search", async (req, res, next) => {
  const query =
    typeof req.query.q === "string"
      ? req.query.q.trim()
      : "";

  if (query.length < 2 || query.length > 120) {
    return res.status(400).json({
      success: false,
      message: "Enter a search term between 2 and 120 characters."
    });
  }

  const term = new RegExp(escapedSearch(query), "i");

  try {
    const references = await LegalAct.find({
      $or: [
        { title: term },
        { shortTitle: term },
        { sourceReference: term },
        { "sections.sectionNumber": term },
        { "sections.title": term },
        { "sections.summary": term }
      ]
    })
      .select(
        "title shortTitle jurisdiction category year sourceAuthority officialSourceUrl sourceReference sourceStatus sections"
      )
      .sort({ year: -1, title: 1 })
      .limit(100)
      .lean();

    return res.json({
      success: true,
      data: references
    });
  } catch (error) {
    return next(error);
  }
});

// Get sections for an act.
router.get("/acts/:id/sections", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid legal act ID."
    });
  }

  try {
    const act = await LegalAct.findById(req.params.id)
      .select(
        "title jurisdiction sourceStatus officialSourceUrl sourceReference sections"
      )
      .lean();

    if (!act) {
      return res.status(404).json({
        success: false,
        message: "Legal act was not found."
      });
    }

    return res.json({
      success: true,
      data: {
        actId: act._id,
        title: act.title,
        jurisdiction: act.jurisdiction,
        sourceStatus: act.sourceStatus,
        officialSourceUrl: act.officialSourceUrl,
        sourceReference: act.sourceReference,
        sections: act.sections || []
      }
    });
  } catch (error) {
    return next(error);
  }
});

// Get one legal act.
router.get("/acts/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid legal act ID."
    });
  }

  try {
    const act = await LegalAct.findById(req.params.id).lean();

    if (!act) {
      return res.status(404).json({
        success: false,
        message: "Legal act was not found."
      });
    }

    return res.json({
      success: true,
      data: act
    });
  } catch (error) {
    return next(error);
  }
});

// Create a legal act.
// Forest officers, analysts and admins can submit.
// New acts are always saved as pending verification.
router.post(
  "/acts",
  requireRole(...submitters),
  async (req, res, next) => {
    if (rejectClientVerification(req.body)) {
      return res.status(403).json({
        success: false,
        message: "Use the admin verification endpoint to verify a legal source."
      });
    }

    const result = readAct(req.body || {}, req.authUser._id);

    if (result.error) {
      return res.status(400).json({
        success: false,
        message: result.error
      });
    }

    try {
      const act = await LegalAct.create(result.value);

      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "legal_act.created",
        description: `Created legal reference "${act.title}".`,
        relatedModel: "LegalAct",
        relatedId: act._id
      });

      return res.status(201).json({
        success: true,
        data: act,
        ...(auditWarning ? { warning: auditWarning } : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

// Update a legal act. Only admin and analyst can edit.
// Any edit resets verification to pending.
router.put("/acts/:id", requireRole(...editors), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid legal act ID."
    });
  }

  if (rejectClientVerification(req.body)) {
    return res.status(403).json({
      success: false,
      message: "Use the admin verification endpoint to verify a legal source."
    });
  }

  try {
    const existing = await LegalAct.findById(req.params.id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Legal act was not found."
      });
    }

    const result = readAct(
      req.body || {},
      req.authUser._id,
      existing
    );

    if (result.error) {
      return res.status(400).json({
        success: false,
        message: result.error
      });
    }

    Object.assign(existing, result.value);
    await existing.save();

    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "legal_act.updated",
      description: `Updated legal reference "${existing.title}". Verification reset to pending.`,
      relatedModel: "LegalAct",
      relatedId: existing._id
    });

    return res.json({
      success: true,
      data: existing,
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

// Admin-only verification endpoint.
router.patch(
  "/acts/:id/verify",
  requireRole("admin"),
  async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid legal act ID."
      });
    }

    try {
      const act = await LegalAct.findById(req.params.id);

      if (!act) {
        return res.status(404).json({
          success: false,
          message: "Legal act was not found."
        });
      }

      // Re-check the official source before verification.
      if (
        !act.title ||
        !act.sourceAuthority ||
        !act.sourceReference ||
        !isOfficialUrl(act.officialSourceUrl)
      ) {
        return res.status(400).json({
          success: false,
          message: "This legal act does not have valid official source information and cannot be verified."
        });
      }

      for (const section of act.sections || []) {
        if (
          section.officialSourceUrl &&
          !isOfficialUrl(section.officialSourceUrl)
        ) {
          return res.status(400).json({
            success: false,
            message: "A section contains an invalid official source URL. Correct it before verification."
          });
        }
      }

      if (act.sourceStatus === "verified") {
        return res.status(409).json({
          success: false,
          message: "This legal source is already verified."
        });
      }

      act.sourceStatus = "verified";
      act.sourceVerifiedAt = new Date();
      act.sourceVerifiedBy = req.authUser._id;
      act.updatedBy = req.authUser._id;

      await act.save();

      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "legal_act.verified",
        description: `Verified official source for legal reference "${act.title}".`,
        relatedModel: "LegalAct",
        relatedId: act._id
      });

      return res.json({
        success: true,
        message: "Legal source verified successfully.",
        data: act,
        ...(auditWarning ? { warning: auditWarning } : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

// Delete a legal act. Admin only.
router.delete("/acts/:id", requireRole("admin"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid legal act ID."
    });
  }

  try {
    const act = await LegalAct.findByIdAndDelete(req.params.id);

    if (!act) {
      return res.status(404).json({
        success: false,
        message: "Legal act was not found."
      });
    }

    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "legal_act.deleted",
      description: `Deleted legal reference "${act.title}".`,
      relatedModel: "LegalAct",
      relatedId: act._id
    });

    return res.json({
      success: true,
      message: "Legal reference deleted.",
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
