const mongoose = require('mongoose');
const { ISLANDS } = require('../constants/islands');

// Same shape/validator as Destination.js's geoJsonPointSchema (each model in this project defines its own
// copy of this sub-schema rather than sharing one — see FieldSurvey.js's `gps` field for precedent).
const geoJsonPointSchema = new mongoose.Schema({
  type: { type: String, enum: ['Point'], required: true, default: 'Point' },
  // CRITICAL: MongoDB GeoJSON uses [longitude, latitude] — NOT [lat, lng]
  coordinates: {
    type: [Number],
    required: true,
    validate: {
      validator: (v) => v.length === 2 && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90,
      message: 'coordinates must be [longitude, latitude] with valid ranges',
    },
  },
}, { _id: false });

// A real, admin-managed terminal/port/waiting-shed — the Commute GPS-snap target. A municipality can
// have several of these (e.g. Naval's Main Terminal and Naval's Port are separate points), so only
// `name` is globally unique, not `municipality`.
// `geoJson` is intentionally NULLABLE: a point with no confirmed coordinate yet (e.g. Maripipi,
// pending real field data) simply can't be matched by findNearestStartingPoint() until an admin fills it
// in — this is a data-completeness gap handled at the query layer, not a save-time blocker.
const startingPointSchema = new mongoose.Schema({
  // MUST match the free-text Route.originName values it is meant to resolve to (e.g. "Naval") — this is
  // not just a display label, the existing recommendation.service.js matches Route.originName by this
  // exact string.
  name: {
    type: String,
    required: [true, 'Starting point name is required'],
    trim: true,
    unique: true,
  },
  municipality: {
    type: String,
    required: [true, 'Municipality is required'],
    trim: true,
  },
  // What kind of point this is — determines what a tourist should expect to find there:
  //   Main Terminal — hosts Bus, Van, or Multicab
  //   Sub Terminal  — hosts Tricycle or Habal-habal
  //   Waiting Shed  — an informal roadside spot (e.g. along the Biliran Circumferential Road or the
  //                   Naval–Caibiran cross-country route) rather than one exact terminal building —
  //                   use `description` for the specific road/segment, since there's no dedicated field
  //   Port          — for sea travel
  // Optional: legacy points created before this field existed simply have none.
  type: {
    type: String,
    enum: ['Main Terminal', 'Sub Terminal', 'Waiting Shed', 'Port'],
    required: false,
  },
  geoJson: {
    type: geoJsonPointSchema,
    default: null,
  },
  // The island the point stands on (src/constants/islands.js). Empty until set: readers fall back to
  // islandFor(coordinates, municipality).
  island: { type: String, enum: ISLANDS, default: undefined },
  description: { type: String, default: '' },
  status: {
    type: String,
    enum: ['active', 'inactive'],
    default: 'active',
  },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

// Sparse: Maripipi (and any other point with geoJson: null) is simply absent from this index, not an error.
startingPointSchema.index({ geoJson: '2dsphere' }, { sparse: true });
startingPointSchema.index({ status: 1 });
startingPointSchema.index({ municipality: 1 });
startingPointSchema.index({ type: 1 });
startingPointSchema.index({ name: 1 }, { unique: true });

module.exports = mongoose.model('StartingPoint', startingPointSchema);
