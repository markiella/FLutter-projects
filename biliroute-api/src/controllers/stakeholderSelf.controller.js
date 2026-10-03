const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');
const { logAudit } = require('../services/audit.service');
const notificationEvents = require('../services/notification.events');
const {
  whitelistProposedData,
  proposalToPlain,
  validateProposal,
} = require('../services/destinationSubmission.service');

/**
 * Stakeholder self-service endpoints.
 * Mounted under /api/v1/stakeholder (see stakeholder.routes.js), which
 * applies `protect, restrictTo('stakeholder')` at the router level.
 */

const invalid = (res, errors) =>
  res.status(400).json({
    success: false,
    message: `Proposed changes are invalid: ${errors.map((e) => `${e.field}: ${e.message}`).join('; ')}`,
    errors,
  });

/**
 * Casts the whitelisted proposal through the submission schema (so stored data
 * is exactly what approval will later read), then validates the FULLY MERGED
 * result against the real Destination schema. Returns { plain } on success or
 * { errors } when the proposal could never be approved.
 */
async function castAndValidate(doc, { submissionType, destination }) {
  try {
    await doc.validate();
  } catch (err) {
    if (err.name === 'ValidationError') {
      return { errors: Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })) };
    }
    throw err;
  }
  const plain = proposalToPlain(doc.proposedData);
  const errors = await validateProposal({ submissionType, destination, proposedPlain: plain });
  return errors ? { errors } : { plain };
}

exports.getMyDestination = async (req, res, next) => {
  try {
    if (!req.user.assignedDestinationId) {
      return res.status(404).json({
        success: false,
        message: 'No destination is assigned to your account yet. You may propose a new destination instead.',
      });
    }

    const destination = await Destination.findById(req.user.assignedDestinationId);
    if (!destination) {
      return res.status(404).json({ success: false, message: 'Assigned destination not found' });
    }

    res.status(200).json({ success: true, data: destination });
  } catch (error) {
    next(error);
  }
};

exports.getMySubmissions = async (req, res, next) => {
  try {
    const { status } = req.query;
    const query = { submittedBy: req.userId };
    if (status) query.status = status;

    const submissions = await DestinationSubmission.find(query)
      .populate('destinationId', 'name slug publicationStatus')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: submissions.length, data: submissions });
  } catch (error) {
    next(error);
  }
};

exports.createSubmission = async (req, res, next) => {
  try {
    const { submissionType, destinationId, proposedData } = req.body;
    const whitelisted = whitelistProposedData(proposedData);

    if (submissionType === 'edit') {
      if (!destinationId) {
        return res.status(400).json({ success: false, message: 'destinationId is required for an edit submission' });
      }
      // A stakeholder may only propose edits to their own assigned destination —
      // never another stakeholder's.
      if (!req.user.assignedDestinationId || String(req.user.assignedDestinationId) !== String(destinationId)) {
        return res.status(403).json({
          success: false,
          message: 'You may only submit edits for your own assigned destination.',
        });
      }

      const destination = await Destination.findById(destinationId);
      if (!destination) {
        return res.status(404).json({ success: false, message: 'Your assigned destination no longer exists.' });
      }

      const submission = new DestinationSubmission({
        submissionType: 'edit',
        destinationId,
        submittedBy: req.userId,
        proposedData: whitelisted,
        submitterAssignedDestinationIdAtSubmission: req.user.assignedDestinationId,
      });
      const checked = await castAndValidate(submission, { submissionType: 'edit', destination });
      if (checked.errors) return invalid(res, checked.errors);
      await submission.save();

      await logAudit({
        actorId: req.userId,
        actorName: req.user.fullName,
        action: 'submitted_destination_submission',
        entityType: 'destination_submission',
        entityId: submission._id,
        entityLabel: `Edit for destination ${destination.name}`,
        newValue: submission.toObject(),
        ipAddress: req.ip,
      });

      await notificationEvents.submissionSubmitted(submission, req.user);

      return res.status(201).json({
        success: true,
        message: 'Edit submitted for admin review',
        data: submission,
      });
    }

    if (submissionType === 'create') {
      // A stakeholder may only propose a brand-new destination if they don't
      // already manage one.
      if (req.user.assignedDestinationId) {
        return res.status(400).json({
          success: false,
          message: 'You already have an assigned destination. Submit an edit instead of proposing a new one.',
        });
      }

      const submission = new DestinationSubmission({
        submissionType: 'create',
        destinationId: null,
        submittedBy: req.userId,
        proposedData: whitelisted,
        submitterAssignedDestinationIdAtSubmission: null,
      });
      const checked = await castAndValidate(submission, { submissionType: 'create', destination: null });
      if (checked.errors) return invalid(res, checked.errors);
      await submission.save();

      await logAudit({
        actorId: req.userId,
        actorName: req.user.fullName,
        action: 'submitted_destination_submission',
        entityType: 'destination_submission',
        entityId: submission._id,
        entityLabel: whitelisted.name || 'New destination proposal',
        newValue: submission.toObject(),
        ipAddress: req.ip,
      });

      await notificationEvents.submissionSubmitted(submission, req.user);

      return res.status(201).json({
        success: true,
        message: 'New destination proposal submitted for admin review',
        data: submission,
      });
    }

    return res.status(400).json({ success: false, message: "submissionType must be 'create' or 'edit'" });
  } catch (error) {
    // Either duplicate-submission partial unique index firing.
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'You already have a pending submission for this destination. Wait for it to be reviewed, or resubmit after a rejection.',
      });
    }
    next(error);
  }
};

