const Destination = require('../models/Destination');
const User = require('../models/User');
const { notify, activeAdminIds, safely, clip } = require('./notification.service');

/**
 * One function per business event. Controllers call these AFTER the operation succeeded. Every
 * function is wrapped in `safely`, so a failure while resolving recipients / names / inserting can
 * never propagate to the request. Dedupe keys are stable identities of the underlying event, so
 * retries and re-processing (e.g. a resumed interrupted approval) cannot notify twice.
 *
 * Messages deliberately contain only names and the reviewer's own notes — never credentials, OTPs,
 * tokens, email addresses or proposed field values.
 */

const stamp = (doc) => (doc && doc.updatedAt ? new Date(doc.updatedAt).getTime() : Date.now());

const destinationNameById = async (id) => {
  if (!id) return null;
  const d = await Destination.findById(id).select('name').lean();
  return d ? d.name : null;
};

const proposedName = (submission) => (submission.proposedData && submission.proposedData.name) || null;

const q = (name, fallback) => (name ? `'${name}'` : fallback);

// ─── Stakeholder → admins ───────────────────────────────────────────────────

/** A stakeholder submitted a new destination / proposed an edit / resubmitted a rejected submission. */
exports.submissionSubmitted = (submission, submitter, { resubmitted = false } = {}) =>
  safely('submissionSubmitted', async () => {
    const recipients = await activeAdminIds(submitter._id); // never the submitter's own action
    if (recipients.length === 0) return null;
    const who = submitter.fullName || 'A stakeholder';
    const isEdit = submission.submissionType === 'edit';
    const name = isEdit ? await destinationNameById(submission.destinationId) : proposedName(submission);

    let type; let title; let message; let key;
    if (resubmitted) {
      type = 'submission_resubmitted';
      title = 'Submission resubmitted';
      message = `${who} resubmitted a corrected ${isEdit ? 'edit' : 'destination proposal'}${name ? ` for ${q(name)}` : ''}.`;
      key = `submission:${submission._id}:resubmitted:${stamp(submission)}`;
    } else if (isEdit) {
      type = 'submission_edit_proposed';
      title = 'Edit proposed';
      message = `${who} proposed changes to ${q(name, 'their destination')}.`;
      key = `submission:${submission._id}:submitted:${new Date(submission.createdAt || Date.now()).getTime()}`;
    } else {
      type = 'submission_created';
      title = 'New destination proposed';
      message = `${who} submitted a new destination proposal${name ? `: ${q(name)}` : ''}.`;
      key = `submission:${submission._id}:submitted:${new Date(submission.createdAt || Date.now()).getTime()}`;
    }
    return notify({
      recipients, type, category: 'submission', title, message,
      entityType: 'destination_submission', entityId: submission._id, dedupeKey: key,
    });
  });

// ─── Admin review → stakeholder ─────────────────────────────────────────────

exports.submissionApproved = (submission, outcome) =>
  safely('submissionApproved', async () => {
    const name = outcome && outcome.destination ? outcome.destination.name : null;
    const isEdit = submission.submissionType === 'edit';
    const message = isEdit
      ? `Your proposed changes to ${q(name, 'your destination')} were approved and applied.`
      : `Your new destination ${q(name, 'proposal')} was approved and created as a draft.${outcome && outcome.assigned ? ' It is now assigned to you.' : ''} The Tourism Office will publish it separately.`;
    return notify({
      recipients: [submission.submittedBy],
      type: 'submission_approved', category: 'submission', title: 'Submission approved', message,
      entityType: 'destination_submission', entityId: submission._id,
      dedupeKey: `submission:${submission._id}:approved`, // terminal, once per submission
    });
  });

exports.submissionRejected = (submission) =>
  safely('submissionRejected', async () => {
    const isEdit = submission.submissionType === 'edit';
    const name = isEdit ? await destinationNameById(submission.destinationId) : proposedName(submission);
    const notes = submission.reviewNotes ? ` Reviewer notes: ${clip(submission.reviewNotes, 300)}` : '';
    return notify({
      recipients: [submission.submittedBy],
      type: 'submission_rejected', category: 'submission', title: 'Submission needs corrections',
      message: `Your ${isEdit ? 'changes to' : 'proposal for'} ${q(name, isEdit ? 'your destination' : 'a new destination')} were rejected.${notes} You can correct it and resubmit.`,
      entityType: 'destination_submission', entityId: submission._id,
      dedupeKey: `submission:${submission._id}:rejected:${new Date(submission.reviewedAt || Date.now()).getTime()}`,
    });
  });

