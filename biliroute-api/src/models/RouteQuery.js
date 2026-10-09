const mongoose = require('mongoose');

// F15 — anonymous usage logging for the thesis results. Deliberately narrow: no GPS position is
// ever stored here (only the already-resolved `originName` string, the same value the
// recommendation query itself used) — this is a usage-pattern log, not a location log.

const routeQuerySchema = new mongoose.Schema({
  destinationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', default: null },
  destinationName: { type: String, default: '' },
  originName: { type: String, default: '' },
  travelDate: { type: Date, default: null },
  transportType: { type: String, enum: ['commute', 'personal'], required: true },
  // Null for a guest search — never defaulted to a placeholder user.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: false },
});

routeQuerySchema.index({ createdAt: -1 });
routeQuerySchema.index({ destinationId: 1 });

module.exports = mongoose.model('RouteQuery', routeQuerySchema);