exports.resubmit = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { proposedData } = req.body;

    const submission = await DestinationSubmission.findOne({ _id: id, submittedBy: req.userId });
    if (!submission) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    if (submission.status !== 'rejected') {
      return res.status(400).json({
        success: false,
        message: 'Only a rejected submission can be resubmitted.',
      });
    }

    // Snapshot of the rejected state, for an accurate audit trail.
    const previousState = {
      status: submission.status,
      reviewedBy: submission.reviewedBy,
      reviewedAt: submission.reviewedAt,
      reviewNotes: submission.reviewNotes,
      proposedData: proposalToPlain(submission.proposedData),
    };

    let destination = null;
    // For an 'edit' resubmission, re-check the stakeholder still owns this
    // destination (they may have been revoked since the original submission).
    if (submission.submissionType === 'edit') {
      if (!req.user.assignedDestinationId || String(req.user.assignedDestinationId) !== String(submission.destinationId)) {
        return res.status(403).json({
          success: false,
          message: 'You are no longer assigned to this destination, so this submission cannot be resubmitted.',
        });
      }
      destination = await Destination.findById(submission.destinationId);
      if (!destination) {
        return res.status(404).json({ success: false, message: 'Your assigned destination no longer exists.' });
      }
    } else if (req.user.assignedDestinationId) {
      // 'create' resubmission — only makes sense if still unassigned.
      return res.status(400).json({
        success: false,
        message: 'You already have an assigned destination; this proposal can no longer be resubmitted.',
      });
    }

    submission.proposedData = whitelistProposedData(proposedData);
    submission.status = 'pending';
    submission.reviewedBy = null;
    submission.reviewedAt = null;
    submission.reviewNotes = null;
    submission.submitterAssignedDestinationIdAtSubmission = req.user.assignedDestinationId || null;

    const checked = await castAndValidate(submission, { submissionType: submission.submissionType, destination });
    if (checked.errors) return invalid(res, checked.errors);

    try {
      await submission.save();
    } catch (saveErr) {
      if (saveErr.code === 11000) {
        return res.status(400).json({
          success: false,
          message: 'A pending submission already exists for this destination.',
        });
      }
      throw saveErr;
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'submitted_destination_submission',
      entityType: 'destination_submission',
      entityId: submission._id,
      entityLabel: 'Resubmission after rejection',
      previousValue: previousState,
      newValue: submission.toObject(),
      ipAddress: req.ip,
    });

    await notificationEvents.submissionSubmitted(submission, req.user, { resubmitted: true });

    res.status(200).json({
      success: true,
      message: 'Resubmitted for admin review',
      data: submission,
    });
  } catch (error) {
    next(error);
  }
};
