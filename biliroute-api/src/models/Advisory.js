const mongoose = require('mongoose');

const advisorySchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Advisory title is required'],
    trim: true,
  },
  message: {
    type: String,
    required: [true, 'Advisory message is required'],
  },
  category: {
    type: String,
    required: true,
    enum: ['Weather', 'Sea Condition', 'Road Condition', 'Transport Disruption', 'Safety', 'General Tourism'],
  },
  severity: {
    type: String,
    required: true,
    enum: ['Info', 'Caution', 'Warning', 'Critical'],
    default: 'Info',
  },

  affectedDestinationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
  affectedRouteIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Route' }],
  // Legs of the road network (NetworkLeg.legId, e.g. "B02") the advisory affects. A leg is shared by every
  // route that uses it, so one advisory here reaches all of them; affectedRouteIds is for stored routes.
  affectedLegIds: [{ type: String, trim: true }],
  affectedAreas: { type: [String], default: [] },

  effectiveFrom: { type: Date, required: true, default: Date.now },
  // REQUIRED — expired advisories must NOT appear as active constraints
  expiresAt: { type: Date, required: true },

  // isActive is managed by node-cron or middleware checking expiresAt
  isActive: { type: Boolean, default: true },

  issuedBy: { type: String, default: 'Biliran Tourism Office' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  publishedAt: { type: Date, default: Date.now },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

advisorySchema.index({ isActive: 1 });
advisorySchema.index({ severity: 1 });
advisorySchema.index({ isActive: 1, severity: 1 });
advisorySchema.index({ affectedDestinationIds: 1 });
advisorySchema.index({ affectedRouteIds: 1 });
advisorySchema.index({ expiresAt: 1 }); // for cron expiry checks

module.exports = mongoose.model('Advisory', advisorySchema);
