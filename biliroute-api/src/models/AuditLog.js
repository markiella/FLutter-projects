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
      'deleted_destination',
      'created_provider',
      'verified_provider',
      'edited_provider',
      'modified_route',
      'modified_sea_lane',
      'created_network_leg',
      'edited_network_leg',
      'deleted_network_leg',
      'created_network_junction',
      'edited_network_junction',
      'deleted_network_junction',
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
      'modified_algorithm_parameters',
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
      // ─── Events ────────────────────────────────────────────────────────────
      'created_event',
      'edited_event',
      'deleted_event',
      // ─── Support content (Profile tab: emergency numbers, FAQ, legal/about pages) ─────
      'created_emergency_contact',
      'edited_emergency_contact',
      'deleted_emergency_contact',
      'created_faq',
      'edited_faq',
      'deleted_faq',
      'edited_content_page',
      'created_travel_gateway',
      'edited_travel_gateway',
      'deleted_travel_gateway',
      'updated_issue_report',
      'created_fare_rule',
      'edited_fare_rule',
      'deleted_fare_rule',
      'imported_fare_rules',
      'undid_fare_import',
    ],
  },

  entityType: {
    type: String,
    required: true,
    enum: ['destination', 'provider', 'route', 'schedule', 'advisory', 'field_survey', 'settings', 'user', 'destination_submission', 'starting_point', 'review', 'event', 'emergency_contact', 'faq', 'content_page', 'issue_report', 'travel_gateway', 'network_leg', 'network_junction',
      'fare_rule'],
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
