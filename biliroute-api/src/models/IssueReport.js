const mongoose = require('mongoose');

// "Report incorrect info" submissions from tourists — wrong fare, closed place, bad location, etc.
// Reviewed by admins (Admin Web → Issue Reports); status moves open → reviewing → resolved/dismissed.

const TARGET_TYPES = ['destination', 'route', 'starting_point', 'app', 'other'];
const STATUSES = ['open', 'reviewing', 'resolved', 'dismissed'];

const issueReportSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Snapshots so the report stays readable even if the user later deletes their account.
  reporterName: { type: String, default: '' },
  reporterEmail: { type: String, default: '' },
  targetType: { type: String, enum: TARGET_TYPES, default: 'other' },
  targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
  targetLabel: { type: String, default: '', trim: true, maxlength: 160 },
  message: { type: String, required: [true, 'Please describe the problem'], trim: true, minlength: 10, maxlength: 1000 },
  status: { type: String, enum: STATUSES, default: 'open' },
  adminNote: { type: String, default: '', trim: true, maxlength: 500 },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedAt: { type: Date, default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

issueReportSchema.index({ status: 1, createdAt: -1 });
issueReportSchema.index({ userId: 1 });

module.exports = mongoose.model('IssueReport', issueReportSchema);
module.exports.TARGET_TYPES = TARGET_TYPES;
module.exports.STATUSES = STATUSES;
