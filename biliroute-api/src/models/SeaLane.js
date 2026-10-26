const mongoose = require('mongoose');

// The ONE place a boat crossing's traced lane is stored — the source of truth. Hundreds of routes
// share the same crossing (Maripipi Port → Kawayan Port is on 182), so editing a copy per route was
// slow and the copies drifted apart. Saving a lane (see seaLane.service.js `saveLane`) writes it onto
// every route's matching boat step, so reads keep returning finished routes with their line built in.
//
// One document per DIRECTION (the two directions of a crossing were traced separately); a direction
// with no document of its own uses the opposite one, reversed.
// CRITICAL: coordinates are [longitude, latitude] — the same convention as every geoJson field here.
const seaLaneSchema = new mongoose.Schema({
  fromName: { type: String, required: true, trim: true },
  toName: { type: String, required: true, trim: true },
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
  lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

seaLaneSchema.index({ fromName: 1, toName: 1 }, { unique: true });

module.exports = mongoose.model('SeaLane', seaLaneSchema);
