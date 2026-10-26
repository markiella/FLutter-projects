const LegSchedule = require('../models/LegSchedule');

/** Case/spacing-insensitive name with any "(...)" suffix removed: "Higatangan Port (Mabini)" → "higatangan port". */
function normalizeLegName(name) {
  return String(name || '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

async function loadLegSchedules() {
  return LegSchedule.find({ isActive: true }).lean();
}

/** The directional schedule for a sea leg, or null for a charter / on-request leg. */
function findLegSchedule(schedules, fromName, toName) {
  const from = normalizeLegName(fromName);
  const to = normalizeLegName(toName);
  return schedules.find((s) => normalizeLegName(s.fromName) === from && normalizeLegName(s.toName) === to) || null;
}

/**
 * Constraint C2 for one timetable: a trip must be scheduled for the day AND (when a time of day is
 * known) not after the last departure. Returns the closure reason, or null when the leg is open.
 * `weekday` is the English weekday name, `month` 1–12, `time` "HH:mm" or null (day-only check).
 */
function timetableClosure({ operatingDays, departureTimes, isSeasonalOnly, seasonalMonths }, { weekday, month, time }) {
  if (isSeasonalOnly && Array.isArray(seasonalMonths) && !seasonalMonths.includes(month)) {
    return 'not operating this season';
  }
  if (Array.isArray(operatingDays) && operatingDays.length > 0 && !operatingDays.includes(weekday)) {
    return `no trip on ${weekday}`;
  }
  if (time && Array.isArray(departureTimes) && departureTimes.length > 0) {
    const last = [...departureTimes].sort().pop();
    if (time > last) return `the last trip leaves at ${last}`;
  }
  return null;
}

module.exports = { normalizeLegName, loadLegSchedules, findLegSchedule, timetableClosure };
