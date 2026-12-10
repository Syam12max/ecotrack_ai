
const express = require("express");
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");
const { recordAuditLog } = require("../services/auditLogService");

const {
  constantTimeEqual,
  assertAuthenticationConfigured,
  createAccessToken,
  hashPassword,
  isValidEmail,
  needsPasswordRehash,
  normalizeEmail,
  safeUser,
  validatePassword,
  verifyPassword
} = require("../services/authService");

const router = express.Router();

// ===============================
// LOGIN RATE LIMIT
// ===============================

const attemptWindows = new Map();

const ATTEMPT_LIMIT = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

function limitAuthAttempts(req, res, next) {
  const now = Date.now();

  for (const [ip, attempt] of attemptWindows) {
    if (attempt.resetAt <= now) {
      attemptWindows.delete(ip);
    }
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const current = attemptWindows.get(ip);

  if (current && current.count >= ATTEMPT_LIMIT) {
    return res.status(429).json({
      success: false,
      message: "Too many attempts. Try again after 15 minutes."
    });
  }

  const attempt =
    current && current.resetAt > now
      ? current
      : { count: 0, resetAt: now + ATTEMPT_WINDOW_MS };

  attempt.count++;

  attemptWindows.set(ip, attempt);
  req.authAttemptIp = ip;

  next();
}

function clearAuthAttempts(req) {
  if (req.authAttemptIp) {
    attemptWindows.delete(req.authAttemptIp);
  }
}

// ===============================
// PROFILE VALIDATION
// ===============================

function validateProfile(body = {}) {
  const name =
    body.name ||
    body.administratorName ||
    body.adminName ||
    body.fullName;

  const normalizedName =
    typeof name === "string" ? name.trim() : "";

  const normalizedEmail = normalizeEmail(body.email);

  if (
    !normalizedName ||
    normalizedName.length > 120 ||
    !isValidEmail(normalizedEmail)
  ) {
    return null;
  }

  return {
    name: normalizedName,
    email: normalizedEmail
  };
}

// ===============================
// FIRST ADMINISTRATOR SETUP
// POST /api/auth/bootstrap
// ===============================

router.post(
  "/bootstrap",
  limitAuthAttempts,
  async (req, res, next) => {
    try {
      const configuredKey = process.env.ADMIN_BOOTSTRAP_KEY;

      if (
        !configuredKey ||
        Buffer.byteLength(configuredKey, "utf8") < 32
      ) {
        return res.status(503).json({
          success: false,
          message: "Administrator setup is not configured."
        });
      }

      const providedKey = req.get("x-bootstrap-key");

      if (typeof providedKey !== "string" || providedKey.length === 0) {
        return res.status(401).json({
          success: false,
          message: "The X-Bootstrap-Key header is required."
        });
      }

      if (!constantTimeEqual(providedKey, configuredKey)) {
        return res.status(401).json({
          success: false,
          message: "Invalid administrator setup key."
        });
      }

      assertAuthenticationConfigured();

      const profile = validateProfile(req.body || {});
      const password = req.body?.password;

      if (!profile || !validatePassword(password)) {
        return res.status(400).json({
          success: false,
          message:
            "Enter administrator name, valid email and password of at least 12 characters."
        });
      }

      // Check existing administrator.
      const existingPrivilegedUser = await User.exists({
        role: { $in: ["admin", "super_admin"] }
      });

      if (existingPrivilegedUser) {
        return res.status(409).json({
          success: false,
          message: "An administrator account already exists."
        });
      }

      // Check duplicate email separately.
      const existingEmail = await User.exists({
        email: profile.email
      });

      if (existingEmail) {
        return res.status(409).json({
          success: false,
          message:
            "This email is already registered. Use a different email for administrator setup."
        });
      }

      const user = await User.create({
        name: profile.name,
        email: profile.email,
        passwordHash: await hashPassword(password),
        role: "super_admin",
        isActive: true,
        isBootstrapAdmin: true
      });

      clearAuthAttempts(req);

      const auditWarning = await recordAuditLog({
        userId: user._id,
        action: "user.bootstrap_admin_created",
        description: "First administrator account was provisioned.",
        relatedModel: "User",
        relatedId: user._id
      });

      return res.status(201).json({
        success: true,
        message: "Administrator created successfully.",
        ...(auditWarning ? { warning: auditWarning } : {}),
        data: {
          token: createAccessToken(user._id, user.authVersion),
          user: safeUser(user)
        }
      });
    } catch (error) {
      if (error.code === 11000) {
        if (
          error.keyPattern?.email ||
          error.keyValue?.email
        ) {
          return res.status(409).json({
            success: false,
            message: "This email is already registered."
          });
        }

        return res.status(409).json({
          success: false,
          message: "An administrator account already exists."
        });
      }

      return next(error);
    }
  }
);

// ===============================
// FOREST OFFICER REGISTRATION
// POST /api/auth/register
// ===============================

router.post(
  "/register",
  limitAuthAttempts,
  async (req, res, next) => {
    try {
      assertAuthenticationConfigured();

      const profile = validateProfile(req.body || {});
      const password = req.body?.password;

      if (!profile || !validatePassword(password)) {
        return res.status(400).json({
          success: false,
          message:
            "Enter a valid name, email, and password of at least 12 characters."
        });
      }

      const user = await User.create({
        name: profile.name,
        email: profile.email,
        passwordHash: await hashPassword(password),
        role: "forest_officer",
        isActive: true
      });

      clearAuthAttempts(req);

      const auditWarning = await recordAuditLog({
        userId: user._id,
        action: "user.registered",
        description: "Forest Officer account registered.",
        relatedModel: "User",
        relatedId: user._id
      });

      return res.status(201).json({
        success: true,
        message: "Registration successful. Sign in to continue.",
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
  }
);

// ===============================
// LOGIN
// POST /api/auth/login
// ===============================

router.post(
  "/login",
  limitAuthAttempts,
  async (req, res, next) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const password = req.body?.password;

      if (
        !isValidEmail(email) ||
        typeof password !== "string" ||
        Buffer.byteLength(password, "utf8") > 1024
      ) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid email and password."
        });
      }

      const user = await User.findOne({ email })
        .select("+passwordHash +authVersion");

      const passwordMatches = user
        ? await verifyPassword(password, user.passwordHash)
        : (await hashPassword(password), false);

      if (!user || !passwordMatches || !user.isActive) {
        return res.status(401).json({
          success: false,
          message: "Email or password is incorrect."
        });
      }

      if (needsPasswordRehash(user.passwordHash)) {
        user.passwordHash = await hashPassword(password);
        await user.save();
      }

      clearAuthAttempts(req);

      const auditWarning = await recordAuditLog({
        userId: user._id,
        action: "auth.login",
        description: "User signed in.",
        relatedModel: "User",
        relatedId: user._id
      });

      return res.status(200).json({
        success: true,
        message: "Login successful.",
        ...(auditWarning ? { warning: auditWarning } : {}),
        data: {
          token: createAccessToken(user._id, user.authVersion),
          user: safeUser(user)
        }
      });
    } catch (error) {
      return next(error);
    }
  }
);

