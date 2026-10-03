const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');
const { logAudit } = require('../services/audit.service');
const notificationEvents = require('../services/notification.events');
const { triggerPasswordResetOtp } = require('./auth.controller');

/**
 * Admin-only stakeholder-account management.
 * Mounted under /api/v1/admin/stakeholders (see admin.routes.js), which already
 * applies `protect, restrictTo('admin')` at the router level.
 */

// ─── Create ────────────────────────────────────────────────────────────────

exports.createStakeholder = async (req, res, next) => {
  try {
    const { fullName, email, phoneNumber } = req.body;

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email address is already registered',
      });
    }

    // The stakeholder never receives or types this value: the account is
    // created with an unusable random password hash, and the stakeholder sets
    // their own real password via the existing forgot-password OTP flow
    // (triggered below). This avoids inventing a second "temp credentials"
    // mechanism and never produces a plaintext password anywhere — it is
    // generated only to satisfy the schema's `required` passwordHash field
    // and is immediately discarded (never logged, never returned).
    const unusablePassword = crypto.randomBytes(32).toString('hex');
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(unusablePassword, salt);

    const stakeholder = await User.create({
      fullName,
      email: email.toLowerCase(),
      passwordHash,
      role: 'stakeholder',
      phoneNumber: phoneNumber || '',
      // Identity was verified in person at the Tourism Office before this
      // endpoint is ever called — email verification is not a separate step.
      emailVerified: true,
      emailVerifiedAt: new Date(),
      verifiedByAdminId: req.userId,
      verifiedAt: new Date(),
    });

    // Send the stakeholder a password-reset OTP so they can set their own
    // password immediately, via the existing POST /auth/reset-password flow.
    await triggerPasswordResetOtp(stakeholder);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_stakeholder',
      entityType: 'user',
      entityId: stakeholder._id,
      entityLabel: stakeholder.fullName,
      newValue: { fullName, email: stakeholder.email },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Stakeholder account created. A password-setup code has been emailed to them.',
      data: { user: stakeholder.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

// ─── List / Get ────────────────────────────────────────────────────────────

/**
 * Serializes stakeholders with a backend-derived assignment indicator.
 * `populate()` yields null for a dangling reference, which the UI cannot tell
 * apart from "unassigned" — so the raw id and explicit flags are provided:
 *   assignedDestinationId      raw id string | null
 *   hasAssignment              true when a raw id is stored (even if dangling)
 *   assignedDestination        { _id, name, slug, publicationStatus } | null
 *   assignedDestinationMissing true when an id is stored but no destination exists
 */
async function serializeStakeholders(users, fullDestination = false) {
  const ids = users.map((u) => u.assignedDestinationId).filter(Boolean);
  const dests = ids.length
    ? await Destination.find({ _id: { $in: ids } }).select(fullDestination ? '' : 'name slug publicationStatus')
    : [];
  const byId = new Map(dests.map((d) => [String(d._id), d]));
  return users.map((u) => {
    const json = u.toPublicJSON();
    const raw = u.assignedDestinationId ? String(u.assignedDestinationId) : null;
    const dest = raw ? byId.get(raw) || null : null;
    return {
      ...json,
      assignedDestinationId: raw,
      hasAssignment: Boolean(raw),
      assignedDestination: dest,
      assignedDestinationMissing: Boolean(raw) && !dest,
    };
  });
}

exports.getStakeholders = async (req, res, next) => {
  try {
    const { accountStatus, hasAssignment } = req.query;
    const query = { role: 'stakeholder' };

    if (accountStatus) query.accountStatus = accountStatus;
    if (hasAssignment === 'true') query.assignedDestinationId = { $ne: null };
    if (hasAssignment === 'false') query.assignedDestinationId = null;

    const stakeholders = await User.find(query).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: stakeholders.length,
      data: await serializeStakeholders(stakeholders),
    });
  } catch (error) {
    next(error);
  }
};

exports.getStakeholderById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const stakeholder = await User.findOne({ _id: id, role: 'stakeholder' });

    if (!stakeholder) {
      return res.status(404).json({ success: false, message: 'Stakeholder not found' });
    }

    const submissions = await DestinationSubmission.find({ submittedBy: id })
      .sort({ createdAt: -1 });

    const [user] = await serializeStakeholders([stakeholder], true);
    res.status(200).json({
      success: true,
      data: { user, submissions },
    });
  } catch (error) {
    next(error);
  }
};

// ─── Assign / Revoke ───────────────────────────────────────────────────────

