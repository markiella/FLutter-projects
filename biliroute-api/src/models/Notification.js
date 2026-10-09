const mongoose = require('mongoose');

// Persisted, per-recipient notification. One document per recipient (fan-out on write) so each
// user has independent read state. Created ONLY by the backend after a successful operation
// (see services/notification.service.js) — there is no endpoint that creates one.

const NOTIFICATION_TYPES = [
  // → admins
  'submission_created',
  'submission_edit_proposed',
  'submission_resubmitted',
  'approval_needs_attention',
  // → stakeholders
  'submission_approved',
  'submission_rejected',
  'destination_assigned',
  'destination_revoked',
  'account_suspended',
  'account_reactivated',
  'destination_updated',
  'destination_published',
  'destination_archived',
  'destination_deleted',
  // → tourists (F14's 3 decided notification types)
  'review_reply',
  'advisory_favorite',
  'route_available',
];

const NOTIFICATION_CATEGORIES = ['submission', 'assignment', 'account', 'destination', 'review', 'advisory', 'route'];

const notificationSchema = new mongoose.Schema({
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  category: { type: String, enum: NOTIFICATION_CATEGORIES, required: true },
  title: { type: String, required: true, maxlength: 140 },
  message: { type: String, required: true, maxlength: 600 },
  // Reference only. Each frontend maps (entityType, entityId) to its own routes; the API never sends URLs.
  entityType: { type: String, enum: ['destination_submission', 'destination', 'user', 'review'], default: null },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  readAt: { type: Date, default: null },
  // Stable identity of the underlying event for this recipient; makes creation idempotent.
  dedupeKey: { type: String, required: true },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: false },
  toJSON: {
    transform: (_doc, ret) => {
      delete ret.dedupeKey;
      delete ret.recipientId;
      delete ret.__v;
      return ret;
    },
  },
});

notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, readAt: 1 });
notificationSchema.index({ recipientId: 1, dedupeKey: 1 }, { unique: true });

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
module.exports.NOTIFICATION_CATEGORIES = NOTIFICATION_CATEGORIES;
