const mongoose = require('mongoose');

// Tourism-Office-managed emergency directory shown (tap-to-call) in the tourist app's Profile →
// Safety section. There is no hardcoded list anywhere in the apps — this collection is the single
// source of truth. A contact with an empty `phone` is a placeholder: the tourist app shows it as
// "Number not yet provided" with no call button, so nothing is ever invented.

const CATEGORIES = [
  'National Hotline', 'Disaster Response', 'Coast Guard', 'Police', 'Fire',
  'Hospital', 'Tourism Office', 'Other',
];

const emergencyContactSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 120 },
  category: { type: String, enum: CATEGORIES, default: 'Other' },
  phone: { type: String, default: '', trim: true, maxlength: 40 },
  municipality: { type: String, default: '', trim: true },
  description: { type: String, default: '', trim: true, maxlength: 300 },
  sortOrder: { type: Number, default: 100 },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

emergencyContactSchema.index({ isActive: 1, sortOrder: 1 });

module.exports = mongoose.model('EmergencyContact', emergencyContactSchema);
module.exports.CATEGORIES = CATEGORIES;
