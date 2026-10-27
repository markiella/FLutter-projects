const StartingPoint = require('../models/StartingPoint');
const Route = require('../models/Route');
const { getAlgorithmParameters } = require('./algorithmParameters.service');

const EARTH_RADIUS_KM = 6371;

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Mongo `originName` filter for a starting point: its own name PLUS its municipality's name.
 * Routes are authored against a municipality's main anchor (e.g. "Biliran") while a tourist's
 * nearest starting point is often a terminal or waiting shed inside it (e.g. "Rotonda", a sub
 * terminal in Biliran) — without this, that tourist got "no published route" even though routes
 * for their municipality exist. An exact-name route still matches exactly as before.
 */
function originFilterForPoint(point) {
  const names = [point.name];
  if (point.municipality && point.municipality.trim().toLowerCase() !== point.name.trim().toLowerCase()) {
    names.push(point.municipality);
  }
  return { $in: names.map((n) => new RegExp(`^${escapeRegExp(n.trim())}$`, 'i')) };
}

/** Same filter from a bare origin name (looks the point up to find its municipality). */
async function originFilterForName(name) {
  const point = await StartingPoint.findOne({ name: new RegExp(`^${escapeRegExp(String(name).trim())}$`, 'i') });
  if (point) return originFilterForPoint(point);
  return new RegExp(`^${escapeRegExp(String(name).trim())}$`, 'i');
}

/** Great-circle distance in km between two [lng,lat] points. */
function haversineKm([lng1, lat1], [lng2, lat2]) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Resolves a live (lat, lng) to the nearest ACTIVE starting point that actually has coordinates.
 * Points with geoJson: null (e.g. Maripipi, pending real data) are never matched — not an error,
 * they simply aren't eligible candidates yet.
 *
 * When `destinationId` is given, candidates are first narrowed to starting points that actually
 * have a published, available Route to that destination — "nearest" otherwise ignored the
 * destination entirely and could resolve to a terminal with zero way to get where the tourist is
 * actually going. A starting point's reachability is checked via `Route.originName` matching that
 * point's own `name` exactly (case-insensitive), the same join `recommendRoutes` already relies on.
 *
 * Returns { point, distanceKm } for the nearest (reachable, if destinationId given) point within
 * maxDistanceKm, or null if nothing qualifies (never silently snaps to something far away or
 * unreachable — matches the Consolidated Spec §9 rule).
 */
async function findNearestStartingPoint(lat, lng, maxDistanceKm, destinationId = null) {
  // No cut-off given: the admin's Map starting-point radius (mapStopRadiusM) decides.
  if (maxDistanceKm === undefined || maxDistanceKm === null) maxDistanceKm = (await getAlgorithmParameters()).mapStopRadiusM / 1000;
  let candidates = await StartingPoint.find({ status: 'active', geoJson: { $ne: null } });
  if (candidates.length === 0) return null;

  if (destinationId) {
    const reachability = await Promise.all(
      candidates.map((point) =>
        Route.exists({
          originName: originFilterForPoint(point),
          destinationId,
          isActive: true,
          isAvailable: true,
        })
      )
    );
    candidates = candidates.filter((_, i) => Boolean(reachability[i]));
    if (candidates.length === 0) return null;
  }

  let nearest = null;
  let nearestDist = Infinity;
  for (const point of candidates) {
    const dist = haversineKm([lng, lat], point.geoJson.coordinates);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = point;
    }
  }

  if (!nearest || nearestDist > maxDistanceKm) return null;
  return { point: nearest, distanceKm: Math.round(nearestDist * 100) / 100 };
}

/**
 * Lists active starting points that actually have a published, available route to
 * `destinationId`, sorted nearest-first. Used for the F6 "no route from {start} to {destination}"
 * recovery flow: when the tourist's auto-suggested or manually-picked starting point turns out
 * to have no route to where they're going, this gives them real alternatives to choose from
 * instead of the app silently switching their starting point for them.
 *
 * No hard distance cutoff — Biliran's municipalities are all within a reasonable range of each
 * other, and a reachable-but-farther option is still useful information here (unlike
 * `findNearestStartingPoint`, whose job is a tight "this is right next to you" suggestion).
 */
async function findReachableStartingPoints(lat, lng, destinationId, { limit } = {}) {
  if (!limit) limit = (await getAlgorithmParameters()).candidateCount; // k, set by the admin
  const candidates = await StartingPoint.find({ status: 'active', geoJson: { $ne: null } });
  if (candidates.length === 0) return [];

  const reachability = await Promise.all(
    candidates.map((point) =>
      Route.exists({
        originName: originFilterForPoint(point),
        destinationId,
        isActive: true,
        isAvailable: true,
      })
    )
  );

  return candidates
    .filter((_, i) => Boolean(reachability[i]))
    .map((point) => ({
      point,
      distanceKm: Math.round(haversineKm([lng, lat], point.geoJson.coordinates) * 100) / 100,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

/**
 * Algorithm 1 (F6), step 1-3: the top [limit] active starting points by straight-line (Haversine)
 * distance alone — no destination filter, no cutoff. This is the candidate set the client then
 * either keeps in this order (offline) or reorders using real Mapbox walking distance (online)
 * before applying the 3km auto-suggest threshold itself.
 */
async function findNearestCandidates(lat, lng, { limit } = {}) {
  if (!limit) limit = (await getAlgorithmParameters()).candidateCount; // k, set by the admin
  const candidates = await StartingPoint.find({ status: 'active', geoJson: { $ne: null } });
  if (candidates.length === 0) return [];

  return candidates
    .map((point) => ({
      point,
      distanceKm: Math.round(haversineKm([lng, lat], point.geoJson.coordinates) * 100) / 100,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

module.exports = { originFilterForName, originFilterForPoint, findNearestStartingPoint, findReachableStartingPoints, findNearestCandidates, haversineKm };
