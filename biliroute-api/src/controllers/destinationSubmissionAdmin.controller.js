const crypto = require('crypto');
const mongoose = require('mongoose');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');
const User = require('../models/User');
const { logAudit } = require('../services/audit.service');
const notificationEvents = require('../services/notification.events');
const {
  APPROVAL_CLAIM_TTL_MS,
  flattenProposedData,
  proposalToPlain,
  pickSlug,
  isSlugConflict,
} = require('../services/destinationSubmission.service');

/**
 * Admin-only destination-submission review queue.
 * Mounted under /api/v1/admin/destination-submissions, `protect,
 * restrictTo('admin')` applied at the router level.
 */

const MAX_SLUG_ATTEMPTS = 10;

class ApprovalError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}
class ClaimLost extends Error {}

// ─── List / Get ────────────────────────────────────────────────────────────

exports.getSubmissions = async (req, res, next) => {
  try {
    const { status, submissionType } = req.query;
    const query = {};
    if (status) query.status = status;
    if (submissionType) query.submissionType = submissionType;

    const submissions = await DestinationSubmission.find(query)
      .populate('submittedBy', 'fullName email')
      .populate('destinationId', 'name slug publicationStatus')
      .populate('reviewedBy', 'fullName email')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: submissions.length, data: submissions });
  } catch (error) {
    next(error);
  }
};

exports.getSubmissionById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const submission = await DestinationSubmission.findById(id)
      .populate('submittedBy', 'fullName email assignedDestinationId')
      .populate('destinationId') // full current live doc, for the admin diff view
      .populate('reviewedBy', 'fullName email');

    if (!submission) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }

    res.status(200).json({ success: true, data: submission });
  } catch (error) {
    next(error);
  }
};

const submitterInfo = async (submittedBy) => {
  const u = await User.findById(submittedBy).select('fullName');
  return { id: submittedBy, name: u ? u.fullName : null };
};

// ─── Reject ────────────────────────────────────────────────────────────────
// Single document, single conditional write. It also requires that NO approval
// claim exists: a claim means an approval is in flight or was interrupted after
// side effects may have been applied, so rejecting would leave applied content
// next to a "rejected" record. The admin must finish the approval instead
// (see docs/stakeholder-approval-recovery.md).

exports.rejectSubmission = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reviewNotes } = req.body; // required by validator

    const submission = await DestinationSubmission.findOneAndUpdate(
      { _id: id, status: 'pending', approvalClaim: null },
      { $set: { status: 'rejected', reviewedBy: req.userId, reviewedAt: new Date(), reviewNotes } },
      { new: true }
    );

    if (!submission) {
      const exists = await DestinationSubmission.findById(id);
      if (!exists) {
        return res.status(404).json({ success: false, message: 'Submission not found' });
      }
      if (exists.status === 'pending' && exists.approvalClaim) {
        return res.status(400).json({
          success: false,
          message: 'An approval for this submission is in progress or was interrupted, so it cannot be rejected. Retry Approve to complete it (see the recovery guide).',
        });
      }
      return res.status(400).json({
        success: false,
        message: `This submission has already been reviewed (status: ${exists.status}).`,
      });
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'rejected_destination_submission',
      entityType: 'destination_submission',
      entityId: submission._id,
      entityLabel: submission.submissionType === 'edit'
        ? `Edit for destination ${submission.destinationId}`
        : 'New destination proposal',
      previousValue: { status: 'pending', submissionType: submission.submissionType },
      newValue: {
        status: 'rejected',
        reviewNotes,
        submittedBy: await submitterInfo(submission.submittedBy),
        reviewedBy: { id: req.userId, name: req.user.fullName },
      },
      ipAddress: req.ip,
    });

    await notificationEvents.submissionRejected(submission);

    res.status(200).json({
      success: true,
      message: 'Submission rejected. The approved public destination is unchanged.',
      data: submission,
    });
  } catch (error) {
    next(error);
  }
};

