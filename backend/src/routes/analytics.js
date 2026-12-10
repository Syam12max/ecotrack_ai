const express = require("express");
const Incident = require("../models/Incident");
const FieldTask = require("../models/FieldTask");
const AuditLog = require("../models/AuditLog");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();
const managementRoles = ["admin", "analyst"];

router.use(requireAuth);

function readDateRange(query) {
  const range = {};
  for (const [parameter, operator] of [["from", "$gte"], ["to", "$lte"]]) {
    if (query[parameter] !== undefined) {
      const date = new Date(query[parameter]);
      if (Number.isNaN(date.getTime())) {
        return { error: `Invalid ${parameter} date.` };
      }
      range[operator] = date;
    }
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    return { error: "The start date must not be after the end date." };
  }
  return { range };
}

function dateMatch(field, range) {
  return Object.keys(range).length ? { [field]: range } : {};
}

router.get("/incidents", requireRole(...managementRoles, "forest_officer"), async (req, res, next) => {
  const { range, error } = readDateRange(req.query);
  if (error) return res.status(400).json({ success: false, message: error });
  const match = dateMatch("reportedAt", range);
  try {
    const [total, statuses, verifications] = await Promise.all([
      Incident.countDocuments(match),
      Incident.aggregate([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      Incident.aggregate([
        { $match: match },
        { $group: {
          _id: { $ifNull: ["$verificationStatus", "pending"] },
          count: { $sum: 1 }
        } },
        { $sort: { _id: 1 } }
      ])
    ]);
    return res.json({
      success: true,
      data: {
        total,
        byStatus: statuses.map(item => ({ status: item._id, count: item.count })),
        byVerification: verifications.map(item => ({ status: item._id, count: item.count }))
      }
    });
  } catch (requestError) {
    return next(requestError);
  }
});

router.get("/monthly-reports", requireRole(...managementRoles, "forest_officer"), async (req, res, next) => {
  const { range, error } = readDateRange(req.query);
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const reports = await Incident.aggregate([
      { $match: dateMatch("reportedAt", range) },
      { $group: {
        _id: { $dateToString: { format: "%Y-%m", date: "$reportedAt" } },
        incidents: { $sum: 1 },
        highRisk: {
          $sum: { $cond: [{ $in: ["$severity", ["high", "critical"]] }, 1, 0] }
        }
      } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", incidents: 1, highRisk: 1 } }
    ]);
    return res.json({ success: true, data: reports });
  } catch (requestError) {
    return next(requestError);
  }
});

router.get("/incidents/categories", requireRole(...managementRoles, "forest_officer"), async (req, res, next) => {
  const { range, error } = readDateRange(req.query);
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const categories = await Incident.aggregate([
      { $match: dateMatch("reportedAt", range) },
      { $group: {
        _id: { $ifNull: ["$category", "$type"] },
        count: { $sum: 1 },
        highRisk: {
          $sum: { $cond: [{ $in: ["$severity", ["high", "critical"]] }, 1, 0] }
        }
      } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, category: "$_id", count: 1, highRisk: 1 } }
    ]);
    return res.json({ success: true, data: categories });
  } catch (requestError) {
    return next(requestError);
  }
});

router.get("/tasks", requireRole(...managementRoles, "forest_officer"), async (req, res, next) => {
  const { range, error } = readDateRange(req.query);
  if (error) return res.status(400).json({ success: false, message: error });
  const match = dateMatch("createdAt", range);
  if (req.authUser.role === "forest_officer") match.assignedTo = req.authUser._id;
  try {
    const [total, statuses, priorities, completed] = await Promise.all([
      FieldTask.countDocuments(match),
      FieldTask.aggregate([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      FieldTask.aggregate([
        { $match: match },
        { $group: { _id: "$priority", count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]),
      FieldTask.countDocuments({ ...match, status: "completed" })
    ]);
    return res.json({
      success: true,
      data: {
        total,
        completed,
        completionRate: total ? Number((completed / total).toFixed(4)) : 0,
        byStatus: statuses.map(item => ({ status: item._id, count: item.count })),
        byPriority: priorities.map(item => ({ priority: item._id, count: item.count }))
      }
    });
  } catch (requestError) {
    return next(requestError);
  }
});

router.get("/officers", requireRole(...managementRoles), async (req, res, next) => {
  const { range, error } = readDateRange(req.query);
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const activity = await AuditLog.aggregate([
      {
        $match: {
          relatedModel: "FieldTask",
          ...dateMatch("createdAt", range)
        }
      },
      {
        $group: {
          _id: "$userId",
          activityCount: { $sum: 1 },
          completedActions: {
            $sum: { $cond: [{ $eq: ["$action", "field_task.completed"] }, 1, 0] }
          },
          lastActivity: { $max: "$createdAt" }
        }
      },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "actor"
        }
      },
      { $unwind: "$actor" },
      { $match: { "actor.role": "forest_officer" } },
      {
        $project: {
          _id: 0,
          userId: "$_id",
          name: "$actor.name",
          email: "$actor.email",
          activityCount: 1,
          completedActions: 1,
          lastActivity: 1
        }
      },
      { $sort: { activityCount: -1, name: 1 } }
    ]);
    const assignedTasks = await FieldTask.aggregate([
      {
        $match: {
          assignedTo: { $ne: null },
          status: "completed",
          completedAt: dateMatch("completedAt", range).completedAt || { $exists: true }
        }
      },
      { $group: { _id: "$assignedTo", completedTasks: { $sum: 1 } } }
    ]);
    const completedById = new Map(
      assignedTasks.map(item => [String(item._id), item.completedTasks])
    );
    return res.json({
      success: true,
      data: activity.map(item => ({
        ...item,
        completedTasks: completedById.get(String(item.userId)) || 0
      }))
    });
  } catch (requestError) {
    return next(requestError);
  }
});

module.exports = router;
