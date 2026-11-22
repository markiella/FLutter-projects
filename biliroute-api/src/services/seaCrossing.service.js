const Destination = require('../models/Destination');
const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');
const { MAINLAND, islandFor, islandAt, islandForTown } = require('../constants/islands');
// populate() below needs these schemas registered.
require('../models/TransportProvider');
require('../models/TransportSchedule');

const SEA_MODES = ['Boat', 'Boat Charter', 'Ferry'];
const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A stored island, else the one worked out from the coordinates or the town (src/constants/islands.js). */
function islandOfPlace(doc, municipality) {
  if (doc.island) return doc.island;
  const coords = doc.geoJson && Array.isArray(doc.geoJson.coordinates) ? doc.geoJson.coordinates : null;
  return islandFor(coords, municipality).island;
}

/**
 * The island the tourist is on, or null when it is not known (no GPS, no starting point) — it is never guessed.
 *  - startingPointId: that point's island.
 *  - lat/lng: the island circle containing the position; on the mainland side, the island of the nearest active
 *    starting point (so a tourist on Higatangan, whose ports are inactive, is still on Higatangan).
 */
async function touristIsland({ lat, lng, startingPointId } = {}) {
  if (startingPointId) {
    const point = await StartingPoint.findById(startingPointId).lean().catch(() => null);
    return point ? islandOfPlace(point, point.municipality) : null;
  }
  const hasPosition = [lat, lng].every((v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)));
  if (!hasPosition) return null;
  const position = [Number(lng), Number(lat)];
  const zone = islandAt(position);
  if (zone && zone !== MAINLAND) return zone;
  const nearest = await StartingPoint.findOne({
    status: 'active',
    geoJson: { $near: { $geometry: { type: 'Point', coordinates: position } } },
  }).lean().catch(() => null);
  return nearest ? islandOfPlace(nearest, nearest.municipality) : zone;
}

/**
 * The island a stored route starts on, from its `originName`: a starting point of that name, else a town proper
 * ("Naval" is the mainland even though Higatangan belongs to Naval). Null when the name is unknown.
 */
async function originIsland(originName, cache) {
  const key = String(originName || '').trim().toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const point = await StartingPoint.findOne({ name: new RegExp(`^${escapeRegExp(String(originName).trim())}$`, 'i') }).lean();
  const island = point ? islandOfPlace(point, point.municipality) : islandForTown(originName);
  cache.set(key, island);
  return island;
}

/**
 * Whether the tourist needs a boat to reach the destination, and which boat legs.
 * needsBoat = the tourist's island differs from the destination's; with no known origin, the destination is off the
 * mainland. The legs come only from the fastest route that starts on the tourist's island (the mainland when the
 * origin is unknown).
 */
async function seaCrossingFor(destinationId, origin = {}) {
  const destination = await Destination.findById(destinationId).select('name island geoJson location').lean();
  if (!destination) return null;
  const destinationIsland = islandOfPlace(destination, destination.location && destination.location.municipality);
  const fromIsland = await touristIsland(origin);
  const needsBoat = fromIsland ? fromIsland !== destinationIsland : destinationIsland !== MAINLAND;
  const base = { requiresSeaCrossing: needsBoat, needsBoat, touristIsland: fromIsland, destinationIsland };
  if (!needsBoat) return { ...base, portName: null, legs: [] };

  const routes = await Route.find({ destinationId, isActive: true, isAvailable: true, hasSeaTravel: true })
    .sort({ totalDurationMinutes: 1 })
    .populate('steps.providerId')
    .populate('steps.scheduleId');
  const startIsland = fromIsland || MAINLAND;
  const cache = new Map();
  let route = null;
  for (const r of routes) {
    if ((await originIsland(r.originName, cache)) === startIsland) { route = r; break; }
  }
  const seaSteps = route ? route.steps.filter((s) => SEA_MODES.includes(s.transportMode)) : [];
  const legs = seaSteps.map((s) => {
    const provider = s.providerId;
    const schedule = s.scheduleId;
    return {
      fromName: s.fromName,
      toName: s.toName,
      transportMode: s.transportMode,
      farePHP: s.farePHP,
      fareIsNegotiable: s.fareIsNegotiable,
      durationMinutes: s.durationMinutes,
      providerName: s.providerName,
      providerVerified: provider ? provider.verificationStatus === 'verified' : false,
      providerContactNumber: provider && provider.contactConsent ? provider.contactNumber : null,
      scheduleDepartureTimes: schedule ? schedule.departureTimes : null,
      scheduleOperatingDays: schedule ? schedule.operatingDays : null,
    };
  });
  return { ...base, portName: legs.length ? legs[0].fromName : null, legs };
}

module.exports = { seaCrossingFor, touristIsland, originIsland, SEA_MODES };