// ─── Approve ───────────────────────────────────────────────────────────────
//
// Protocol (same steps in both paths):
//   1. CLAIM   — conditional findOneAndUpdate on {status:'pending', no active
//                claim}. Exactly one request wins. `status` stays 'pending'.
//                For 'create' the claim pre-allocates the new Destination's
//                _id, so a retry reuses THE SAME destination (ownership is by
//                this durable id, never inferred from a slug).
//   2. EFFECTS — content write (edit: dot-path $set of only proposed fields;
//                create: Destination with the pre-allocated _id, as a draft)
//                and, for create, conditional auto-assign of the submitter.
//   3. FINALIZE— conditional flip 'pending' -> 'approved' keyed on the claim
//                token, clearing the claim.
// A submission therefore only ever reads 'approved' after every side effect
// succeeded. If a step fails after work may have been done, the claim is KEPT
// and marked failedAt/failureMessage (operation state for recovery); if the
// failure happened before any write, the claim is released.
//
// With a real replica set / Atlas all three steps run in one
// session.withTransaction() and are atomic (any failure aborts everything).
// On a standalone MongoDB — this project's real dev database (verified: error
// code 20) — transactions are unavailable and the steps run sequentially.
// That path is CRASH-RECOVERABLE, NOT ATOMIC: a process death between steps
// leaves a claim (and possibly an applied edit / created draft) behind, which
// the next Approve resumes idempotently. The transactional path is NOT
// exercised by the automated tests (no replica set can start in this
// environment).

const claimIsActive = (claim, now = Date.now()) =>
  Boolean(claim) && !claim.failedAt && now - new Date(claim.at).getTime() <= APPROVAL_CLAIM_TTL_MS;

async function claimSubmission(submission, adminId, session) {
  const old = submission.approvalClaim;
  const now = new Date();
  const token = crypto.randomUUID();
  const destinationId = submission.submissionType === 'create'
    ? (old && old.destinationId) || new mongoose.Types.ObjectId()
    : null;

  const filter = { _id: submission._id, status: 'pending' };
  if (old) {
    filter['approvalClaim.token'] = old.token;
    if (!old.failedAt) filter['approvalClaim.at'] = { $lt: new Date(now.getTime() - APPROVAL_CLAIM_TTL_MS) };
  } else {
    filter.approvalClaim = null;
  }

  const doc = await DestinationSubmission.findOneAndUpdate(
    filter,
    { $set: { approvalClaim: { token, by: adminId, at: now, destinationId, failedAt: null, failureMessage: null } } },
    { new: true, session }
  );
  return doc ? { token, destinationId } : null;
}

async function ensureStillOwnedBySubmitter(submission, session) {
  const currentOwner = await User.findOne({ assignedDestinationId: submission.destinationId }).session(session || null);
  const originalSubmitterId = String(submission.submittedBy);
  const currentOwnerId = currentOwner ? String(currentOwner._id) : null;
  if (currentOwnerId !== originalSubmitterId) {
    throw new ApprovalError(
      currentOwner
        ? 'This destination has been reassigned to a different stakeholder since this edit was submitted. Reject this submission; the current stakeholder may resubmit if the change is still needed.'
        : 'This destination is no longer assigned to any stakeholder. Reject this submission before approving further changes.',
      409
    );
  }
}

async function applyEdit(submission, session) {
  const ops = flattenProposedData(proposalToPlain(submission.proposedData));
  const destination = Object.keys(ops).length === 0
    ? await Destination.findById(submission.destinationId).session(session || null)
    : await Destination.findByIdAndUpdate(
      submission.destinationId,
      { $set: ops },
      { new: true, runValidators: true, session }
    );
  if (!destination) {
    throw new ApprovalError('The destination this edit targets no longer exists. Reject this submission.', 404);
  }
  return destination;
}

async function applyCreate(submission, claim, session, slugStart) {
  const existing = await Destination.findById(claim.destinationId).session(session || null);
  if (existing) return existing; // retry after a partial attempt: reuse, never duplicate

  const proposed = proposalToPlain(submission.proposedData);
  let start = slugStart;
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const { slug, index } = await pickSlug(proposed.name, start, session);
    try {
      const [created] = await Destination.create(
        [{ ...proposed, _id: claim.destinationId, slug, publicationStatus: 'draft', verificationStatus: 'pending' }],
        { session }
      );
      return created;
    } catch (err) {
      if (isSlugConflict(err)) {
        if (session) {
          // A duplicate-key error aborts a transaction: signal the caller to
          // restart the whole transaction from the next suffix.
          throw Object.assign(new Error('slug conflict'), { slugConflictAt: index });
        }
        start = index + 1; // lost a slug race; try the next suffix
        continue;
      }
      if (err.code === 11000) {
        // _id already exists: a concurrent attempt of THIS claim created it.
        const again = await Destination.findById(claim.destinationId).session(session || null);
        if (again) return again;
      }
      throw err;
    }
  }
  throw new ApprovalError('Could not allocate a unique slug for the new destination.', 500);
}

