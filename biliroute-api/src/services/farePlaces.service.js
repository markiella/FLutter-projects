const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { BILIRAN_MUNICIPALITIES } = require('../constants/municipalities');
const { TOWN_MAIN_TERMINAL } = require('../constants/fares');

/**
 * Matching the two ends of a ride (a stored route step or a composed step) to the places a FareRule names.
 * A place is a starting point, a town or a destination; names are compared normalized (case, spaces), and a town
 * equals its main terminal (Naval = Bus/Van Terminal). Destinations are the same place only when they are linked
 * (relatedListingIds: one place listed as Go, Eat and Stay), never because their names match: two unrelated places
 * may share a name.
 */
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const TOWNS = new Map(BILIRAN_MUNICIPALITIES.map((t) => [norm(t), t]));

/** Loads every starting point and destination once; `resolve(name)` then works without further queries. */
async function loadPlaces() {
  const [points, destinations] = await Promise.all([
    StartingPoint.find({}).select('name municipality').lean(),
    Destination.find({}).select('name relatedListingIds').lean(),
  ]);
  const pointsByName = new Map(points.map((p) => [norm(p.name), p]));
  const destinationsByName = new Map();
  for (const d of destinations) {
    const n = norm(d.name);
    if (!destinationsByName.has(n)) destinationsByName.set(n, []);
    destinationsByName.get(n).push(d);
  }
  const destinationsById = new Map(destinations.map((d) => [String(d._id), d]));
  return { pointsByName, destinationsByName, destinationsById };
}

/** A destination's place key: shared by the listings linked to it (the smallest id of the group), else its own. */
function destinationKey(d) {
  const ids = [String(d._id), ...(d.relatedListingIds || []).map(String)].sort();
  return `dest:${ids[0]}`;
}

const destinationPlace = (d) => ({ kind: 'destination', refId: String(d._id), name: d.name, key: destinationKey(d) });

/**
 * The place a stop name stands for: `{ kind, refId, name, key }`. `key` is what two places must share to be the same
 * place; a town and its main terminal share one. A network name like "Bus/Van Terminal (Naval)" falls back to the
 * starting point without the bracket when there is no exact match.
 *
 * A destination name several unrelated destinations share is ambiguous: `hint.destinationId` (the route the stop
 * belongs to) says which one; without it the name matches no destination, so no fare is borrowed from another place.
 */
function resolve(places, name, hint = {}) {
  const n = norm(name);
  if (!n) return null;
  // A town name is the town (and its main terminal), even where an old "town anchor" starting point has that name.
  if (TOWNS.has(n)) {
    const terminal = TOWN_MAIN_TERMINAL[n] && places.pointsByName.get(norm(TOWN_MAIN_TERMINAL[n]));
    return { kind: 'town', refId: null, name: TOWNS.get(n), town: TOWNS.get(n), key: `town:${n}`, terminalId: terminal ? String(terminal._id) : null };
  }
  const point = places.pointsByName.get(n) ||
    places.pointsByName.get(n.replace(/\s*\([^)]*\)\s*$/, ''));
  if (point) {
    const town = Object.keys(TOWN_MAIN_TERMINAL).find((t) => norm(TOWN_MAIN_TERMINAL[t]) === norm(point.name));
    return { kind: 'startingPoint', refId: String(point._id), name: point.name, town: point.municipality || null, key: town ? `town:${town}` : `sp:${point._id}` };
  }
  const named = places.destinationsByName.get(n) || [];
  if (named.length) {
    if (new Set(named.map(destinationKey)).size === 1) return destinationPlace(named[0]); // one place (maybe linked listings)
    const hinted = hint.destinationId && named.find((d) => String(d._id) === String(hint.destinationId));
    if (hinted) return destinationPlace(hinted);
    return { kind: 'name', refId: null, name: String(name).trim(), key: `ambiguous:${n}`, ambiguous: true };
  }
  return { kind: 'name', refId: null, name: String(name).trim(), key: `name:${n}` };
}

/** The key of a FareRule end (`{ kind, refId, name }`), comparable with `resolve(...).key`. */
function ruleEndKey(places, end) {
  if (!end) return null;
  if (end.kind === 'town') return `town:${norm(end.name)}`;
  // A destination end is the destination the admin picked (by id), never "any destination with that name".
  if (end.kind === 'destination' && end.refId && places.destinationsById && places.destinationsById.has(String(end.refId))) {
    return destinationKey(places.destinationsById.get(String(end.refId)));
  }
  return resolve(places, end.name).key;
}

/** A ride's mode can be a list from the road network ("Bus / Van / Multicab"): a rule for any one of them matches. */
const sameMode = (ruleMode, rideMode) => String(rideMode || '').split('/').some((m) => norm(m) === norm(ruleMode));

/** Whether `rule` prices a ride from `fromName` to `toName` by `mode` (its own direction, or reversed if allowed). */
function ruleCovers(places, rule, fromName, toName, mode, hint = {}) {
  if (!sameMode(rule.mode, mode)) return false;
  const from = resolve(places, fromName, hint);
  const to = resolve(places, toName, hint);
  if (!from || !to) return false;
  const rf = ruleEndKey(places, rule.from);
  const rt = ruleEndKey(places, rule.to);
  if (rf === from.key && rt === to.key) return 'forward';
  return Boolean(rule.appliesReverse) && rf === to.key && rt === from.key ? 'reverse' : false;
}

/**
 * The rule that prices a ride when several match: one written for the ride's own direction beats one that only
 * applies in reverse, and among those the most recently updated wins (the admin's latest edit).
 */
function pickRule(places, rules, fromName, toName, mode, hint = {}) {
  let best = null;
  let bestRank = null;
  for (const r of rules) {
    const dir = ruleCovers(places, r, fromName, toName, mode, hint);
    if (!dir) continue;
    const rank = [dir === 'forward' ? 1 : 0, new Date(r.updatedAt || r.createdAt || 0).getTime()];
    if (!bestRank || rank[0] > bestRank[0] || (rank[0] === bestRank[0] && rank[1] > bestRank[1])) {
      best = r;
      bestRank = rank;
    }
  }
  return best;
}

/** The directed rides a rule prices: its own direction, and the reverse when it applies in reverse. */
function ridesOf(places, rule) {
  const f = ruleEndKey(places, rule.from);
  const t = ruleEndKey(places, rule.to);
  const rides = [`${f}>${t}`];
  if (rule.appliesReverse) rides.push(`${t}>${f}`);
  return rides;
}

/**
 * Whether two rules are duplicates (B-47): the same mode, and at least one ride (from → to, in one direction) that both
 * would price. A town and its main terminal are one place, so "Naval → Kawayan" duplicates "Bus/Van Terminal →
 * Kawayan Terminal".
 */
function duplicates(places, a, b) {
  if (norm(a.mode) !== norm(b.mode)) return false;
  const ridesA = ridesOf(places, a);
  return ridesOf(places, b).some((r) => ridesA.includes(r));
}

/** The existing rules that [candidate] duplicates, leaving out [excludeId] (the rule being edited). */
function findDuplicates(places, rules, candidate, excludeId = null) {
  return rules.filter((r) => String(r._id) !== String(excludeId) && duplicates(places, candidate, r));
}

module.exports = { loadPlaces, resolve, ruleEndKey, ruleCovers, pickRule, duplicates, findDuplicates, norm };
