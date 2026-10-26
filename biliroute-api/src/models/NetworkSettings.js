const mongoose = require('mongoose');

// One document. `version` goes up on every change to the network (a leg or junction created, edited or
// deleted), so the app can ask "has the network changed since the copy I saved?" and download it only then.
const networkSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  version: { type: Number, default: 1, min: 1 },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

/** Bumps the network version; returns the new one. */
networkSettingsSchema.statics.bump = async function bump() {
  // Make sure the document exists at version 1 first, so the first change makes version 2 — the same
  // number `current()` reports "after" it.
  await this.updateOne({ key: 'default' }, { $setOnInsert: { key: 'default', version: 1 } }, { upsert: true });
  const doc = await this.findOneAndUpdate({ key: 'default' }, { $inc: { version: 1 } }, { new: true });
  return doc.version;
};

/** The current version (1 when nothing has been written yet). */
networkSettingsSchema.statics.current = async function current() {
  const doc = await this.findOne({ key: 'default' }).lean();
  return doc ? doc.version : 1;
};

module.exports = mongoose.model('NetworkSettings', networkSettingsSchema);
