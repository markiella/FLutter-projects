/**
 * Plain geometry helpers for the road network, on [longitude, latitude] pairs. The JS counterpart of the
 * measuring and snapping code in the app's `lib/core/services/offline_network.dart`, so the server and the
 * phone agree on distances and on where a pin meets the road.
 */

const EARTH_RADIUS_M = 6371000;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in metres between two [lng, lat] points. */
function distanceMeters([lng1, lat1], [lng2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Length of a line in metres. */
function lengthMeters(line) {
  let sum = 0;
  for (let i = 1; i < line.length; i += 1) sum += distanceMeters(line[i - 1], line[i]);
  return sum;
}

/** Where along a→b (0…1) the perpendicular from p lands, on a locally flat projection. */
function projectT(p, a, b) {
  const k = Math.cos(rad(p[1]));
  const ax = a[0] * k;
  const ay = a[1];
  const dx = b[0] * k - ax;
  const dy = b[1] - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return 0;
  const t = ((p[0] * k - ax) * dx + (p[1] - ay) * dy) / len2;
  return Math.max(0, Math.min(1, t));
}

/**
 * The closest spot to p on any of `lines`: `{ line, along, point, distance }` — which line (index), how many
 * metres along it, the spot itself, and how far p is from it. `null` when there are no lines.
 */
function nearestOnLines(lines, p) {
  let best = null;
  lines.forEach((line, li) => {
    let walked = 0;
    for (let i = 1; i < line.length; i += 1) {
      const a = line[i - 1];
      const b = line[i];
      const t = projectT(p, a, b);
      const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const d = distanceMeters(p, q);
      const seg = distanceMeters(a, b);
      if (!best || d < best.distance) best = { line: li, along: walked + seg * t, point: q, distance: d };
      walked += seg;
    }
  });
  return best;
}

/** True for a [lng, lat] pair inside the valid ranges. */
function isLngLat(pt) {
  return Array.isArray(pt) && pt.length === 2 &&
    typeof pt[0] === 'number' && typeof pt[1] === 'number' &&
    pt[0] >= -180 && pt[0] <= 180 && pt[1] >= -90 && pt[1] <= 90;
}

/** True for a line of at least two valid [lng, lat] pairs. */
function isLine(coordinates) {
  return Array.isArray(coordinates) && coordinates.length >= 2 && coordinates.every(isLngLat);
}

module.exports = { distanceMeters, lengthMeters, projectT, nearestOnLines, isLngLat, isLine };
