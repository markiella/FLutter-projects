const mongoose = require('mongoose');
const { FARE_MODES, FARE_KINDS } = require('../constants/fares');

/**
 * One end of a fare: a starting point, a town or a destination, picked from a list in the admin (never free text).
 * `refId` points at the StartingPoint or Destination; a town has only its `name` (one of the 8 municipalities).
 */
const farePlaceSchema = new mongoose.Schema({
  kind: { type: String, enum: ['startingPoint', 'town', 'destination'], required: true },
  refId: { type: mongoose.Schema.Types.ObjectId, default: null },
  name: { type: String, required: true, trim: true },
}, { _id: false });

/**
 * The fare for riding `mode` from `from` to `to` — the single source of fares for the app's fare lines and totals.
 * Managed on the admin "Fares" page (and its CSV upload); every change is written to the audit log.
 * A null fare means "not set": per head null + per trip null = "Fare not yet available".
 */
const fareRuleSchema = new mongoose.Schema({
  from: { type: farePlaceSchema, required: true },
  to: { type: farePlaceSchema, required: true },
  mode: { type: String, enum: FARE_MODES, required: true },
  farePerHead: { type: Number, default: null, min: 0 },
  // Price of hiring the whole vehicle or boat (charter / pakyaw), when there is one.
  farePerTrip: { type: Number, default: null, min: 0 },
  // Seats per vehicle; a per-trip fare for more passengers needs ceil(passengers / maxPassengers) vehicles.
  maxPassengers: { type: Number, default: null, min: 1 },
  negotiable: { type: Boolean, default: false },
  // The same fare from `to` back to `from`.
  appliesReverse: { type: Boolean, default: false },
  kind: { type: String, enum: FARE_KINDS, default: 'official' },
  source: { type: String, default: '', trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

fareRuleSchema.index({ 'from.name': 1, 'to.name': 1, mode: 1 });
fareRuleSchema.index({ mode: 1 });

module.exports = mongoose.model('FareRule', fareRuleSchema);
