const AuditLog = require("../models/AuditLog");

async function recordAuditLog({
  userId,
  action,
  description,
  incidentId = null,
  relatedModel = null,
  relatedId = null
}) {
  try {
    await AuditLog.create({
      userId,
      action,
      description,
      incidentId,
      relatedModel,
      relatedId
    });
    return null;
  } catch (error) {
    console.error(`Audit event "${action}" could not be stored:`, error.message);
    return "The change was saved, but its audit event could not be stored.";
  }
}

module.exports = { recordAuditLog };
