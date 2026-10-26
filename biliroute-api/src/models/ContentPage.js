const mongoose = require('mongoose');

// Admin-managed long-form pages shown in the tourist app (Privacy Policy, Terms of Service,
// About, Credits & attributions) plus the tourism office's support contact details. One document
// per fixed slug — the admin edits them, the app only reads them.
//
// `meta` carries structured extras per slug:
//   contact → { email, phone, address, officeHours, websiteUrl, facebookUrl }
//   about   → { shareText, appStoreUrl, playStoreUrl }   (share/rate buttons appear only when set)

const SLUGS = ['privacy', 'terms', 'about', 'credits', 'contact'];

const contentPageSchema = new mongoose.Schema({
  slug: { type: String, enum: SLUGS, required: true, unique: true },
  title: { type: String, required: [true, 'Title is required'], trim: true, maxlength: 120 },
  body: { type: String, default: '', maxlength: 50000 },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  isPublished: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

module.exports = mongoose.model('ContentPage', contentPageSchema);
module.exports.SLUGS = SLUGS;
