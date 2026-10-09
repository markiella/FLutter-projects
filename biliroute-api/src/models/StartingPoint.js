const mongoose = require('mongoose');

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

// One real, admin-managed terminal/port per municipality — the Commute GPS-snap target.
// `geoJson` is intentionally NULLABLE: a municipality with no confirmed coordinate yet (e.g. Maripipi,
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
    unique: true,
  },
  geoJson: {
    type: geoJsonPointSchema,
    default: null,
  },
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
startingPointSchema.index({ municipality: 1 }, { unique: true });
startingPointSchema.index({ name: 1 }, { unique: true });

module.exports = mongoose.model('StartingPoint', startingPointSchema);
