const mongoose = require('mongoose');

// ─── F18: Reviews and ratings ──────────────────────────────────────────────────
// One review per tourist per destination (enforced by the unique index below), editable by its
// own author. `status` carries the moderation state: 'visible' is the normal public state,
// 'hidden' is an admin takedown, 'reported' is a tourist flag pending admin review — a reported
// review is pulled from the public list (same as hidden) until an admin reinstates or hides it.

const ownerReplySchema = new mongoose.Schema({
  text: { type: String, required: true, maxlength: 500 },
  repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  repliedAt: { type: Date, default: Date.now },
}, { _id: false });

const reviewSchema = new mongoose.Schema({
  destinationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, default: '', maxlength: 500 },
  status: { type: String, enum: ['visible', 'hidden', 'reported'], default: 'visible' },
  ownerReply: { type: ownerReplySchema, default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

reviewSchema.index({ destinationId: 1, userId: 1 }, { unique: true });
reviewSchema.index({ destinationId: 1, status: 1 });

module.exports = mongoose.model('Review', reviewSchema);
