/**
 * Turns ranked routes into journeys the tourist can follow: a connecting ride from the chosen starting point when the
 * route boards elsewhere (B-43), the fare of every ride and the total for the chosen passengers and fare basis,
 * departure and arrival times with transfer waits, and labels computed from the candidates (B-44).
 */
const FareRule = require('../models/FareRule');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const RecommendationSettings = require('../models/RecommendationSettings');
const { loadNetworkGraph } = require('./networkGraph.service');
const { loadLegSchedules, findLegSchedule } = require('./legSchedule.service');
const { loadPlaces, resolve, pickRule, norm } = require('./farePlaces.service');
const { priceRide, totalOf, isWalk, modeNegotiable } = require('./fare.service');
const { TOWN_MAIN_TERMINAL } = require('../constants/fares');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MANILA = 8 * 60 * MINUTE; // Asia/Manila is UTC+8 all year
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const isBoat = (mode) => /boat|ferry/i.test(String(mode || ''));
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };

/** Everything a journey needs, loaded once per request. */
async function prepareJourneyContext() {
  const [places, rules, { graph, params }, legSchedules, points, destinations, settings] = await Promise.all([
    loadPlaces(),
    FareRule.find({}).lean(),
    loadNetworkGraph(),
    loadLegSchedules(),
    StartingPoint.find({ geoJson: { $ne: null } }).select('name geoJson').lean(),
    Destination.find({}).select('name geoJson').lean(),
    RecommendationSettings.findOne({ profileKey: 'recommended', isActive: true }).lean(),
  ]);
  return {
    places, rules, graph, params, legSchedules,
    pointPos: new Map(points.map((p) => [norm(p.name), p.geoJson.coordinates])),
    destPos: new Map(destinations.filter((d) => d.geoJson).map((d) => [norm(d.name), d.geoJson.coordinates])),
    weights: (settings && settings.weights) || { cost: 30, time: 30, transfers: 25, scheduleAvailability: 15 },
  };
}

/** The name shown for a stop: a town is shown as its main terminal ("Kawayan" → "Kawayan Terminal"). */
function displayName(ctx, name) {
  const p = resolve(ctx.places, name);
  if (!p) return name;
  if (p.kind === 'town') return TOWN_MAIN_TERMINAL[norm(p.name)] || p.name;
  return p.name;
}

function positionOf(ctx, name) {
  const shown = displayName(ctx, name);
  const pin = ctx.graph.pins && ctx.graph.pins.get(norm(shown)); // network junctions too
  return ctx.pointPos.get(norm(shown)) || ctx.destPos.get(norm(shown)) || (pin ? pin.position : null);
}

/** The road path between two stops on the network graph, or null. */
function roadPath(ctx, fromName, toName) {
  try {
    const node = ctx.graph.nodeFor(displayName(ctx, fromName));
    const position = positionOf(ctx, toName);
    if (node === undefined || !position) return null;
    return ctx.graph.pathTo(node, { name: displayName(ctx, toName), position }, { maxRoadConnectorM: ctx.params.maxRoadConnectorM });
  } catch (_) {
    return null;
  }
}

/** The network's fare estimate per head for a road ride (prorated main-road legs), or null. */
function estimateFor(ctx, fromName, toName, mode) {
  // No estimate for boats or for negotiated rides (tricycle, habal-habal): they are agreed with the driver.
  if (isWalk(mode) || isBoat(mode) || modeNegotiable(mode)) return null;
  const path = roadPath(ctx, fromName, toName);
  if (!path) return null;
  const fare = path.segments.filter((s) => s.kind === 'main').reduce((sum, s) => sum + (s.fare || 0), 0);
  return fare > 0 ? Math.ceil(fare) : null; // an estimate is rounded up to whole pesos, like the composer's fares
}

/**
 * B-43: the ride from the chosen starting point to the route's first boarding place, when they differ — built from
 * the road network: walk within W, else multicab along the main road or tricycle.
 */
function connectingRide(ctx, chosenName, firstFrom) {
  const chosen = resolve(ctx.places, chosenName);
  const first = resolve(ctx.places, firstFrom);
  if (!chosen || !first || chosen.key === first.key) return null;
  const path = roadPath(ctx, chosenName, firstFrom);
  if (!path) return null;
  const meters = path.segments.reduce((sum, s) => sum + s.meters, 0);
  const onMain = path.segments.filter((s) => s.kind === 'main').reduce((sum, s) => sum + s.meters, 0);
  const s = ctx.params.speeds;
  let mode = 'Walk';
  let kmh = s.walking;
  if (meters > ctx.params.walkingRangeM) {
    // Inside one town people take the town's usual ride (admin parameter); between towns, a multicab along the
    // main road, else a tricycle.
    const sameTown = chosen.town && first.town && norm(chosen.town) === norm(first.town);
    mode = sameTown ? (ctx.params.inTownRideMode || 'Tricycle') : (onMain >= meters / 2 ? 'Multicab' : 'Tricycle');
    kmh = mode === 'Multicab' ? s.multicab : s.tricycle;
  }
  return {
    fromName: chosen.name,
    toName: displayName(ctx, firstFrom),
    transportMode: mode,
    durationMinutes: Math.max(1, Math.round((meters / 1000 / kmh) * 60)),
    distanceMeters: Math.round(meters),
    connecting: true,
    transferNote: `To ${displayName(ctx, firstFrom)}, where this route begins.`,
  };
}

