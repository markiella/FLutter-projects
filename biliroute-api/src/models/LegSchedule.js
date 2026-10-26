const mongoose = require('mongoose');

// A boat trip schedule shared by every route that contains the same sea leg (e.g. Naval Port →
// Higatangan Port). `TransportSchedule` belongs to ONE route + provider, which would mean hundreds
// of duplicate records for legs that dozens of generated routes share, so constraint C2 (boat
// schedules) consults this collection by leg endpoints instead. A leg with no record here (and no
// per-route schedule) is a charter / on-request leg and is always open.
//
// `fromName`/`toName` are compared after normalising (case, "(...)" suffixes) — see
// legSchedule.service.js — so "Higatangan Port (Mabini)" matches "Higatangan Port".
const legScheduleSchema = new mongoose.Schema({
  fromName: { type: String, required: true, trim: true },
  toName: { type: String, required: true, trim: true },
  departureTimes: { type: [String], default: [] }, // 24h "HH:mm"
  operatingDays: {
    type: [String],
    default: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  },
  notes: { type: String, default: '' },
  source: { type: String, default: '' },
  // True until the Provincial Tourism Office confirms the times.
  isProvisional: { type: Boolean, default: true },
  isActive: { type: Boolean, default: true },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

legScheduleSchema.index({ fromName: 1, toName: 1 });

module.exports = mongoose.model('LegSchedule', legScheduleSchema);
