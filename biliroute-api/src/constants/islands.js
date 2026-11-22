/**
 * The islands BiliRoute's places stand on, and how a place's island is worked out when nobody has set it.
 *
 * A boat is needed only between two different islands. Each smaller island is a circle measured from the island's
 * own centre (not from a port): a point inside the circle is on that island. Everything else in Biliran Province is
 * the mainland. Centres and radii were read off the map (OpenStreetMap coastlines); the radius covers the whole island
 * with a margin and stays well clear of the mainland coast (see backfillIslands.js, which prints every record's
 * distance to each centre).
 */
const MAINLAND = 'Biliran Mainland';

/** Checked in this order; the first circle that contains the point wins. */
const ISLAND_ZONES = [
  // Sambawan islets, west of Maripipi. 7.97 km from Maripipi's centre, so the two circles never touch.
  { island: 'Sambawan', center: { lng: 124.264, lat: 11.766 }, radiusKm: 2.0 },
  // Higatangan, west of Naval (≈ 4 km long north–south). 12.6 km from Naval Port.
  { island: 'Higatangan', center: { lng: 124.276, lat: 11.570 }, radiusKm: 3.0 },
  // Maripipi, north-west of Kawayan (≈ 7 km across; Ol-og on its west coast is 3.8 km from the centre).
  // 12.2 km from Kawayan Port, the nearest mainland pier.
  { island: 'Maripipi', center: { lng: 124.333, lat: 11.790 }, radiusKm: 5.0 },
];

const ISLANDS = [MAINLAND, ...ISLAND_ZONES.map((z) => z.island)];

/**
 * The island of a town proper, by town (municipality) name. A municipality can also govern smaller islands —
 * Higatangan belongs to Naval, Sambawan to Maripipi — but a route or a place named after the town means the town
 * itself, so "Naval" is the mainland.
 */
const TOWN_ISLAND = {
  naval: MAINLAND,
  almeria: MAINLAND,
  biliran: MAINLAND,
  cabucgayan: MAINLAND,
  caibiran: MAINLAND,
  culaba: MAINLAND,
  kawayan: MAINLAND,
  maripipi: 'Maripipi',
};

function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The island of the town proper named `name`, or null when it is not a Biliran town. */
function islandForTown(name) {
  if (!name) return null;
  return TOWN_ISLAND[String(name).trim().toLowerCase()] || null;
}

/** Distance in km from [lng, lat] to each island centre, e.g. { Sambawan: 8.1, Higatangan: 23.4, Maripipi: 3.8 }. */
function distancesToCenters(coordinates) {
  const [lng, lat] = coordinates;
  const out = {};
  for (const z of ISLAND_ZONES) out[z.island] = haversineKm({ lng, lat }, z.center);
  return out;
}

/** The island containing the GeoJSON position [lng, lat], or null when there is no usable position. */
function islandAt(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const [lng, lat] = coordinates.map(Number);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  for (const z of ISLAND_ZONES) {
    if (haversineKm({ lng, lat }, z.center) <= z.radiusKm) return z.island;
  }
  return MAINLAND;
}

/**
 * A place's island when it has not been set: from its coordinates when it has them, else from its town.
 * Returns { island, reason }; island is null only when neither is known.
 */
function islandFor(coordinates, municipality) {
  const fromPosition = islandAt(coordinates);
  if (fromPosition) {
    const zone = ISLAND_ZONES.find((z) => z.island === fromPosition);
    return { island: fromPosition, reason: zone ? `inside the ${zone.island} circle (${zone.radiusKm} km)` : 'outside every island circle' };
  }
  const fromTown = islandForTown(municipality);
  if (fromTown) return { island: fromTown, reason: `no coordinates; town ${municipality}` };
  return { island: null, reason: 'no coordinates and no known town' };
}

module.exports = { MAINLAND, ISLANDS, ISLAND_ZONES, TOWN_ISLAND, islandFor, islandAt, islandForTown, distancesToCenters, haversineKm };