/** The timetable a ride follows, if any: its own schedule, the step's inline times, or a boat leg timetable. */
function scheduleOf(ctx, step) {
  const own = step.scheduleId;
  if (own && Array.isArray(own.departureTimes) && own.departureTimes.length) return own;
  if (Array.isArray(step.scheduleDepartureTimes) && step.scheduleDepartureTimes.length) {
    return { departureTimes: step.scheduleDepartureTimes, operatingDays: step.scheduleOperatingDays || [] };
  }
  if (isBoat(step.transportMode)) {
    const leg = findLegSchedule(ctx.legSchedules, step.fromName, step.toName);
    if (leg && Array.isArray(leg.departureTimes) && leg.departureTimes.length) return leg;
  }
  return null;
}

/** The first departure at or after `earliest` (ms) on an operating day, Asia/Manila time; null within a week. */
function nextDeparture(earliest, schedule) {
  const times = [...schedule.departureTimes].map(toMin).sort((a, b) => a - b);
  const days = Array.isArray(schedule.operatingDays) ? schedule.operatingDays : [];
  const midnight = Math.floor((earliest + MANILA) / DAY) * DAY - MANILA;
  for (let d = 0; d < 8; d++) {
    const dayStart = midnight + d * DAY;
    const weekday = WEEKDAYS[new Date(dayStart + MANILA).getUTCDay()];
    if (days.length && !days.includes(weekday)) continue;
    for (const t of times) {
      const at = dayStart + t * MINUTE;
      if (at >= earliest) return at;
    }
  }
  return null;
}

/** Departure and arrival of every ride: transfer waits between vehicles, the next scheduled trip where there is one. */
function timelineFor(ctx, steps, departAt) {
  const buffer = ctx.params.transferBufferMinutes || 5;
  const boatBuffer = ctx.params.boatTransferBufferMinutes || 10;
  let prev = departAt;
  const out = steps.map((step, i) => {
    const wait = i > 0 && !isWalk(step.transportMode) ? (isBoat(step.transportMode) ? boatBuffer : buffer) : 0;
    const earliest = prev + wait * MINUTE;
    const schedule = scheduleOf(ctx, step);
    const scheduled = schedule ? nextDeparture(earliest, schedule) : null;
    const depart = scheduled ?? earliest;
    const arrive = depart + (step.durationMinutes || 0) * MINUTE;
    const entry = {
      depart: new Date(depart).toISOString(),
      arrive: new Date(arrive).toISOString(),
      scheduled: scheduled !== null,
      noTripWithinWeek: Boolean(schedule) && scheduled === null,
      waitBeforeMinutes: i > 0 ? Math.round((depart - prev) / MINUTE) : 0,
    };
    prev = arrive;
    return entry;
  });
  return { departAt: new Date(departAt).toISOString(), arriveAt: new Date(prev).toISOString(), totalMinutes: Math.round((prev - departAt) / MINUTE), steps: out };
}

/** One route as a journey: connecting ride, display names, fares and times. */
function journeyFor(ctx, route, { originName, passengers, fareBasis, departAt }) {
  const stored = [...(route.steps || [])].sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  const connection = originName && stored.length ? connectingRide(ctx, originName, stored[0].fromName) : null;
  const steps = (connection ? [connection, ...stored] : stored).map((s, i) => ({
    ...s,
    sequence: i + 1,
    fromDisplay: displayName(ctx, s.fromName),
    toDisplay: displayName(ctx, s.toName),
  }));
  const lines = steps.map((s) => {
    // The route's destination says which place a shared destination name means (see resolve).
    const rule = pickRule(ctx.places, ctx.rules, s.fromName, s.toName, s.transportMode, { destinationId: route.destinationId });
    const estimate = rule ? null : estimateFor(ctx, s.fromName, s.toName, s.transportMode);
    return {
      sequence: s.sequence, from: s.fromDisplay, to: s.toDisplay, mode: s.transportMode,
      ...priceRide({ mode: s.transportMode, rule, estimate }, passengers, fareBasis),
      fareRuleId: rule ? String(rule._id) : null, source: rule ? rule.source : (estimate ? 'road network estimate' : null),
    };
  });
  const total = totalOf(lines);
  const timeline = timelineFor(ctx, steps, departAt);
  const rides = steps.filter((s) => !isWalk(s.transportMode)).length;
  return {
    ...route,
    originName: steps.length ? steps[0].fromName : route.originName,
    steps: steps.map((s, i) => ({ ...s, fare: lines[i], ...timeline.steps[i] })),
    connecting: Boolean(connection),
    fare: { basis: fareBasis, passengers, lines, total },
    timeline,
    // Kept for older app builds: the computed figures, not the stored ones.
    totalFarePHP: total.known,
    totalDurationMinutes: timeline.totalMinutes,
    numberOfTransfers: Math.max(0, rides - 1),
    storedLabel: route.label,
  };
}

