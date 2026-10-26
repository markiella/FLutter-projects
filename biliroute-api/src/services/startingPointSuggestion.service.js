const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');
const Advisory = require('../models/Advisory');
const Destination = require('../models/Destination');
require('../models/TransportSchedule');
const { originFilterForPoint, haversineKm } = require('./startingPoint.service');
const { manilaWeekday, manilaMonth } = require('./recommendation.service');
const { getAlgorithmParameters } = require('./algorithmParameters.service');
const { loadLegSchedules, findLegSchedule, timetableClosure } = require('./legSchedule.service');
const osrm = require('./osrm.service');
const { composeRoutes, prepareComposer, preferComposed } = require('./routeComposer.service');

/**
 * Starting-Point Suggestion Algorithm (thesis Algorithm 1, five stages). Routes are whole records
 * whose embedded `steps` are the legs of one chain, so "a chain from s to d" is one Route whose
 * `originName` resolves to s (see `originFilterForPoint`). Every parameter (T, W, k, A, τ, speeds,
 * OSRM servers) is read from the admin-editable AlgorithmParameters document — nothing is hard-coded.
 */

const ESTIMATE_NOTE =
  'Travel times and fares are average estimates, not guarantees; they vary with traffic, weather, sea conditions, waiting time and negotiation.';
const ROADSIDE_MESSAGE =
  'You can also walk to the nearest point on the main highway (Biliran Circumferential Road) and wait for a passing bus, van, multicab, tricycle, or habal-habal going toward your destination.';
const ROADSIDE_TIPS = [
  'Wait on a well-lit part of the road, near houses or residences.',
  'Choose a fairly straight stretch where drivers can see you early.',
  'Avoid waiting on curves or narrow parts of the road.',
];

const isBoat = (mode) => /boat|ferry/i.test(mode || '');

function manilaTime(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Manila',
  }).format(date);
  return parts.replace(/^24:/, '00:');
}

function travelContext({ travelDate, travelTime }, now) {
  let date = travelDate ? new Date(travelDate) : now;
  if (Number.isNaN(date.getTime())) date = now;
  let time = null;
  if (typeof travelTime === 'string' && /^\d{1,2}:\d{2}$/.test(travelTime)) {
    time = travelTime.padStart(5, '0');
  } else if (travelDate && String(travelDate).includes('T')) {
    time = manilaTime(date);
  }
  return { weekday: manilaWeekday(date), month: manilaMonth(date), time };
}

/** Stage 1 helper — every leg of `route` that is closed (advisory / schedule / unavailable) and why. */
function closedLegsFor(route, ctx) {
  const closed = [];
  const steps = route.steps || [];
  const first = steps[0];
  const last = steps[steps.length - 1];

  if (!route.isAvailable) {
    closed.push({ from: route.originName, to: route.destinationName, reason: route.availabilityNote || 'route is currently unavailable' });
  }
  const advisory = ctx.advisoryByRoute.get(String(route._id));
  if (advisory) {
    closed.push({ from: first ? first.fromName : route.originName, to: last ? last.toName : route.destinationName, reason: advisory });
  }
  for (const step of steps) {
    const own = step.scheduleId; // populated TransportSchedule, or null for on-demand modes
    if (own) {
      const reason = timetableClosure(own, ctx.travel);
      if (reason) closed.push({ from: step.fromName, to: step.toName, reason });
    }
    if (isBoat(step.transportMode)) {
      const leg = findLegSchedule(ctx.legSchedules, step.fromName, step.toName);
      const reason = leg ? timetableClosure(leg, ctx.travel) : null;
      if (reason) closed.push({ from: step.fromName, to: step.toName, reason });
    }
  }
  return closed;
}

