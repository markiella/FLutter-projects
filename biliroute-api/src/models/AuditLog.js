const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  // Denormalized for display without population
  actorName: { type: String, required: true },

  action: {
    type: String,
    required: true,
    enum: [
      'created_destination',
      'edited_destination',
      'verified_destination',
      'published_destination',
      'archived_destination',
      'created_provider',
      'verified_provider',
      'edited_provider',
      'modified_route',
      'created_route',
      'deleted_route',
      'modified_schedule',
      'created_schedule',
      'deleted_schedule',
      'published_advisory',
      'deactivated_advisory',
      'approved_field_survey',
      'rejected_field_survey',
      'submitted_field_survey',
      'modified_recommendation_weights',
      // ─── Stakeholder workflow (Phase 4A) ──────────────────────────────────
      'created_stakeholder',
      'assigned_destination',
      'revoked_destination_assignment',
      'suspended_user',
      'reactivated_user',
      'submitted_destination_submission',
      'approved_destination_submission',
      'rejected_destination_submission',
      // ─── Starting points (Phase A) ────────────────────────────────────────
      'created_starting_point',
      'edited_starting_point',
      'deactivated_starting_point',
      // ─── Reviews (F18) ─────────────────────────────────────────────────────
      'hid_review',
      'unhid_review',
    ],
  },

  entityType: {
    type: String,
    required: true,
    enum: ['destination', 'provider', 'route', 'schedule', 'advisory', 'field_survey', 'settings', 'user', 'destination_submission', 'starting_point', 'review'],
  },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  entityLabel: { type: String, default: '' }, // human-readable name

  // Partial snapshots — only relevant changed fields, not full documents
  previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
  newValue: { type: mongoose.Schema.Types.Mixed, default: null },

  ipAddress: { type: String, default: null },

  timestamp: { type: Date, default: Date.now },
}, {
  // No updatedAt — audit logs are immutable
  timestamps: false,
});

auditLogSchema.index({ actorId: 1 });
auditLogSchema.index({ action: 1 });
auditLogSchema.index({ entityType: 1 });
auditLogSchema.index({ entityId: 1 });
auditLogSchema.index({ timestamp: -1 }); // newest first

module.exports = mongoose.model('AuditLog', auditLogSchema);
