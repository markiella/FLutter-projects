const mongoose = require('mongoose');

// Admin-managed Help & FAQ entries for the tourist app's Profile → Help section.
const faqItemSchema = new mongoose.Schema({
  question: { type: String, required: [true, 'Question is required'], trim: true, maxlength: 200 },
  answer: { type: String, required: [true, 'Answer is required'], trim: true, maxlength: 2000 },
  category: { type: String, default: 'General', trim: true, maxlength: 60 },
  sortOrder: { type: Number, default: 100 },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

faqItemSchema.index({ isActive: 1, sortOrder: 1 });

module.exports = mongoose.model('FaqItem', faqItemSchema);
