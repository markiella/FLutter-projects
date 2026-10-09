const mongoose = require('mongoose');

// ─── Embedded RouteStep schema ────────────────────────────────────────────────
// Steps are ALWAYS embedded inside Route — never in a separate collection.
// They are always fetched alongside their parent Route document.

const routeStepSchema = new mongoose.Schema({
  sequence: { type: Number, required: true, min: 1 },
  fromName: { type: String, required: true },
  toName: { type: String, required: true },
  transportMode: {
    type: String,
    required: true,
    enum: ['Jeepney', 'Multicab', 'Van', 'Habal-habal', 'Tricycle', 'Boat', 'Boat Charter', 'Ferry', 'Bus'],
  },
  // Reference to transport_providers — nullable (many routes have anonymous providers)
  providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportProvider', default: null },
  providerName: { type: String, default: null },

  farePHP: { type: Number, required: true, min: 0 },
  fareType: {
    type: String,
    enum: ['per_person', 'per_charter'],
    default: 'per_person',
  },
  // True for negotiated fares (e.g. habal-habal pakyaw) — `farePHP` still holds a typical/reference
  // amount (the schema has no nullable-fare path yet), but the tourist-facing display shows
  // "Fare varies" instead of the number whenever this is set. Defaults false so no existing route
  // changes behavior until an admin explicitly marks a step negotiable.
  fareIsNegotiable: { type: Boolean, default: false },
  durationMinutes: { type: Number, required: true, min: 1 },
  fareSource: { type: String, default: 'Biliran Tourism Office' },

  departureInfo: { type: String, default: null },
  arrivalInfo: { type: String, default: null },
  transferNote: { type: String, default: null },

  // Reference to transport_schedules — nullable
  scheduleId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportSchedule', default: null },
}, { _id: false });

// ─── Accessibility sub-schema ─────────────────────────────────────────────────

const accessibilitySchema = new mongoose.Schema({
  isAccessible: { type: Boolean, default: true },
  notes: { type: String, default: '' },
}, { _id: false });

// ─── Main Route Schema ────────────────────────────────────────────────────────

const routeSchema = new mongoose.Schema({
  routeId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  },
  label: {
    type: String,
    required: true,
    enum: ['Budget-Friendly', 'Fastest', 'Recommended', 'Alternative', 'Comfort'],
  },
  badge: { type: String, default: '' }, // e.g. "⭐ Recommended"

  originName: { type: String, required: true },

  // Reference to destinations collection
  destinationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Destination',
    required: true,
  },
  // Denormalized for display without population
  destinationName: { type: String, required: true },

  totalFarePHP: { type: Number, required: true, min: 0 },
  totalDurationMinutes: { type: Number, required: true, min: 1 },
  numberOfTransfers: { type: Number, required: true, min: 0 },

  routeType: {
    type: String,
    enum: ['Land', 'Sea', 'Land + Sea'],
    required: true,
  },
  transportModes: { type: [String], default: [] },
  hasSeaTravel: { type: Boolean, default: false },

  // EMBEDDED route steps — never stored in separate collection
  steps: {
    type: [routeStepSchema],
    required: true,
    validate: {
      validator: (v) => v.length > 0,
      message: 'A route must have at least one step',
    },
  },

  accessibility: { type: accessibilitySchema, default: () => ({}) },

  safetyStatus: {
    type: String,
    enum: ['safe', 'caution', 'warning', 'unsafe'],
    default: 'safe',
  },
  // Active advisory references that affect this route
  activeAdvisoryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Advisory' }],

  isActive: { type: Boolean, default: true },
  isAvailable: { type: Boolean, default: true },
  availabilityNote: { type: String, default: null },

  tags: { type: [String], default: [] },
  note: { type: String, default: null },

  // recommendationScore is computed at query time — not persisted
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

// ─── Indexes ──────────────────────────────────────────────────────────────────
routeSchema.index({ destinationId: 1 });
routeSchema.index({ originName: 1 });
routeSchema.index({ isActive: 1 });
routeSchema.index({ totalFarePHP: 1 });
routeSchema.index({ totalDurationMinutes: 1 });
routeSchema.index({ routeId: 1 }, { unique: true });

module.exports = mongoose.model('Route', routeSchema);
