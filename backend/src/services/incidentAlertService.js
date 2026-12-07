const Notification = require("../models/Notification");
const User = require("../models/User");

async function createIncidentAlert({
  incident,
  createdBy,
  type,
  title,
  message,
  severity
}) {
  const targetIds = [incident.assignedTo, incident.reportedBy]
    .filter(Boolean)
    .map(String);
  const recipients = await User.find({
    isActive: true,
    $or: [
      { _id: { $in: targetIds } },
      { role: { $in: ["admin", "super_admin"] } }
    ]
  }).select("_id").lean();
  const recipientIds = [...new Set(recipients.map(user => String(user._id)))];

  if (!recipientIds.length) return 0;

  const notifications = recipientIds.map(recipient => ({
    recipient,
    createdBy,
    type,
    title,
    message,
    severity,
    relatedModel: "Incident",
    relatedId: incident._id
  }));
  const created = await Notification.insertMany(notifications);
  return created.length;
}

module.exports = { createIncidentAlert };