/** Conditional auto-assign of the submitter. Returns true when they now hold `destination`. */
async function assignSubmitter(submission, destination, session) {
  const updated = await User.findOneAndUpdate(
    { _id: submission.submittedBy, role: 'stakeholder', assignedDestinationId: null },
    { $set: { assignedDestinationId: destination._id } },
    { new: true, session }
  );
  if (updated) return true;
  const current = await User.findById(submission.submittedBy).session(session || null);
  // Already holds THIS destination (an earlier attempt of this claim did it) -> still true.
  return Boolean(current && String(current.assignedDestinationId) === String(destination._id));
}

/**
 * Errors that prove NOTHING was written (the target is missing, or schema
 * validation failed before the write). Anything else — a timeout, a dropped
 * connection — may have written, so the claim must be kept for recovery.
 */
const provesNoWrite = (err) => err instanceof ApprovalError || (err && err.name === 'ValidationError');

async function applyEffects(submission, claim, progress, session, slugStart) {
  if (submission.submissionType === 'edit') {
    await ensureStillOwnedBySubmitter(submission, session); // re-check AFTER the claim
    progress.started = true; // from here a failure MAY have written
    try {
      const destination = await applyEdit(submission, session);
      return { destination, assigned: false };
    } catch (err) {
      if (provesNoWrite(err)) progress.started = false;
      throw err;
    }
  }
  progress.started = true;
  let destination;
  try {
    destination = await applyCreate(submission, claim, session, slugStart);
  } catch (err) {
    if (provesNoWrite(err)) progress.started = false;
    throw err;
  }
  const assigned = await assignSubmitter(submission, destination, session);
  return { destination, assigned };
}

function finalizeApproval(submission, claim, adminId, reviewNotes, session) {
  return DestinationSubmission.findOneAndUpdate(
    { _id: submission._id, status: 'pending', 'approvalClaim.token': claim.token },
    {
      $set: {
        status: 'approved',
        reviewedBy: adminId,
        reviewedAt: new Date(),
        reviewNotes: reviewNotes || null,
        ...(submission.submissionType === 'create' ? { destinationId: claim.destinationId } : {}),
      },
      $unset: { approvalClaim: 1 },
    },
    { new: true, session }
  );
}

/** Standalone path: sequential, crash-recoverable, NOT atomic. */
async function approveStandalone(submission, adminId, reviewNotes) {
  const claim = await claimSubmission(submission, adminId, null);
  if (!claim) return { lost: true };

  const progress = { started: false };
  try {
    const effects = await applyEffects(submission, claim, progress, null, 0);
    const final = await finalizeApproval(submission, claim, adminId, reviewNotes, null);
    if (!final) return { lost: true }; // claim was force-cleared by an operator; leave state alone
    return { final, ...effects, usedTransaction: false };
  } catch (err) {
    await recordFailure(submission._id, claim.token, err, progress.started);
    throw err;
  }
}

/**
 * Failure handling. If nothing was written yet, release the claim. Otherwise
 * KEEP it and mark it failed so the durable association (destination id,
 * applied edit) survives for the retry. If even this bookkeeping write fails,
 * the claim simply ages out (APPROVAL_CLAIM_TTL_MS) and becomes takeable —
 * the recovery state is still on the document.
 */
async function recordFailure(submissionId, token, err, keepClaim) {
  try {
    if (keepClaim) {
      await DestinationSubmission.updateOne(
        { _id: submissionId, 'approvalClaim.token': token },
        { $set: { 'approvalClaim.failedAt': new Date(), 'approvalClaim.failureMessage': String(err && err.message).slice(0, 500) } }
      );
    } else {
      await DestinationSubmission.updateOne(
        { _id: submissionId, 'approvalClaim.token': token },
        { $unset: { approvalClaim: 1 } }
      );
    }
  } catch (bookkeepingErr) {
    console.error('[approval-recovery] could not update claim after a failure', {
      submissionId: String(submissionId),
      keepClaim,
      original: err && err.message,
      bookkeeping: bookkeepingErr.message,
    });
  }
}

