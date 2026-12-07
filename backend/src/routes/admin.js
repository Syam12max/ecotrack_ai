const express = require("express");
const User = require("../models/User");
const AuditLog = require("../models/AuditLog");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();
const supportedRoles = [
  { role: "super_admin", description: "Manage users, roles, permissions, and the complete application." },
  { role: "forest_officer", description: "Manage forest workflows, incidents, and field task assignments." },
  { role: "field_staff", description: "Complete assigned field tasks and submit field evidence." },
  { role: "public_user", description: "Submit incidents and track only submitted complaints." },
  { role: "admin", description: "Manage users, roles, access, and workspace administration." },
  { role: "analyst", description: "Review operational records and perform analysis workflows." },
  { role: "viewer", description: "Read authorized workspace data." }
];

router.use(requireAuth, requireRole("admin"));

router.get("/roles", (req, res) => {
  return res.json({ success: true, data: supportedRoles });
});

router.get("/summary", async (req, res, next) => {
  try {
    const [totalUsers, activeUsers, inactiveUsers, roleCounts, recentActivity] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ isActive: true }),
      User.countDocuments({ isActive: false }),
      User.aggregate([
        { $group: { _id: "$role", count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      AuditLog.find({})
        .sort({ createdAt: -1 })
        .limit(10)
        .lean()
    ]);
    return res.json({
      success: true,
      data: {
        users: { total: totalUsers, active: activeUsers, inactive: inactiveUsers },
        roles: roleCounts.map(item => ({ role: item._id, count: item.count })),
        recentActivity
      }
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