const minBest = (v, min, max) => (max === min ? 100 : 100 - ((v - min) / (max - min)) * 100);

/** B-44: labels from the candidates. Recommended = best weighted score, Fastest = least time, Cheapest = least complete fare. */
function labelJourneys(ctx, journeys) {
  if (!journeys.length) return journeys;
  const times = journeys.map((j) => j.timeline.totalMinutes);
  const complete = journeys.filter((j) => j.fare.total.complete);
  const knownCosts = journeys.map((j) => j.fare.total.known);
  const worstCost = Math.max(...knownCosts);
  const costOf = (j) => (j.fare.total.complete ? j.fare.total.known : worstCost);
  const costs = journeys.map(costOf);
  const transfers = journeys.map((j) => j.numberOfTransfers);
  const w = ctx.weights;
  journeys.forEach((j) => {
    j.recommendationScore = Math.round(((
      minBest(costOf(j), Math.min(...costs), Math.max(...costs)) * w.cost +
      minBest(j.timeline.totalMinutes, Math.min(...times), Math.max(...times)) * w.time +
      minBest(j.numberOfTransfers, Math.min(...transfers), Math.max(...transfers)) * w.transfers +
      100 * w.scheduleAvailability) / 100) * 10) / 10;
  });
  const best = journeys.reduce((a, b) => (b.recommendationScore > a.recommendationScore ? b : a));
  const fastest = journeys.reduce((a, b) => (b.timeline.totalMinutes < a.timeline.totalMinutes ? b : a));
  const cheapest = complete.length ? complete.reduce((a, b) => (b.fare.total.known < a.fare.total.known ? b : a)) : null;
  journeys.forEach((j) => {
    j.labels = [j === best && 'Recommended', j === fastest && 'Fastest', j === cheapest && 'Cheapest'].filter(Boolean);
    j.label = j.labels[0] || 'Alternative';
  });
  return journeys;
}

/**
 * B-43 ranking: least total time (waits included), but a route that really starts at the chosen point goes before
 * one that needs a connecting ride when their times are within 10 minutes or 10%. Then complete fares, lower total,
 * fewer transfers.
 */
function compareJourneys(a, b) {
  const ta = a.timeline.totalMinutes;
  const tb = b.timeline.totalMinutes;
  if (a.connecting !== b.connecting && Math.abs(ta - tb) <= Math.max(10, 0.1 * Math.min(ta, tb))) return a.connecting ? 1 : -1;
  return ta - tb ||
    Number(b.fare.total.complete) - Number(a.fare.total.complete) ||
    a.fare.total.known - b.fare.total.known ||
    a.numberOfTransfers - b.numberOfTransfers;
}

/** Parses `departAt`: an ISO date-time, or "HH:mm" today in Asia/Manila; default now. */
function parseDepartAt(value, now = Date.now()) {
  if (!value) return now;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const hm = /^(\d{1,2}):(\d{2})$/.exec(String(value).trim());
  if (hm) {
    const midnight = Math.floor((now + MANILA) / DAY) * DAY - MANILA;
    return midnight + (Number(hm[1]) * 60 + Number(hm[2])) * MINUTE;
  }
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : now;
}

/** Turns plain route objects into labelled, ranked journeys. */
async function buildJourneys(routes, { originName, passengers = 1, fareBasis = 'per_head', departAt } = {}, ctx = null) {
  const context = ctx || await prepareJourneyContext();
  const options = {
    originName,
    passengers: Math.min(20, Math.max(1, Math.floor(Number(passengers) || 1))),
    fareBasis: fareBasis === 'per_trip' ? 'per_trip' : 'per_head',
    departAt: parseDepartAt(departAt),
  };
  const journeys = routes.map((r) => journeyFor(context, r, options));
  return labelJourneys(context, journeys).sort(compareJourneys);
}

module.exports = {
  buildJourneys, prepareJourneyContext, journeyFor, labelJourneys, compareJourneys, connectingRide, displayName,
  timelineFor, nextDeparture, parseDepartAt, estimateFor,
};
