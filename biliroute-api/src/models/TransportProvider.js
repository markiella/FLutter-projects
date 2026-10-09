const mongoose = require('mongoose');

const transportProviderSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Provider name is required'],
    trim: true,
  },
  type: {
    type: String,
    required: true,
    enum: ['Habal-habal', 'Multicab', 'Van', 'Boat', 'Ferry', 'Tour Guide', 'Jeepney', 'Tricycle', 'Bus'],
  },
  contactNumber: { type: String, default: null },
  // The number is only ever surfaced to tourists (tap-to-call on a route's provider card) when
  // this is explicitly true — contact numbers are personal information under the Data Privacy
  // Act, so showing one requires the provider's recorded consent, not just having a number on file.
  contactConsent: { type: Boolean, default: false },
  serviceArea: { type: [String], default: [] },
  supportedRouteIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Route' }],

  verificationStatus: {
    type: String,
    enum: ['unverified', 'pending', 'verified'],
    default: 'unverified',
  },
  isActive: { type: Boolean, default: true },

  rating: { type: Number, default: null, min: 0, max: 5 },
  ratingCount: { type: Number, default: 0 },

  notes: { type: String, default: '' },

  // Admin who added this provider
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

transportProviderSchema.index({ type: 1 });
transportProviderSchema.index({ verificationStatus: 1 });
transportProviderSchema.index({ isActive: 1 });
transportProviderSchema.index({ serviceArea: 1 });

module.exports = mongoose.model('TransportProvider', transportProviderSchema);