/** Create-approval succeeded but the submitter did not receive the destination (e.g. already assigned elsewhere). */
exports.approvalNeedsAttention = (submission, destination, actorId) =>
  safely('approvalNeedsAttention', async () => {
    const recipients = await activeAdminIds(actorId);
    if (recipients.length === 0) return null;
    const submitter = await User.findById(submission.submittedBy).select('fullName').lean();
    return notify({
      recipients,
      type: 'approval_needs_attention', category: 'assignment', title: 'Approved destination not assigned',
      message: `${destination ? q(destination.name) : 'A destination'} was created from ${submitter ? submitter.fullName : 'a stakeholder'}'s approved proposal but was not assigned to them. Review the assignment.`,
      entityType: 'destination_submission', entityId: submission._id,
      dedupeKey: `submission:${submission._id}:approved-unassigned`,
    });
  });

// ─── Admin account actions → stakeholder ────────────────────────────────────

exports.destinationAssigned = (stakeholder, destination) =>
  safely('destinationAssigned', () => notify({
    recipients: [stakeholder._id],
    type: 'destination_assigned', category: 'assignment', title: 'Destination assigned',
    message: `You were assigned ${q(destination && destination.name, 'a destination')}. You can now propose changes to it.`,
    entityType: 'destination', entityId: destination ? destination._id : null,
    dedupeKey: `assignment:${stakeholder._id}:${destination ? destination._id : 'none'}:assigned:${stamp(stakeholder)}`,
  }));

exports.destinationRevoked = (stakeholder, previousDestinationId) =>
  safely('destinationRevoked', async () => {
    const name = await destinationNameById(previousDestinationId);
    return notify({
      recipients: [stakeholder._id],
      type: 'destination_revoked', category: 'assignment', title: 'Destination assignment removed',
      message: `Your assignment to ${q(name, 'your destination')} was removed by the Tourism Office.`,
      entityType: 'user', entityId: stakeholder._id,
      dedupeKey: `assignment:${stakeholder._id}:${previousDestinationId || 'none'}:revoked:${stamp(stakeholder)}`,
    });
  });

exports.accountStatusChanged = (stakeholder, status) =>
  safely('accountStatusChanged', () => {
    const suspended = status === 'suspended';
    return notify({
      recipients: [stakeholder._id],
      type: suspended ? 'account_suspended' : 'account_reactivated', category: 'account',
      title: suspended ? 'Account suspended' : 'Account reactivated',
      message: suspended
        ? 'Your account was suspended by the Tourism Office. Contact them for details.'
        : 'Your account was reactivated. You can use the portal again.',
      entityType: 'user', entityId: stakeholder._id,
      dedupeKey: `account:${stakeholder._id}:${status}:${stamp(stakeholder)}`,
    });
  });

// ─── Stakeholder reply → the reviewing tourist (F18 acceptance scenario #23) ───

exports.reviewReplied = (review, destinationName) =>
  safely('reviewReplied', () => notify({
    recipients: [review.userId],
    type: 'review_reply', category: 'review', title: 'Reply to your review',
    message: `The owner of ${q(destinationName, 'the destination')} replied to your review.`,
    entityType: 'review', entityId: review._id,
    dedupeKey: `review:${review._id}:reply:${stamp(review)}`,
  }));

// ─── Admin destination changes → the stakeholder it is ACTUALLY assigned to ───

/** kind: 'updated' | 'published' | 'archived'. No-op when no stakeholder holds this destination. */
exports.destinationChangedByAdmin = (kind, destination) =>
  safely('destinationChangedByAdmin', async () => {
    const owner = await User.findOne({ role: 'stakeholder', assignedDestinationId: destination._id }).select('_id').lean();
    if (!owner) return null;
    const copy = {
      updated: ['destination_updated', 'Destination updated', `The Tourism Office updated ${q(destination.name)}.`],
      published: ['destination_published', 'Destination published', `${q(destination.name)} is now published.`],
      archived: ['destination_archived', 'Destination archived', `${q(destination.name)} was archived by the Tourism Office.`],
    }[kind];
    if (!copy) return null;
    return notify({
      recipients: [owner._id],
      type: copy[0], category: 'destination', title: copy[1], message: copy[2],
      entityType: 'destination', entityId: destination._id,
      dedupeKey: `destination:${destination._id}:${kind}:${stamp(destination)}`,
    });
  });

/** `affected` are the stakeholders whose assignment was cleared by the deletion. */
exports.destinationDeleted = (destination, affected) =>
  safely('destinationDeleted', async () => {
    for (const u of affected) {
      await notify({
        recipients: [u._id],
        type: 'destination_deleted', category: 'assignment', title: 'Destination removed',
        message: `${q(destination.name)} was removed by the Tourism Office and is no longer assigned to you.`,
        entityType: 'user', entityId: u._id,
        dedupeKey: `destination:${destination._id}:deleted:${u._id}`,
      });
    }
    return null;
  });
