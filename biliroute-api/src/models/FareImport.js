const mongoose = require('mongoose');

/**
 * One confirmed CSV upload on the admin Fares page: which rules it created and which it changed (with their values
 * before), so it can be undone. Undoing deletes the created rules and puts the changed ones back.
 */
const fareImportSchema = new mongoose.Schema({
  fileName: { type: String, default: '' },
  created: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FareRule' }],
  updated: [{
    _id: false,
    id: { type: mongoose.Schema.Types.ObjectId, ref: 'FareRule' },
    before: { type: mongoose.Schema.Types.Mixed },
  }],
  skipped: { type: Number, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  undoneAt: { type: Date, default: null },
  undoneBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

module.exports = mongoose.model('FareImport', fareImportSchema);
