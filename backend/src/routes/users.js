const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const { requireAuth, requireRole } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");
const {
  SuperAdminTransactionError,
  UserManagementStateError,
  withSuperAdminTransaction
} = require("../services/userManagementTransaction");
const {
  hashPassword,
  isValidEmail,
  normalizeEmail,
  safeUser,
  validatePassword
} = require("../services/authService");

const router = express.Router();
const primaryRoles = new Set([
  "super_admin",
  "forest_officer",
  "field_staff",
  "public_user"
]);
const legacyRoles = new Set([
  "admin",
  "analyst",
  "viewer"
]);
const supportedRoles = new Set([...primaryRoles, ...legacyRoles]);
const privilegedRoles = new Set(["admin", "super_admin"]);

router.use(requireAuth, requireRole("admin"));

router.get("/", async (req, res, next) => {
  try {
    const filter = {};
    if (typeof req.query.role === "string" && req.query.role !== "all") {
      if (!supportedRoles.has(req.query.role)) {
        return res.status(400).json({ success: false, message: "Unsupported user role." });
      }
      filter.role = req.query.role;
    }
    if (typeof req.query.active === "string" && req.query.active !== "all") {
      if (!["true", "false"].includes(req.query.active)) {
        return res.status(400).json({ success: false, message: "Invalid active filter." });
      }
      filter.isActive = req.query.active === "true";
    }
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: new RegExp(escaped, "i") },
        { email: new RegExp(escaped, "i") }
      ];
    }

    const users = await User.find(filter)
      .select("_id name email role isActive createdAt")
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    return res.json({ success: true, data: users.map(safeUser) });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid user ID." });
  }
  try {
    const user = await User.findById(req.params.id)
      .select("_id name email role isActive createdAt")
      .lean();
    if (!user) {
      return res.status(404).json({ success: false, message: "User was not found." });
    }
    return res.json({ success: true, data: safeUser(user) });
  } catch (error) {
    return next(error);
  }
});

