const mongoose = require('mongoose');

// "Getting to Biliran": one way of reaching the island from outside (Tacloban, Ormoc, Cebu, Manila…), shown in
// the tourist app when the phone is not in Biliran yet. The admin keeps these current; the app only reads them.

const MODES = ['Plane', 'Bus', 'Van', 'Ferry', 'RoRo', 'Jeepney', 'Tricycle', 'Taxi', 'Walk', 'Other'];

const gatewayStepSchema = new mongoose.Schema({
  mode: { type: String, enum: MODES, default: 'Other' },
  fromName: { type: String, required: [true, 'Each step needs a starting place'], trim: true, maxlength: 120 },
  toName: { type: String, required: [true, 'Each step needs a destination'], trim: true, maxlength: 120 },
  durationText: { type: String, default: '', trim: true, maxlength: 60 },
  fareText: { type: String, default: '', trim: true, maxlength: 60 },
  note: { type: String, default: '', trim: true, maxlength: 500 },
}, { _id: false });

const travelGatewaySchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 120 },
  summary: { type: String, default: '', trim: true, maxlength: 500 },
  steps: {
    type: [gatewayStepSchema],
    validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'Add at least one step' },
  },
  // A Biliran starting point where this journey ends, so the app can continue planning from there.
  arrivalStartingPoint: { type: String, default: '', trim: true, maxlength: 120 },
  totalTimeText: { type: String, default: '', trim: true, maxlength: 60 },
  fareRangeText: { type: String, default: '', trim: true, maxlength: 60 },
  tips: { type: [String], default: [] },
  sortOrder: { type: Number, default: 100 },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

travelGatewaySchema.index({ isActive: 1, sortOrder: 1 });

module.exports = mongoose.model('TravelGateway', travelGatewaySchema);
module.exports.MODES = MODES;
