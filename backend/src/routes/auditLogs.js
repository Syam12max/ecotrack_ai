const express = require("express");
const mongoose = require("mongoose");
const AuditLog = require("../models/AuditLog");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(
  requireAuth,
  requireRole("admin", "analyst", "forest_officer", "viewer")
);

function isAdmin(user) {
  return ["admin", "super_admin"].includes(user.role);
}

router.get("/", async (req, res, next) => {
  try {
    const filter = isAdmin(req.authUser)
      ? {}
      : { userId: req.authUser._id };
    if (typeof req.query.unread === "string") {
      if (!["true", "false"].includes(req.query.unread)) {
        return res.status(400).json({ success: false, message: "Invalid unread filter." });
      }
      filter.isRead = req.query.unread === "true";
    }

    const requestedLimit = Number(req.query.limit);
    const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 200)
      : 50;
    const entries = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return res.json({ success: true, data: entries });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id/read", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid audit event ID." });
  }
  try {
    const filter = { _id: req.params.id };
    if (!isAdmin(req.authUser)) filter.userId = req.authUser._id;
    const entry = await AuditLog.findOneAndUpdate(
      filter,
      { $set: { isRead: true } },
      { returnDocument: "after", runValidators: true }
    );
    if (!entry) {
      return res.status(404).json({ success: false, message: "Audit event was not found." });
    }
    return res.json({ success: true, data: entry });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