router.post("/", async (req, res, next) => {
  const { name, role, password } = req.body || {};
  const email = normalizeEmail(req.body?.email);
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (
    !normalizedName || normalizedName.length > 120 ||
    !isValidEmail(email) || !primaryRoles.has(role) ||
    !validatePassword(password)
  ) {
    return res.status(400).json({
      success: false,
      message: "Provide a valid name, email, one of the four primary roles, and password of at least 12 characters."
    });
  }

  if (role === "super_admin" && req.authUser.role !== "super_admin") {
    return res.status(403).json({
      success: false,
      message: "Only a Super Admin can create a Super Admin account."
    });
  }

  try {
    const user = await User.create({
      name: normalizedName,
      email,
      role,
      passwordHash: await hashPassword(password),
      isActive: true
    });
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "user.created",
      description: `Administrator created a ${role} account.`,
      relatedModel: "User",
      relatedId: user._id
    });
    return res.status(201).json({
      success: true,
      data: safeUser(user),
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "That email address is already associated with an account."
      });
    }
    return next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid user ID." });
  }
  const { name, role, isActive } = req.body || {};
  const email = normalizeEmail(req.body?.email);
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (
    !normalizedName || normalizedName.length > 120 ||
    !isValidEmail(email) || !supportedRoles.has(role) ||
    typeof isActive !== "boolean"
  ) {
    return res.status(400).json({
      success: false,
      message: "Provide valid name, email, role, and account status values."
    });
  }

  if (role === "super_admin" && req.authUser.role !== "super_admin") {
    return res.status(403).json({
      success: false,
      message: "Only a Super Admin can assign the Super Admin role."
    });
  }

  if (String(req.authUser._id) === req.params.id && role !== req.authUser.role) {
    return res.status(403).json({
      success: false,
      message: "You cannot change your own role."
    });
  }

  if (String(req.authUser._id) === req.params.id &&
    (!privilegedRoles.has(role) || !isActive)) {
    return res.status(400).json({
      success: false,
      message: "You cannot remove your own administrator access or deactivate your account."
    });
  }

  try {
    const reducesSuperAdminAccess = role !== "super_admin" || !isActive;
    const existing = await User.findById(req.params.id).select("+isBootstrapAdmin");
    if (!existing) {
      return res.status(404).json({ success: false, message: "User was not found." });
    }
    if (legacyRoles.has(role) && role !== existing.role) {
      return res.status(400).json({
        success: false,
        message: "Legacy roles can only be retained for existing accounts."
      });
    }
    if (
      existing.role === "super_admin" &&
      reducesSuperAdminAccess &&
      req.authUser.role !== "super_admin"
    ) {
      return res.status(403).json({
        success: false,
        message: "Only a Super Admin can demote or deactivate a Super Admin account."
      });
    }
    if (existing.isBootstrapAdmin && reducesSuperAdminAccess) {
      return res.status(409).json({
        success: false,
        message: "The bootstrap Super Admin cannot be demoted or deactivated."
      });
    }

    let user;
    if (existing.role === "super_admin" && existing.isActive && reducesSuperAdminAccess) {
      user = await withSuperAdminTransaction(async session => {
        const current = await User.findById(req.params.id)
          .select("+isBootstrapAdmin")
          .session(session);
        if (!current) {
          throw new UserManagementStateError(404, "User was not found.");
        }
        if (current.isBootstrapAdmin) {
          throw new UserManagementStateError(
            409,
            "The bootstrap Super Admin cannot be demoted or deactivated."
          );
        }
        if (current.role === "super_admin" && current.isActive) {
          const activeSuperAdmins = await User.countDocuments({
            role: "super_admin",
            isActive: true
          }).session(session);
          if (activeSuperAdmins <= 1) {
            throw new UserManagementStateError(
              409,
              "The last active Super Admin cannot be deactivated or demoted."
            );
          }
        }
        const updatedUser = await User.findByIdAndUpdate(
          req.params.id,
          { $set: { name: normalizedName, email, role, isActive } },
          { returnDocument: "after", runValidators: true, session }
        );
        if (!updatedUser) {
          throw new UserManagementStateError(404, "User was not found.");
        }
        return updatedUser;
      });
    } else if (reducesSuperAdminAccess) {
      user = await User.findOneAndUpdate(
        {
          _id: req.params.id,
          $nor: req.authUser.role === "super_admin"
            ? [{ role: "super_admin", isActive: true }]
            : [{ role: "super_admin" }]
        },
        { $set: { name: normalizedName, email, role, isActive } },
        { returnDocument: "after", runValidators: true }
      );
      if (!user) {
        const current = await User.findById(req.params.id).select("_id role");
        if (current?.role === "super_admin" && req.authUser.role !== "super_admin") {
          return res.status(403).json({
            success: false,
            message: "Only a Super Admin can demote or deactivate a Super Admin account."
          });
        }
        return res.status(current ? 409 : 404).json({
          success: false,
          message: current
            ? "Super Admin access changed during the request. Retry the update."
            : "User was not found."
        });
      }
    } else {
      user = await User.findByIdAndUpdate(
        req.params.id,
        { $set: { name: normalizedName, email, role, isActive } },
        { returnDocument: "after", runValidators: true }
      );
      if (!user) {
        return res.status(404).json({ success: false, message: "User was not found." });
      }
    }

    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "user.updated",
      description: `Administrator updated a ${role} account.`,
      relatedModel: "User",
      relatedId: user._id
    });
    return res.json({
      success: true,
      data: safeUser(user),
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    if (error instanceof UserManagementStateError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    if (error instanceof SuperAdminTransactionError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "That email address is already associated with an account."
      });
    }
    return next(error);
  }
});

router.patch("/:id/password", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid user ID." });
  }
  if (!validatePassword(req.body?.password)) {
    return res.status(400).json({
      success: false,
      message: "Password must be at least 12 characters."
    });
  }
  try {
    const user = await User.findById(req.params.id).select("+authVersion role");
    if (!user) {
      return res.status(404).json({ success: false, message: "User was not found." });
    }
    if (user.role === "super_admin" && req.authUser.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Only a Super Admin can reset another Super Admin's password."
      });
    }
    const passwordHash = await hashPassword(req.body.password);
    if (req.authUser.role === "super_admin") {
      user.passwordHash = passwordHash;
      user.authVersion += 1;
      await user.save();
    } else {
      const updatedUser = await User.findOneAndUpdate(
        { _id: req.params.id, role: { $ne: "super_admin" } },
        { $set: { passwordHash }, $inc: { authVersion: 1 } },
        { returnDocument: "after", runValidators: true }
      );
      if (!updatedUser) {
        const current = await User.findById(req.params.id).select("role");
        if (current?.role === "super_admin") {
          return res.status(403).json({
            success: false,
            message: "Only a Super Admin can reset another Super Admin's password."
          });
        }
        return res.status(current ? 409 : 404).json({
          success: false,
          message: current
            ? "User changed during the password reset. Retry the request."
            : "User was not found."
        });
      }
    }
    const auditWarning = await recordAuditLog({
      userId: req.authUser._id,
      action: "user.password_reset",
      description: "Administrator reset a user's password; previous sessions were revoked.",
      relatedModel: "User",
      relatedId: user._id
    });
    return res.json({
      success: true,
      message: "User password updated successfully.",
      ...(auditWarning ? { warning: auditWarning } : {})
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
