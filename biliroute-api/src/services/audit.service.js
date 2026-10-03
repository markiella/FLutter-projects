const AuditLog = require('../models/AuditLog');

/**
 * Creates an audit log entry for administrative actions.
 */
const logAudit = async ({
  actorId,
  actorName,
  action,
  entityType,
  entityId,
  entityLabel = '',
  previousValue = null,
  newValue = null,
  ipAddress = null,
}) => {
  try {
    await AuditLog.create({
      actorId,
      actorName,
      action,
      entityType,
      entityId,
      entityLabel,
      previousValue,
      newValue,
      ipAddress,
      timestamp: new Date(),
    });
  } catch (error) {
    console.error('⚠️ Failed to write audit log:', error.message);
  }
};

module.exports = { logAudit };
