/**
 * Seeds PROVISIONAL boat schedules for the sea legs that publicly known timetables exist for.
 * Sources are travel guides and the Biliran provincial tourism page, NOT official timetables, so
 * every record is flagged `isProvisional` until the Provincial Tourism Office confirms the times.
 * Fares from those sources are deliberately ignored (the paper's fares stay).
 *
 * Charter / on-request legs (Ol-og → Sambawan, Kawayan ↔ Maripipi) get NO record — a leg with no
 * schedule is always open (constraint C2). Idempotent: re-running updates the same records.
 *
 * Usage: node src/scripts/seedLegSchedules.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const LegSchedule = require('../models/LegSchedule');

const MON_SAT = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EVERY_DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const SCHEDULES = [
  {
    fromName: 'Naval Port', toName: 'Maripipi Port',
    departureTimes: ['10:00', '10:30'], operatingDays: MON_SAT,
    notes: 'Sources disagree on 10:00 vs 10:30. No public boat on Sundays (charter from Kawayan instead).',
    source: 'Lakwatsero Biliran guides; Transitpinas',
  },
  {
    fromName: 'Maripipi Port', toName: 'Naval Port',
    departureTimes: ['04:30'], operatingDays: MON_SAT,
    notes: 'Early-morning return of the boat that left Naval the day before. No public boat on Sundays.',
    source: 'Transitpinas',
  },
  {
    fromName: 'Naval Port', toName: 'Higatangan Port',
    departureTimes: ['11:00', '12:00'], operatingDays: EVERY_DAY,
    notes: 'Boats stay on the island overnight; return to the island around 11:00 AM to 12:00 noon.',
    source: 'Biliran provincial tourism (biliran.gov.ph, Higatangan Island)',
  },
  {
    fromName: 'Higatangan Port', toName: 'Naval Port',
    departureTimes: ['07:00', '08:00'], operatingDays: EVERY_DAY,
    notes: 'Leaves the island 7:00 to 8:00 AM, about 45 minutes to Naval Port.',
    source: 'Biliran provincial tourism (biliran.gov.ph, Higatangan Island)',
  },
];

async function seedLegSchedules() {
  for (const s of SCHEDULES) {
    await LegSchedule.updateOne(
      { fromName: s.fromName, toName: s.toName },
      { $set: { ...s, isProvisional: true, isActive: true } },
      { upsert: true }
    );
  }
  return SCHEDULES.length;
}

module.exports = { seedLegSchedules, SCHEDULES };

if (require.main === module) {
  mongoose.connect(process.env.MONGO_URI)
    .then(seedLegSchedules)
    .then((n) => { console.log(`Seeded ${n} provisional leg schedules.`); return mongoose.disconnect(); })
    .catch((err) => { console.error(err); process.exit(1); });
}
