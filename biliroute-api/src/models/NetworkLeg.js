const mongoose = require('mongoose');
const { isLine, lengthMeters } = require('../services/networkGeometry');

// One part of the road network, stored ONCE: a stretch of main road, a spur from a junction to a
// destination, a walking trail, a short connector, or a sea crossing. Routes are not stored as finished
// chains — when a route is asked for, the program's logic completes it by calling every part:
// starting point → main road (cut at the junction) → junction → spur → destination.
// Mirrors the GeoJSON kit's `route_segments`. CRITICAL: coordinates are [longitude, latitude].
const KINDS = ['main', 'spur', 'trail', 'connector', 'sea'];

const networkLegSchema = new mongoose.Schema({
  // Short stable id, e.g. M01 (main road), S03 (spur), T01 (trail), C01 (connector), B02 (boat).
  legId: { type: String, required: [true, 'legId is required'], unique: true, trim: true },
  kind: { type: String, required: true, enum: KINDS },

  // Names of the places the leg joins: a junction, starting point, port or destination. A main-road leg
  // uses descriptive town names ("Poblacion (Almeria)"); only its geometry matters to the logic.
  fromName: { type: String, required: true, trim: true },
  toName: { type: String, required: true, trim: true },

  // How it is travelled: display text ("Bus / Van / Multicab") and the kit's mode tokens.
  mode: { type: String, default: '', trim: true },
  modes: { type: [String], default: [] },

  geometry: {
    type: {
      type: String, enum: ['LineString'], required: true, default: 'LineString',
    },
    coordinates: {
      type: [[Number]],
      required: true,
      validate: {
        validator: (v) => isLine(v),
        message: 'geometry.coordinates must be an array of at least 2 [longitude, latitude] pairs',
      },
    },
    _id: false,
  },
  // Always recomputed from the geometry on save — never typed in by hand.
  distanceMeters: { type: Number, default: 0, min: 0 },

  // `amount: null` with `negotiable: true` is a pakyaw / charter leg ("Fare varies").
  fare: {
    amount: { type: Number, default: null, min: 0 },
    negotiable: { type: Boolean, default: false },
    note: { type: String, default: '' },
    _id: false,
  },
  travelTime: {
    minMin: { type: Number, default: 0, min: 0 },
    maxMin: { type: Number, default: 0, min: 0 },
    _id: false,
  },

  // C1 = spur whose mode depends on its length (walk if short, else pakyaw); C2 = boat schedule applies.
  constraint: { type: String, enum: ['C1', 'C2', null], default: null },
  needsReview: { type: Boolean, default: false },
  bidirectional: { type: Boolean, default: true },
  isActive: { type: Boolean, default: true },
  // Phase 4 (boat trips composed from parts): 'add' = a part that only counts while the admin switch
  // `composeSeaTrips` is ON; 'retire' = a kit part it replaces, which only counts while the switch is OFF.
  // With the switch off the network is exactly what it was before Phase 4.
  phase4: { type: String, enum: ['add', 'retire', null], default: null },

  note: { type: String, default: '' },
  source: { type: String, default: '' },
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

networkLegSchema.pre('validate', function recompute(next) {
  if (this.geometry && isLine(this.geometry.coordinates)) {
    this.distanceMeters = Math.round(lengthMeters(this.geometry.coordinates));
  }
  if (this.travelTime && this.travelTime.maxMin < this.travelTime.minMin) {
    this.invalidate('travelTime.maxMin', 'maxMin cannot be less than minMin');
  }
  next();
});

networkLegSchema.index({ kind: 1 });
networkLegSchema.index({ fromName: 1, toName: 1 });
networkLegSchema.index({ isActive: 1 });

networkLegSchema.statics.KINDS = KINDS;

module.exports = mongoose.model('NetworkLeg', networkLegSchema);