// ===============================
// GET LOGGED-IN USER
// GET /api/auth/me
// ===============================

router.get("/me", requireAuth, (req, res) => {
  return res.json({
    success: true,
    data: safeUser(req.authUser)
  });
});

// ===============================
// LOGOUT
// POST /api/auth/logout
// ===============================

router.post(
  "/logout",
  requireAuth,
  async (req, res, next) => {
    try {
      await User.updateOne(
        { _id: req.authUser._id },
        { $inc: { authVersion: 1 } }
      );

      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "auth.logout",
        description: "User signed out.",
        relatedModel: "User",
        relatedId: req.authUser._id
      });

      return res.json({
        success: true,
        message: "Signed out successfully.",
        ...(auditWarning ? { warning: auditWarning } : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

// ===============================
// UPDATE PROFILE
// PATCH /api/auth/me
// ===============================

router.patch(
  "/me",
  requireAuth,
  async (req, res, next) => {
    try {
      const profile = validateProfile(req.body || {});

      if (!profile) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid name and email."
        });
      }

      const user = await User.findByIdAndUpdate(
        req.authUser._id,
        { $set: profile },
        {
          new: true,
          runValidators: true
        }
      );

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found."
        });
      }

      const auditWarning = await recordAuditLog({
        userId: req.authUser._id,
        action: "user.profile_updated",
        description: "User updated their profile.",
        relatedModel: "User",
        relatedId: user._id
      });

      return res.json({
        success: true,
        message: "Profile updated successfully.",
        data: safeUser(user),
        ...(auditWarning ? { warning: auditWarning } : {})
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: "Email already exists."
        });
      }

      return next(error);
    }
  }
);

// ===============================
// CHANGE PASSWORD
// POST /api/auth/change-password
// ===============================

router.post(
  "/change-password",
  requireAuth,
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body || {};

      if (
        typeof currentPassword !== "string" ||
        !validatePassword(newPassword)
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Enter current password and a new password of at least 12 characters."
        });
      }

      const user = await User.findById(req.authUser._id)
        .select("+passwordHash +authVersion");

      if (
        !user ||
        !(await verifyPassword(currentPassword, user.passwordHash))
      ) {
        return res.status(400).json({
          success: false,
          message: "Current password is incorrect."
        });
      }

      user.passwordHash = await hashPassword(newPassword);
      user.authVersion += 1;

      await user.save();

      const auditWarning = await recordAuditLog({
        userId: user._id,
        action: "user.password_changed",
        description:
          "User changed their password; previous sessions were revoked.",
        relatedModel: "User",
        relatedId: user._id
      });

      return res.json({
        success: true,
        message: "Password changed successfully. Please login again.",
        ...(auditWarning ? { warning: auditWarning } : {})
      });
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
