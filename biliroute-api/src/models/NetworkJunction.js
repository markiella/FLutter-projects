const mongoose = require('mongoose');
const { isLngLat } = require('../services/networkGeometry');

// A place on the main road where a spur or trail leaves it (a junction), or where one mode hands over to
// another (a boat landing, a trailhead). Starting points and destinations are NOT here — they stay in
// `StartingPoint` / `Destination`. Mirrors the GeoJSON kit's `junctions` and `transfer_points`.
// CRITICAL: coordinates are [longitude, latitude].
const KINDS = ['junction', 'boat landing', 'trailhead'];

const networkJunctionSchema = new mongoose.Schema({
  // The kit's id (J01…, BL_OLOG, TH_CAMP_BEBEN); admin-created ones get J<next number> unless given.
  junctionId: { type: String, required: [true, 'junctionId is required'], unique: true, trim: true },
  name: { type: String, required: [true, 'name is required'], trim: true },
  kind: { type: String, required: true, enum: KINDS, default: 'junction' },
  municipality: { type: String, default: '', trim: true },
  barangay: { type: String, default: '', trim: true },
  // The destinations whose spur starts here.
  serves: { type: [String], default: [] },

  location: {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v) => isLngLat(v),
        message: 'location.coordinates must be [longitude, latitude]',
      },
    },
    _id: false,
  },

  isActive: { type: Boolean, default: true },
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

networkJunctionSchema.index({ name: 1 });
networkJunctionSchema.index({ kind: 1 });

networkJunctionSchema.statics.KINDS = KINDS;

module.exports = mongoose.model('NetworkJunction', networkJunctionSchema);