function dedupeLegs(legs) {
  const seen = new Set();
  return legs.filter((l) => {
    const k = `${l.from}|${l.to}|${l.reason}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function legText(l) {
  return `${l.from} → ${l.to}: ${l.reason}.`;
}

function summarizeRoute(route) {
  return {
    routeId: route.routeId,
    label: route.label,
    totalFarePHP: route.totalFarePHP,
    totalDurationMinutes: route.totalDurationMinutes,
    numberOfTransfers: route.numberOfTransfers,
    fareIsVariable: route.steps.some((s) => s.fareIsNegotiable),
    steps: route.steps.map((s) => ({
      sequence: s.sequence,
      fromName: s.fromName,
      toName: s.toName,
      transportMode: s.transportMode,
      farePHP: s.farePHP,
      fareIsNegotiable: s.fareIsNegotiable,
      durationMinutes: s.durationMinutes,
      needsReview: Boolean(s.needsReview),
    })),
  };
}

const bestRoute = (routes) =>
  [...routes].sort((a, b) =>
    a.totalDurationMinutes - b.totalDurationMinutes ||
    a.totalFarePHP - b.totalFarePHP ||
    a.numberOfTransfers - b.numberOfTransfers)[0];

const byNameThenMunicipality = (a, b) =>
  (a.name || '').localeCompare(b.name || '') || (a.municipality || '').localeCompare(b.municipality || '');

const pointInfo = (p) => ({
  name: p.name,
  municipality: p.municipality,
  type: p.type || null,
  latitude: p.geoJson.coordinates[1],
  longitude: p.geoJson.coordinates[0],
});

async function suggestStartingPoints(input, { now = new Date() } = {}) {
  const { destinationId, lat, lng, accuracy, timestamp, manualLocation = false } = input;
  const params = await getAlgorithmParameters();

  const dest = await Destination.findById(destinationId).select('name').lean().catch(() => null);
  const destName = dest ? dest.name : null;
  const base = {
    destination: { id: String(destinationId), name: destName },
    parameters: {
      farThresholdM: params.farThresholdM,
      walkingRangeM: params.walkingRangeM,
      candidateCount: params.candidateCount,
      maxAccuracyM: params.maxAccuracyM,
      maxFixAgeSeconds: params.maxFixAgeSeconds,
      speeds: params.speeds.toObject ? params.speeds.toObject() : params.speeds,
    },
    estimateNote: ESTIMATE_NOTE,
    flags: [],
    suggested: null,
    alternatives: [],
    closedLegs: [],
    skippedPoints: [],
    availablePoints: [],
  };

  // ── Stage 1 — reachability and availability (runs BEFORE the position is used) ──────────────
  const routes = await Route.find({ destinationId, isActive: true }).populate('steps.scheduleId');
  const displayName = destName || (routes[0] ? routes[0].destinationName : 'This destination');

  const advisories = await Advisory.find({ isActive: true, severity: 'Critical', expiresAt: { $gt: now } });
  const advisoryByRoute = new Map();
  for (const a of advisories) for (const id of a.affectedRouteIds || []) advisoryByRoute.set(String(id), `Advisory: ${a.title}`);
  const ctx = {
    travel: travelContext(input, now),
    advisoryByRoute,
    legSchedules: await loadLegSchedules(),
  };

  const closedByRoute = new Map(routes.map((r) => [String(r._id), closedLegsFor(r, ctx)]));
  const points = await StartingPoint.find({ status: 'active', geoJson: { $ne: null } });

  // Each starting point is judged on the routes composed from the road-network parts when they reach the
  // destination by land from there, otherwise on its stored routes (an island port's boat trip, say).
  const composedByPoint = new Map();
  const destinationDoc = await Destination.findById(destinationId).lean().catch(() => null);
  if (destinationDoc) {
    const composer = await prepareComposer();
    for (const point of points) {
      composedByPoint.set(String(point._id), await composeRoutes({ origin: point, destination: destinationDoc, travel: ctx.travel }, composer));
    }
  }

  const reachable = [];
  for (const point of points) {
    const matchers = originFilterForPoint(point).$in;
    const storedForPoint = routes.filter((r) => matchers.some((rx) => rx.test(r.originName)));
    const composedForPoint = composedByPoint.get(String(point._id)) || [];
    if (preferComposed(composedForPoint, storedForPoint.length)) {
      const pointRoutes = composedForPoint;
      const openRoutes = pointRoutes.filter((r) => r.isAvailable);
      reachable.push({
        point,
        routes: pointRoutes,
        openRoutes,
        closedLegs: dedupeLegs(pointRoutes.flatMap((r) => r.closedLegs.map((l) => ({ from: l.from, to: l.to, reason: l.reason })))),
        transfers: Math.min(...(openRoutes.length ? openRoutes : pointRoutes).map((r) => r.numberOfTransfers)),
      });
      continue;
    }
    const pointRoutes = storedForPoint;
    if (pointRoutes.length === 0) continue;
    const openRoutes = pointRoutes.filter((r) => closedByRoute.get(String(r._id)).length === 0);
    reachable.push({
      point,
      routes: pointRoutes,
      openRoutes,
      closedLegs: dedupeLegs(pointRoutes.flatMap((r) => closedByRoute.get(String(r._id)))),
      transfers: Math.min(...(openRoutes.length ? openRoutes : pointRoutes).map((r) => r.numberOfTransfers)),
    });
  }

  if (reachable.length === 0) {
    return { ...base, status: 'NO_SUPPORTED_ROUTE', message: `${displayName} has no supported public transport route yet.` };
  }
  const available = reachable.filter((c) => c.openRoutes.length > 0);
  if (available.length === 0) {
    const closedLegs = dedupeLegs(reachable.flatMap((c) => c.closedLegs));
    return {
      ...base,
      status: 'ROUTE_BLOCKED',
      message: `All routes to ${displayName} are currently unavailable.`,
      closedLegs,
      details: closedLegs.map(legText),
    };
  }

  // ── Stage 2 — position check ────────────────────────────────────────────────────────────────
  const hasPosition = [lat, lng].every((v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)));
  if (!hasPosition) {
    return {
      ...base,
      status: 'NO_POSITION',
      message: 'Location unavailable. Choose a starting point from the list or set your location manually.',
      availablePoints: available.map((c) => pointInfo(c.point)).sort(byNameThenMunicipality),
    };
  }
  if (!manualLocation) {
    const ageSeconds = timestamp ? (now.getTime() - new Date(timestamp).getTime()) / 1000 : null;
    const tooInaccurate = accuracy !== undefined && accuracy !== null && Number(accuracy) > params.maxAccuracyM;
    const tooOld = ageSeconds !== null && Number.isFinite(ageSeconds) && ageSeconds > params.maxFixAgeSeconds;
    if (tooInaccurate || tooOld) {
      return {
        ...base,
        status: 'REFRESH_LOCATION',
        message: 'Your location is not precise or recent enough. Refresh your location or set it manually.',
      };
    }
  }

  // ── Stage 3 — nearest-neighbour search ─────────────────────────────────────────────────────
  const origin = { lat: Number(lat), lng: Number(lng) };
  const withDistance = available.map((c) => ({
    ...c,
    straightM: haversineKm([origin.lng, origin.lat], c.point.geoJson.coordinates) * 1000,
  }));
  withDistance.sort((a, b) =>
    a.straightM - b.straightM || a.transfers - b.transfers || a.point.name.localeCompare(b.point.name));
  let candidates = withDistance.slice(0, params.candidateCount);

  const dests = candidates.map((c) => ({ lat: c.point.geoJson.coordinates[1], lng: c.point.geoJson.coordinates[0] }));
  const o = params.osrm || {};
  const [walkM, driveM] = await Promise.all([
    osrm.tableDistances({ baseUrl: o.walkingBaseUrl, profile: o.walkingProfile, origin, destinations: dests, timeoutMs: o.timeoutMs }),
    osrm.tableDistances({ baseUrl: o.drivingBaseUrl, profile: o.drivingProfile, origin, destinations: dests, timeoutMs: o.timeoutMs }),
  ]);
  const roadOk = Boolean(walkM && driveM);
  candidates = candidates.map((c, i) => ({
    ...c,
    walkM: roadOk ? walkM[i] : null,
    driveM: roadOk ? driveM[i] : null,
    // walking road distance inside W, driving road distance beyond it
    rankM: roadOk ? (c.straightM <= params.walkingRangeM ? walkM[i] : driveM[i]) : c.straightM,
  }));
  if (roadOk) {
    candidates.sort((a, b) => a.rankM - b.rankM || a.transfers - b.transfers || a.point.name.localeCompare(b.point.name));
  }

  // ── Stage 4 — suggestion ────────────────────────────────────────────────────────────────────
  const N = candidates[0];
  const flags = [];
  const messages = [];
  if (N.straightM > params.farThresholdM) {
    flags.push('FAR', 'ROADSIDE_WAITING');
    messages.push(`${N.point.name} is ${(N.straightM / 1000).toFixed(1)} km away; motorized access is advised.`);
    messages.push(ROADSIDE_MESSAGE);
  }
  // A nearer (straight-line) reachable point that was skipped because every route from it is closed.
  const skippedPoints = reachable
    .filter((c) => c.openRoutes.length === 0 &&
      haversineKm([origin.lng, origin.lat], c.point.geoJson.coordinates) * 1000 < N.straightM)
    .map((c) => ({ name: c.point.name, closedLegs: c.closedLegs, details: c.closedLegs.map(legText) }));
  if (skippedPoints.length > 0) {
    flags.push('LEG_CLOSED');
    messages.push('A shorter route is closed; an available route is shown instead.');
  }

  const shape = (c) => ({
    ...pointInfo(c.point),
    straightLineM: Math.round(c.straightM),
    walkingDistanceM: c.walkM === null ? null : Math.round(c.walkM),
    drivingDistanceM: c.driveM === null ? null : Math.round(c.driveM),
    distanceM: Math.round(c.rankM),
    distanceBasis: roadOk ? 'road' : 'straight-line',
    transfers: c.transfers,
    routeCount: c.openRoutes.length,
  });

  // ── Stage 5 — access options for the suggested point (the tourist chooses) ─────────────────
  const km = (m) => m / 1000;
  const minutes = (m, speed) => Math.max(1, Math.round((km(m) / speed) * 60));
  const accessOptions = [
    { mode: 'walking', distanceM: roadOk ? N.walkM : N.straightM, speedKmh: params.speeds.walking },
    { mode: 'sikad-sikad', distanceM: roadOk ? N.driveM : N.straightM, speedKmh: params.speeds.sikadSikad },
    { mode: 'motorcycle', distanceM: roadOk ? N.driveM : N.straightM, speedKmh: params.speeds.motorcycle },
  ].map((a) => ({
    mode: a.mode,
    distanceM: Math.round(a.distanceM),
    timeMinutes: minutes(a.distanceM, a.speedKmh),
    distanceBasis: roadOk ? 'road' : 'straight-line',
  }));

  return {
    ...base,
    status: 'OK',
    flags,
    messages,
    suggested: {
      ...shape(N),
      route: summarizeRoute(bestRoute(N.openRoutes)),
      accessOptions,
      roadsideTips: flags.includes('ROADSIDE_WAITING') ? ROADSIDE_TIPS : [],
    },
    alternatives: candidates.slice(1).map(shape),
    skippedPoints,
    distanceBasis: roadOk ? 'road' : 'straight-line',
  };
}

module.exports = { suggestStartingPoints, closedLegsFor, travelContext, ESTIMATE_NOTE };