/** Transactional path (replica set / Atlas). Any failure aborts everything, including the claim. */
async function approveInTransaction(submission, adminId, reviewNotes) {
  let slugStart = 0;
  for (let round = 0; round < MAX_SLUG_ATTEMPTS; round += 1) {
    const session = await mongoose.startSession();
    try {
      let out;
      await session.withTransaction(async () => {
        const claim = await claimSubmission(submission, adminId, session);
        if (!claim) throw new ClaimLost();
        const effects = await applyEffects(submission, claim, { started: false }, session, slugStart);
        const final = await finalizeApproval(submission, claim, adminId, reviewNotes, session);
        if (!final) throw new ClaimLost(); // abort: never commit side effects for a lost claim
        out = { final, ...effects, usedTransaction: true };
      });
      return out;
    } catch (err) {
      if (err instanceof ClaimLost) return { lost: true };
      if (err.slugConflictAt !== undefined) {
        slugStart = err.slugConflictAt + 1;
        continue;
      }
      throw err; // includes code 20 (standalone) -> caller falls back
    } finally {
      await session.endSession();
    }
  }
  throw new ApprovalError('Could not allocate a unique slug for the new destination.', 500);
}

exports.approveSubmission = async (req, res, next) => {
  const { id } = req.params;
  const { reviewNotes } = req.body;

  try {
    const submission = await DestinationSubmission.findById(id);
    if (!submission) {
      return res.status(404).json({ success: false, message: 'Submission not found' });
    }
    if (submission.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: `This submission has already been reviewed (status: ${submission.status}).`,
      });
    }
    if (claimIsActive(submission.approvalClaim)) {
      return res.status(400).json({
        success: false,
        message: 'An approval for this submission is already in progress. If it was interrupted, try again shortly.',
      });
    }

    // Required safeguard: block approval of a stale edit whose destination has
    // since been reassigned. (Re-checked again after the claim.)
    if (submission.submissionType === 'edit') {
      await ensureStillOwnedBySubmitter(submission, null);
    }

    const resumed = Boolean(submission.approvalClaim);
    let outcome;
    try {
      outcome = await approveInTransaction(submission, req.userId, reviewNotes);
    } catch (txnErr) {
      if (txnErr.code === 20) {
        outcome = await approveStandalone(submission, req.userId, reviewNotes);
      } else {
        throw txnErr;
      }
    }

    if (outcome.lost) {
      return res.status(400).json({
        success: false,
        message: 'This submission is being (or has just been) reviewed by another request.',
      });
    }

    const submitter = await submitterInfo(submission.submittedBy);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'approved_destination_submission',
      entityType: 'destination_submission',
      entityId: submission._id,
      entityLabel: outcome.destination.name,
      previousValue: { status: 'pending', submissionType: submission.submissionType },
      newValue: {
        status: 'approved',
        destinationId: outcome.destination._id,
        usedTransaction: outcome.usedTransaction,
        resumedInterruptedApproval: resumed,
        submittedBy: submitter,
        reviewedBy: { id: req.userId, name: req.user.fullName },
        reviewNotes: reviewNotes || null,
      },
      ipAddress: req.ip,
    });

    // Only when the submitter really ended up holding the new destination.
    if (submission.submissionType === 'create' && outcome.assigned) {
      await logAudit({
        actorId: req.userId,
        actorName: req.user.fullName,
        action: 'assigned_destination',
        entityType: 'user',
        entityId: submission.submittedBy,
        entityLabel: submitter.name || '',
        newValue: {
          assignedDestinationId: outcome.destination._id,
          destinationName: outcome.destination.name,
          viaApprovedCreateSubmission: submission._id,
        },
        ipAddress: req.ip,
      });
    }

    await notificationEvents.submissionApproved(submission, outcome);
    if (submission.submissionType === 'create' && !outcome.assigned) {
      await notificationEvents.approvalNeedsAttention(submission, outcome.destination, req.userId);
    }

    res.status(200).json({
      success: true,
      message: submission.submissionType === 'edit'
        ? `Approved. '${outcome.destination.name}' has been updated.`
        : `Approved. '${outcome.destination.name}' was created as a draft — publish it separately when ready.`,
      data: { submission: outcome.final, destination: outcome.destination },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  }
};
