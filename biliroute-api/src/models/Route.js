const mongoose = require('mongoose');

// A hand-traced real path for a step — for roads/trails Mapbox's own driving-directions engine
// doesn't route well (informal roads, hiking access, habal-habal-only tracks not well-covered in
// OpenStreetMap data for this area). Optional: when absent, the client falls back to a live
// Mapbox Directions call for that leg, same as before this field existed.
// CRITICAL: GeoJSON coordinate order is [longitude, latitude] — same convention as every other
// geoJson field in this project (see geoJsonPointSchema below).
const geoJsonLineStringSchema = new mongoose.Schema({
  type: { type: String, enum: ['LineString'], required: true, default: 'LineString' },
  coordinates: {
    type: [[Number]],
    required: true,
    validate: {
      validator: (v) => v.length >= 2 && v.every((pt) =>
        Array.isArray(pt) && pt.length === 2 &&
        pt[0] >= -180 && pt[0] <= 180 && pt[1] >= -90 && pt[1] <= 90),
      message: 'coordinates must be an array of at least 2 [longitude, latitude] pairs',
    },
  },
}, { _id: false });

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
  // "Fare varies" instead of the number whenever this is set. Defaults true: fuel prices move
  // often enough that a printed fixed fare goes stale fast — admins opt a step OUT of "negotiable"
  // only when a fare is genuinely fixed (e.g. a government-regulated boat fare).
  fareIsNegotiable: { type: Boolean, default: true },
  durationMinutes: { type: Number, required: true, min: 1 },
  fareSource: { type: String, default: 'Biliran Tourism Office' },

  departureInfo: { type: String, default: null },
  arrivalInfo: { type: String, default: null },
  transferNote: { type: String, default: null },

  // Reference to transport_schedules — nullable
  scheduleId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportSchedule', default: null },

  // Optional hand-traced real path for this leg — see geoJsonLineStringSchema's doc comment.
  // Null means "no override" — the client computes a live Mapbox Directions route as usual.
  customPolyline: { type: geoJsonLineStringSchema, default: null },

  // Drafted path not yet confirmed on the ground — the app shows "Path not yet verified" on the leg.
  needsReview: { type: Boolean, default: false },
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
  // Set when a route was switched off because the network now composes the same trip (Phase 4); the
  // retire script's --undo switches back on exactly the routes carrying this tag. Never deleted.
  retiredBy: { type: String, default: null },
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