exports.assignDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { destinationId } = req.body;

    const stakeholder = await User.findOne({ _id: id, role: 'stakeholder' });
    if (!stakeholder) {
      return res.status(404).json({ success: false, message: 'Stakeholder not found' });
    }

    // A stakeholder must never end up with two destinations: revoke first.
    if (stakeholder.assignedDestinationId) {
      return res.status(400).json({
        success: false,
        message: 'This stakeholder already has an assigned destination. Revoke it before assigning a new one.',
      });
    }

    const destination = await Destination.findById(destinationId);
    if (!destination) {
      return res.status(404).json({ success: false, message: 'Destination not found' });
    }

    // Conditional write: only succeeds while the stakeholder STILL has no
    // destination, so two concurrent assigns (even of different destinations)
    // can never silently overwrite each other. The partial unique index on
    // assignedDestinationId remains the guarantee that a destination is never
    // held by two stakeholders.
    let assigned;
    try {
      assigned = await User.findOneAndUpdate(
        { _id: stakeholder._id, role: 'stakeholder', assignedDestinationId: null },
        { $set: { assignedDestinationId: destination._id } },
        { new: true }
      );
    } catch (saveErr) {
      if (saveErr.code === 11000) {
        return res.status(400).json({
          success: false,
          message: 'This destination is already assigned to another stakeholder.',
        });
      }
      throw saveErr;
    }
    if (!assigned) {
      return res.status(400).json({
        success: false,
        message: 'This stakeholder already has an assigned destination (it was just assigned by another request). Revoke it before assigning a new one.',
      });
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'assigned_destination',
      entityType: 'user',
      entityId: stakeholder._id,
      entityLabel: stakeholder.fullName,
      newValue: { assignedDestinationId: destination._id, destinationName: destination.name },
      ipAddress: req.ip,
    });

    await notificationEvents.destinationAssigned(assigned, destination);

    res.status(200).json({
      success: true,
      message: `Destination '${destination.name}' assigned to ${stakeholder.fullName}`,
      data: { user: assigned.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

exports.revokeDestination = async (req, res, next) => {
  try {
    const { id } = req.params;
    const stakeholder = await User.findOne({ _id: id, role: 'stakeholder' });
    if (!stakeholder) {
      return res.status(404).json({ success: false, message: 'Stakeholder not found' });
    }

    const previousDestinationId = stakeholder.assignedDestinationId;
    stakeholder.assignedDestinationId = null;
    await stakeholder.save();

    // Confirmed behavior: revoking does NOT touch any pending submission —
    // it is left visible in the review queue for the admin to handle
    // explicitly (approve/reject), never silently auto-rejected.

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'revoked_destination_assignment',
      entityType: 'user',
      entityId: stakeholder._id,
      entityLabel: stakeholder.fullName,
      previousValue: { assignedDestinationId: previousDestinationId },
      ipAddress: req.ip,
    });

    if (previousDestinationId) await notificationEvents.destinationRevoked(stakeholder, previousDestinationId);

    res.status(200).json({
      success: true,
      message: `Destination assignment revoked from ${stakeholder.fullName}`,
      data: { user: stakeholder.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

// ─── Suspend / Reactivate ───────────────────────────────────────────────────

exports.suspendStakeholder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const stakeholder = await User.findOne({ _id: id, role: 'stakeholder' });
    if (!stakeholder) {
      return res.status(404).json({ success: false, message: 'Stakeholder not found' });
    }

    stakeholder.accountStatus = 'suspended';
    await stakeholder.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'suspended_user',
      entityType: 'user',
      entityId: stakeholder._id,
      entityLabel: stakeholder.fullName,
      newValue: { accountStatus: 'suspended' },
      ipAddress: req.ip,
    });

    await notificationEvents.accountStatusChanged(stakeholder, 'suspended');

    res.status(200).json({
      success: true,
      message: `${stakeholder.fullName}'s account has been suspended`,
      data: { user: stakeholder.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};

exports.reactivateStakeholder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const stakeholder = await User.findOne({ _id: id, role: 'stakeholder' });
    if (!stakeholder) {
      return res.status(404).json({ success: false, message: 'Stakeholder not found' });
    }

    stakeholder.accountStatus = 'active';
    await stakeholder.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'reactivated_user',
      entityType: 'user',
      entityId: stakeholder._id,
      entityLabel: stakeholder.fullName,
      newValue: { accountStatus: 'active' },
      ipAddress: req.ip,
    });

    await notificationEvents.accountStatusChanged(stakeholder, 'active');

    res.status(200).json({
      success: true,
      message: `${stakeholder.fullName}'s account has been reactivated`,
      data: { user: stakeholder.toPublicJSON() },
    });
  } catch (error) {
    next(error);
  }
};
