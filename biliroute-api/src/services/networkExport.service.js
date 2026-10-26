const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const NetworkSettings = require('../models/NetworkSettings');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { getAlgorithmParameters } = require('./algorithmParameters.service');
const { legsForSwitch } = require('./networkGraph.service');

/**
 * The stored road network in the shape of the GeoJSON kit's `points.geojson` + `legs.geojson`, which is what
 * the app's road logic (`OfflineNetwork.fromGeoJson`) builds from. The app saves it on the phone, so trips can
 * still be completed with no signal, and asks again only when the network version has moved.
 */

const legFare = (leg) => (leg.fare.negotiable ? 'Negotiable' : String(leg.fare.amount ?? 0));
const legTime = (leg) => {
  const { minMin, maxMin } = leg.travelTime;
  return minMin === maxMin ? String(minMin) : `${minMin}–${maxMin}`;
};

async function buildNetworkPayload() {
  const [version, allLegs, junctions, startingPoints, destinations, params] = await Promise.all([
    NetworkSettings.current(),
    NetworkLeg.find({ isActive: true }).lean(),
    NetworkJunction.find({ isActive: true }).lean(),
    StartingPoint.find({ status: 'active', geoJson: { $ne: null } }).lean(),
    Destination.find({ publicationStatus: 'published' }).select('name category location geoJson').lean(),
    getAlgorithmParameters(),
  ]);
  // Same parts the server composes with (Phase 4 switch).
  const legs = legsForSwitch(allLegs, Boolean(params.composeSeaTrips));

  const point = (properties, coordinates) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
  const features = [
    ...startingPoints.map((p) => point(
      { id: String(p._id), kind: 'starting point', name: p.name, municipality: p.municipality, type: p.type || null, active: true },
      p.geoJson.coordinates)),
    ...junctions.map((j) => point(
      { id: j.junctionId, kind: j.kind, name: j.name, municipality: j.municipality, barangay: j.barangay, serves: j.serves.join(', ') },
      j.location.coordinates)),
    ...destinations.filter((d) => d.geoJson && d.geoJson.coordinates).map((d) => point(
      { id: String(d._id), kind: 'destination', name: d.name, municipality: d.location && d.location.municipality, category: d.category },
      d.geoJson.coordinates)),
  ];

  return {
    version,
    points: { type: 'FeatureCollection', features },
    legs: {
      type: 'FeatureCollection',
      features: legs.map((leg) => ({
        type: 'Feature',
        properties: {
          legId: leg.legId,
          from: leg.fromName,
          to: leg.toName,
          transportMode: leg.mode,
          modes: leg.modes,
          fare: legFare(leg),
          travelTimeMin: legTime(leg),
          distanceMeters: leg.distanceMeters,
          constraint: leg.constraint,
          needsReview: leg.needsReview,
          bidirectional: leg.bidirectional,
          // The app names the junction where a trip leaves the main road after the spur's starting place.
          junction: leg.kind === 'spur' ? leg.fromName : undefined,
          note: leg.note || undefined,
        },
        geometry: { type: 'LineString', coordinates: leg.geometry.coordinates },
      })),
    },
  };
}

module.exports = { buildNetworkPayload };
