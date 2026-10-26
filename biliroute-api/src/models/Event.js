const mongoose = require('mongoose');

// Admin-curated local events (festivals, fiestas, cultural events) — the Home screen's
// "Upcoming Events" section had no backend model before this; it showed an honest empty state.
// There is no public API for Biliran's local events, so this is Tourism-Office-entered data,
// same pattern as Advisory.

const eventSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Event title is required'],
    trim: true,
  },
  description: { type: String, default: '', trim: true },
  category: {
    type: String,
    required: true,
    enum: ['Festival', 'Cultural', 'Sports', 'Religious', 'Tourism', 'Other'],
    default: 'Other',
  },

  startDate: { type: Date, required: [true, 'Start date is required'] },
  // Optional — single-day events can omit it; "upcoming" filtering uses endDate when present,
  // startDate otherwise (see getUpcomingEvents).
  endDate: { type: Date, default: null },

  location: { type: String, default: '', trim: true },
  // Admin pastes a URL (same convention as Destination.gallery) — no file-upload pipeline exists.
  imageUrl: { type: String, default: null },

  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

eventSchema.pre('validate', function enforceDateOrder(next) {
  if (this.endDate && this.startDate && this.endDate < this.startDate) {
    return next(new Error('endDate cannot be before startDate'));
  }
  next();
});

eventSchema.index({ isActive: 1, startDate: 1 });
eventSchema.index({ category: 1 });

module.exports = mongoose.model('Event', eventSchema);
