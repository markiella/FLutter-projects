/**
 * The fare calculator: prices one ride and adds up a trip. Pure functions, mirrored in the app
 * (lib/core/services/fare_calculator.dart); both are tested against test/fixtures/fare_cases.json.
 *
 * A ride is priced from its FareRule when there is one, else from the road-network estimate (shown "≈ … (est.)"),
 * else it has no fare yet ("Fare not yet available"). A ₱0 fare is never a price. Walking never has a fare.
 */
const { NEGOTIABLE_MODES } = require('../constants/fares');

const round2 = (n) => Math.round(n * 100) / 100;
const isWalk = (mode) => /^walk/i.test(String(mode || ''));
const positive = (v) => typeof v === 'number' && v > 0;
const modeNegotiable = (mode) => String(mode || '').split('/').some((m) => NEGOTIABLE_MODES.includes(m.trim()));

/**
 * Prices one ride.
 * @param {{ mode: string, rule: object|null, estimate: number|null }} ride
 * @param {number} passengers 1 or more
 * @param {'per_head'|'per_trip'} basis
 * @returns {{ kind, unit, count, unitAmount, amount, negotiable, note, eachAmount? }}
 */
function priceRide(ride, passengers = 1, basis = 'per_head') {
  const pax = Math.max(1, Math.floor(passengers || 1));
  const none = (negotiable) => ({ kind: 'none', unit: null, count: null, unitAmount: null, amount: null, negotiable, note: null });
  if (isWalk(ride.mode)) return { kind: 'walk', unit: null, count: null, unitAmount: null, amount: 0, negotiable: false, note: null };

  const rule = ride.rule;
  if (rule && (positive(rule.farePerHead) || positive(rule.farePerTrip))) {
    const vehicles = positive(rule.maxPassengers) ? Math.ceil(pax / rule.maxPassengers) : 1;
    const kind = rule.kind === 'estimate' ? 'estimate' : 'official';
    const negotiable = Boolean(rule.negotiable);
    const perTrip = () => ({ kind, unit: 'trip', count: vehicles, unitAmount: rule.farePerTrip, amount: round2(rule.farePerTrip * vehicles), negotiable });
    const perHead = (note) => ({ kind, unit: 'head', count: pax, unitAmount: rule.farePerHead, amount: round2(rule.farePerHead * pax), negotiable, note });
    if (basis === 'per_trip') {
      if (positive(rule.farePerTrip)) return { ...perTrip(), note: null };
      return perHead('no charter price');
    }
    if (positive(rule.farePerHead)) return perHead(null);
    // Charter-only ride in per-head mode: the whole charter counts once; the share each is shown.
    const line = perTrip();
    return { ...line, note: 'charter only', eachAmount: round2(line.amount / pax) };
  }
  if (positive(ride.estimate)) {
    return {
      kind: 'estimate', unit: 'head', count: pax, unitAmount: round2(ride.estimate), amount: round2(ride.estimate * pax),
      negotiable: modeNegotiable(ride.mode), note: null,
    };
  }
  return none(modeNegotiable(ride.mode));
}

/**
 * Adds up priced lines: the known part, whether every ride has a fare, whether any is an estimate or negotiable, and
 * the open parts ("Habal-habal (negotiable)", "Multicab (fare not yet available)").
 */
function totalOf(lines) {
  const known = round2(lines.reduce((sum, l) => sum + (typeof l.amount === 'number' ? l.amount : 0), 0));
  const open = lines.filter((l) => l.amount == null)
    .map((l) => `${l.mode} (${l.negotiable ? 'negotiable' : 'fare not yet available'})`);
  return {
    known,
    complete: open.length === 0,
    estimated: lines.some((l) => l.kind === 'estimate'),
    negotiable: lines.some((l) => l.negotiable),
    open,
  };
}

module.exports = { priceRide, totalOf, isWalk, modeNegotiable, round2 };
