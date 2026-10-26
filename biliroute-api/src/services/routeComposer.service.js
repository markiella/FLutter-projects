const Advisory = require('../models/Advisory');
const { loadNetworkGraph, norm } = require('./networkGraph.service');
const { loadLegSchedules, findLegSchedule, timetableClosure } = require('./legSchedule.service');

/**
 * Completes a route when one is asked for: starting point → main road (cut at the junction) → junction →
 * spur (→ trail) → destination, with sea legs between ports, by joining the stored parts of the road network
 * (see networkGraph.service.js). Nothing here is stored as a finished chain. The result has the same shape as
 * a stored `Route`, so everything that consumes routes (ranking, the app) works on it unchanged.
 */

const FARE_SOURCE = 'Estimate from town fares';
const MIN_CONNECTOR_METERS = 60; // shorter walks are just a pin standing beside the road, not a step
const MAIN_ROAD_MODE = 'Bus / Van / Multicab';

const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "6.6 km", or whole metres under a kilometre ("98 m"; rounded to 10 m from 100 m up). */
function distanceText(meters) {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${meters < 100 ? Math.round(meters) : Math.round(meters / 10) * 10} m`;
}

const roundedMinutes = (seg) => Math.max(1, Math.round(seg.minutes));

/** Set (as a hidden, never-serialised key) on composed routes while the Phase 4 switch is on. */
const SEA_TRIPS_ON = Symbol('composeSeaTrips');

/** Boat/ferry legs from the kit are "Pumpboat" or "Pumpboat (charter)": the two modes the app knows. */
const seaMode = (seg) => (/charter/i.test(seg.mode) ? 'Boat Charter' : 'Boat');

/**
 * The route steps for a path (`segments` from `NetworkGraph.pathTo`), in the shape of a stored route's steps.
 * `schedules` are the boat timetables, shown as the step's departure information.
 */
function buildSteps(path, { originName, destinationName, schedules = [] }) {
  const segments = path.segments.slice();

  // Short "pin to road" connectors are not steps: a long one at the end becomes a note on the last step, one
  // between the road and a spur a note on the spur, one at the start stays a walking step.
  let trailingWalk = 0;
  if (segments.length > 1 && segments[segments.length - 1].kind === 'connector') {
    const c = segments.pop();
    if (c.meters >= MIN_CONNECTOR_METERS) trailingWalk = c.meters;
  }
  if (segments.length > 1 && segments[0].kind === 'connector' && segments[0].meters < MIN_CONNECTOR_METERS) segments.shift();
  const trailingNote = trailingWalk > 0 ? ` Then walk about ${distanceText(trailingWalk)} to the entrance.` : '';

  const steps = [];
  let from = originName;
  let leadNote = '';
  segments.forEach((seg, i) => {
    const next = segments[i + 1];
    // The next stretch that becomes a step of its own (a short walk to a pin is only a note on it).
    const nextReal = segments.slice(i + 1).find((s) => s.kind !== 'connector');
    const isLast = !next;
    if (seg.kind === 'connector' && steps.length > 0) {
      if (seg.meters >= MIN_CONNECTOR_METERS) leadNote = `First walk about ${distanceText(seg.meters)} from the road. `;
      return;
    }
    const base = {
      sequence: steps.length + 1,
      fromName: from,
      providerId: null,
      providerName: null,
      fareType: 'per_person',
      fareIsNegotiable: false,
      durationMinutes: roundedMinutes(seg),
      fareSource: FARE_SOURCE,
      departureInfo: null,
      arrivalInfo: null,
      scheduleId: null,
      legIds: seg.legIds,
      needsReview: seg.needsReview,
    };
    let step;
    if (seg.kind === 'main') {
      const to = isLast ? destinationName : ((nextReal && nextReal.fromName) || 'Main road');
      step = {
        ...base,
        toName: to,
        transportMode: seg.mode || MAIN_ROAD_MODE,
        farePHP: Math.ceil(seg.fare),
        transferNote: leadNote + (isLast
          ? `${distanceText(seg.meters)} along the main road.${trailingNote}`
          : `${distanceText(seg.meters)} along the main road. Get off at ${to}.`),
      };
    } else if (seg.kind === 'sea') {
      const to = isLast ? destinationName : (seg.toName || (nextReal && nextReal.fromName) || 'Main road');
      const schedule = findLegSchedule(schedules, seg.fromName, seg.toName);
      const mode = seaMode(seg);
      step = {
        ...base,
        fromName: seg.fromName || from,
        toName: to,
        transportMode: mode,
        fareType: mode === 'Boat Charter' ? 'per_charter' : 'per_person',
        fareIsNegotiable: seg.negotiable,
        farePHP: Math.ceil(seg.fare),
        transferNote: leadNote + (schedule && schedule.notes ? schedule.notes : null),
        scheduleDepartureTimes: schedule ? schedule.departureTimes : null,
        scheduleOperatingDays: schedule ? schedule.operatingDays : null,
        customPolyline: { type: 'LineString', coordinates: seg.points },
      };
    } else {
      const walking = seg.kind !== 'spur' || /^walk/i.test(seg.mode);
      const to = isLast ? destinationName : (seg.toName || (nextReal && nextReal.fromName) || 'Main road');
      const distance = distanceText(seg.meters);
      step = {
        ...base,
        toName: to,
        transportMode: walking ? 'Walk' : 'Habal-habal',
        fareIsNegotiable: !walking && seg.negotiable,
        farePHP: walking || seg.negotiable ? 0 : Math.ceil(seg.fare),
        transferNote: leadNote + (walking
          ? `Walk about ${distance}.`
          : `About ${distance} by tricycle or habal-habal. Hire it for yourself (pakyaw) and agree on the fare before riding.`) +
          (isLast ? trailingNote : ''),
      };
    }
    steps.push(step);
    from = step.toName;
    leadNote = '';
  });
  return steps;
}

/** Every closed boat leg for the travel date/time, with the reason: `Map<legId, reason>`. */
function closedLegsFor(graph, schedules, travel, criticalAdvisories) {
  const closed = new Map();
  for (const leg of graph.legsById.values()) {
    if (leg.kind === 'sea') {
      const schedule = findLegSchedule(schedules, leg.fromName, leg.toName);
      const reason = schedule ? timetableClosure(schedule, travel) : null;
      if (reason) closed.set(leg.legId, reason);
    }
  }
  for (const advisory of criticalAdvisories) {
    for (const legId of advisory.affectedLegIds || []) closed.set(legId, `Advisory: ${advisory.title}`);
  }
  return closed;
}

/**
 * Everything composing needs besides the trip itself: the graph, the parameters, the boat timetables and the
 * advisories on legs. Load it once and pass it to `composeRoutes` when composing for many starting points.
 */
async function prepareComposer() {
  const [{ graph, params }, schedules, advisories] = await Promise.all([
    loadNetworkGraph(),
    loadLegSchedules(),
    Advisory.find({ isActive: true, expiresAt: { $gt: new Date() }, affectedLegIds: { $exists: true, $ne: [] } }).lean(),
  ]);
  return { graph, params, schedules, advisories };
}

/**
 * Composes the routes from the starting point `origin` to `destination` (`{ _id, name, geoJson }`) for the
 * travel context `travel` (`{ weekday, month, time }`). Returns `[]` when the logic cannot reach the
 * destination. Two variants at most: Fastest (least time) and Budget-Friendly (least fare); when they are the
 * same chain there is one "Recommended" route. A route needing a closed boat leg is still returned, marked
 * unavailable with the reason, when nothing else reaches the destination.
 */
async function composeRoutes({ origin, destination, travel, includeGeometry = false }, context = null) {
  const { graph, params, schedules, advisories } = context || await prepareComposer();
  const originNode = graph.nodeFor(origin.name);
  if (originNode === undefined || !destination.geoJson || !destination.geoJson.coordinates) return [];
  const target = { name: destination.name, position: destination.geoJson.coordinates };
  const maxRoadConnectorM = params.maxRoadConnectorM;

  const closed = closedLegsFor(graph, schedules, travel, advisories.filter((a) => a.severity === 'Critical'));
  const excluded = new Set(closed.keys());

  const variants = [];
  const seen = new Set();
  let blocked = null;
  for (const [weight, label, badge] of [['time', 'Fastest', '⚡ Fastest'], ['fare', 'Budget-Friendly', '💰 Budget-Friendly']]) {
    let path = graph.pathTo(originNode, target, { weight, excluded, maxRoadConnectorM });
    if (!path && excluded.size > 0 && !blocked) {
      // Nothing open reaches it: show the best route anyway, marked unavailable, with the closed legs.
      const full = graph.pathTo(originNode, target, { weight, maxRoadConnectorM });
      if (full) { path = full; blocked = true; }
    }
    if (!path) continue;
    const key = path.segments.map((s) => `${s.legIds.join('+')}|${s.mode}|${Math.round(s.meters)}`).join('>');
    if (seen.has(key)) continue;
    seen.add(key);
    variants.push({ path, weight, label, badge });
  }
  if (variants.length === 0) return [];
  if (variants.length === 1) { variants[0].label = 'Recommended'; variants[0].badge = '⭐ Recommended'; }

  return variants.map(({ path, weight, label, badge }) => {
    const steps = buildSteps(path, { originName: origin.name, destinationName: destination.name, schedules });
    const used = new Set(path.segments.flatMap((s) => s.legIds));
    const closedUsed = [...used].filter((id) => closed.has(id));
    const advisoriesOnRoute = advisories.filter((a) => (a.affectedLegIds || []).some((id) => used.has(id)));
    const modes = [...new Set(steps.map((s) => s.transportMode))];
    const hasSea = steps.some((s) => /boat|ferry/i.test(s.transportMode));
    const hasLand = steps.some((s) => !/boat|ferry/i.test(s.transportMode));
    const routeId = `composed:${slug(origin.name)}:${slug(destination.name)}:${weight}`;
    const route = {
      _id: routeId,
      routeId,
      composed: true,
      label,
      badge,
      originName: origin.name,
      destinationId: destination._id,
      destinationName: destination.name,
      totalFarePHP: steps.reduce((sum, s) => sum + s.farePHP, 0),
      totalDurationMinutes: steps.reduce((sum, s) => sum + s.durationMinutes, 0),
      numberOfTransfers: Math.max(0, steps.length - 1),
      routeType: hasSea ? (hasLand ? 'Land + Sea' : 'Sea') : 'Land',
      transportModes: modes,
      hasSeaTravel: hasSea,
      fareIsVariable: steps.some((s) => s.fareIsNegotiable),
      steps,
      accessibility: { isAccessible: true, notes: '' },
      safetyStatus: advisoriesOnRoute.length > 0 ? 'caution' : 'safe',
      activeAdvisoryIds: advisoriesOnRoute.filter((a) => a.severity !== 'Critical'),
      isActive: true,
      isAvailable: closedUsed.length === 0,
      availabilityNote: closedUsed.length === 0 ? null : closedUsed.map((id) => {
        const leg = graph.legsById.get(id);
        return `${leg.fromName} → ${leg.toName}: ${closed.get(id)}.`;
      }).join(' '),
      closedLegs: closedUsed.map((id) => {
        const leg = graph.legsById.get(id);
        return { legId: id, from: leg.fromName, to: leg.toName, reason: closed.get(id) };
      }),
      tags: [],
      note: null,
    };
    if (params.composeSeaTrips) route[SEA_TRIPS_ON] = true;
    if (includeGeometry) {
      route.geometry = path.segments.map((s) => ({ kind: s.kind, legIds: s.legIds, mode: s.mode, coordinates: s.points }));
    }
    return route;
  });
}

/**
 * True when composed routes should answer instead of the stored ones: they exist and need no boat, or they
 * exist and there is nothing stored to fall back on. With the Phase 4 switch on, boat trips are composed too,
 * so any composed answer is used (stored routes remain the fallback when nothing can be composed).
 */
function preferComposed(composed, storedCount) {
  if (composed.length === 0) return false;
  if (storedCount === 0) return true;
  if (composed.every((r) => r[SEA_TRIPS_ON])) return true;
  return composed.every((r) => !r.hasSeaTravel);
}

module.exports = { composeRoutes, prepareComposer, preferComposed, buildSteps, closedLegsFor, distanceText };
