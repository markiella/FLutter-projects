const Route = require('../models/Route');
const SeaLane = require('../models/SeaLane');

/**
 * Sea lanes stored once (SeaLane) and written onto every route's boat steps whenever one is saved,
 * so route reads stay exactly as before — each boat step carries its finished line — while there is
 * only one place to edit and the copies cannot drift apart.
 */

const BOAT = /boat|ferry/i;
const isBoat = (mode) => BOAT.test(mode || '');
const asLine = (coordinates) => (coordinates ? { type: 'LineString', coordinates } : null);
const reversed = (coordinates) => [...coordinates].reverse();
const key = (from, to) => `${from}\u0000${to}`;
const sameLine = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

const validCoordinates = (coordinates) =>
  Array.isArray(coordinates) &&
  coordinates.length >= 2 &&
  coordinates.every((pt) =>
    Array.isArray(pt) && pt.length === 2 &&
    typeof pt[0] === 'number' && typeof pt[1] === 'number' &&
    pt[0] >= -180 && pt[0] <= 180 && pt[1] >= -90 && pt[1] <= 90);

/** Every stored lane keyed by "from\0to". */
async function laneMap() {
  const lanes = await SeaLane.find().lean();
  return new Map(lanes.map((l) => [key(l.fromName, l.toName), l]));
}

/**
 * The lane in effect for from → to: its own document, else the opposite direction's reversed.
 * `{ coordinates, doc, derivedFromReverse }`, or null when this crossing has no lane.
 */
function effectiveLane(map, from, to) {
  const own = map.get(key(from, to));
  if (own) return { coordinates: own.coordinates, doc: own, derivedFromReverse: false };
  const opposite = map.get(key(to, from));
  if (opposite) return { coordinates: reversed(opposite.coordinates), doc: opposite, derivedFromReverse: true };
  return null;
}

/**
 * [steps] with each boat/ferry step's `customPolyline` set from the lane in effect. A boat step whose
 * crossing has no lane yet keeps whatever line it came with (nothing to be inconsistent with).
 * Used when a route is created or edited, so a copy can never be stale or missing.
 */
async function stampLanes(steps) {
  if (!Array.isArray(steps)) return steps;
  const map = await laneMap();
  return steps.map((step) => {
    if (!step || !isBoat(step.transportMode)) return step;
    const lane = effectiveLane(map, step.fromName, step.toName);
    return lane ? { ...step, customPolyline: asLine(lane.coordinates) } : step;
  });
}

/** Writes [coordinates] (or null) onto every route's boat steps from → to, active or not. */
async function propagate(fromName, toName, coordinates) {
  const result = await Route.updateMany(
    { steps: { $elemMatch: { fromName, toName, transportMode: BOAT } } },
    { $set: { 'steps.$[s].customPolyline': asLine(coordinates) } },
    { arrayFilters: [{ 's.fromName': fromName, 's.toName': toName, 's.transportMode': BOAT }] },
  );
  return result.matchedCount ?? result.n ?? 0;
}

/**
 * Saves (or deletes, with null coordinates) the lane from → to and writes it onto every route's boat
 * steps for that crossing. With `mirrorReverse` the opposite direction gets its own lane document, the
 * line reversed; without it, a direction that has no document of its own still follows this lane
 * (reversed) on the route steps. Returns what was saved and how many routes were updated.
 */
async function saveLane({ fromName, toName, coordinates, mirrorReverse = false, actorId = null }) {
  const from = String(fromName || '').trim();
  const to = String(toName || '').trim();
  const clearing = coordinates === null;

  let lane = null;
  const previous = await SeaLane.findOne({ fromName: from, toName: to }).lean();
  if (clearing) {
    if (previous) await SeaLane.deleteOne({ _id: previous._id });
  } else {
    lane = await SeaLane.findOneAndUpdate(
      { fromName: from, toName: to },
      { $set: { coordinates, lastModifiedBy: actorId } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
  }

  let mirroredLane = null;
  if (mirrorReverse) {
    if (clearing) {
      await SeaLane.deleteOne({ fromName: to, toName: from });
    } else {
      mirroredLane = await SeaLane.findOneAndUpdate(
        { fromName: to, toName: from },
        { $set: { coordinates: reversed(coordinates), lastModifiedBy: actorId } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
      );
    }
  }

  const routesUpdated = await propagate(from, to, coordinates);
  let reverseRoutesUpdated = 0;
  const oppositeHasOwnLane = !!(await SeaLane.exists({ fromName: to, toName: from }));
  if (mirrorReverse || !oppositeHasOwnLane) {
    // The opposite direction follows this lane, reversed (own document or derived on the steps).
    reverseRoutesUpdated = await propagate(to, from, coordinates === null ? null : reversed(coordinates));
  }

  return { lane, previous, mirroredLane, routesUpdated, reverseRoutesUpdated };
}

module.exports = {
  isBoat,
  validCoordinates,
  laneMap,
  effectiveLane,
  stampLanes,
  saveLane,
  propagate,
  sameLine,
  key,
};
