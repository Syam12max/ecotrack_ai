const mongoose = require("mongoose");
const User = require("../models/User");
const { verifyAccessToken } = require("../services/authService");

async function requireAuth(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) {
    return res.status(401).json({
      success: false,
      message: "Sign in to access this resource."
    });
  }

  let claims;
  try {
    claims = verifyAccessToken(match[1]);
  } catch (error) {
    return res.status(error.status || 401).json({
      success: false,
      message: error.message
    });
  }

  if (!mongoose.isValidObjectId(claims.sub)) {
    return res.status(401).json({
      success: false,
      message: "Authentication token is invalid or expired."
    });
  }

  try {
    const user = await User.findById(claims.sub)
      .select("_id name email role isActive authVersion")
      .lean();
    if (!user || !user.isActive || (user.authVersion || 0) !== claims.ver) {
      return res.status(401).json({
        success: false,
        message: "This account is unavailable. Sign in again or contact an administrator."
      });
    }

    req.authUser = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    const userRole = req.authUser?.role;
    const hasRequiredRole =
      roles.includes(userRole) ||
      (userRole === "super_admin" && roles.includes("admin"));

    if (!req.authUser || !hasRequiredRole) {
      return res.status(403).json({
        success: false,
        message: "Your account does not have permission to perform this action."
      });
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole };
