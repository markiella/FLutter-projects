const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { getAlgorithmParameters } = require('./algorithmParameters.service');
const { distanceMeters, lengthMeters, nearestOnLines } = require('./networkGeometry');

/**
 * Checks the stored road network the way the GeoJSON kit's `geo.mjs validate` does, plus the question the
 * admin cares about most: which published destinations the logic can NOT reach yet. Returns
 * `{ errors, warnings, stats, uncoveredDestinations }`; an error means the network gives wrong results,
 * a warning means "look at this".
 */

const JOIN_METERS = 30; // legs that should meet must end this close
const JUNCTION_OFF_ROAD_METERS = 60;
const norm = (s) => String(s || '').trim().toLowerCase();

async function validateNetwork() {
  const [legs, junctions, params] = await Promise.all([
    NetworkLeg.find({ isActive: true }).lean(),
    NetworkJunction.find({ isActive: true }).lean(),
    getAlgorithmParameters(),
  ]);
  const errors = [];
  const warnings = [];
  const err = (legId, message) => errors.push({ legId, message });
  const warn = (legId, message) => warnings.push({ legId, message });

  const main = legs.filter((l) => l.kind === 'main');
  const mainLines = main.map((l) => l.geometry.coordinates);
  if (main.length === 0) err(null, 'There is no main-road leg, so nothing can be reached by road.');

  for (const leg of legs) {
    const line = leg.geometry.coordinates;
    const real = lengthMeters(line);
    if (real > 0 && Math.abs(real - leg.distanceMeters) / real > 0.01) {
      warn(leg.legId, `Stored distance ${leg.distanceMeters} m differs from its line (${Math.round(real)} m); saving the leg recomputes it.`);
    }
  }

  // Main-road legs should join up: each end touches another main leg.
  main.forEach((leg) => {
    const line = leg.geometry.coordinates;
    [['start', line[0]], ['end', line[line.length - 1]]].forEach(([which, point]) => {
      const others = mainLines.filter((_, i) => main[i].legId !== leg.legId);
      const near = nearestOnLines(others, point);
      if (!near || near.distance > JOIN_METERS) {
        warn(leg.legId, `The ${which} of this main-road leg does not meet another main-road leg (${near ? Math.round(near.distance) : '—'} m away).`);
      }
    });
  });

  // Spurs and trails must start on the main road, or on the end of another spur/trail.
  const branchEnds = legs
    .filter((l) => l.kind === 'spur' || l.kind === 'trail')
    .map((l) => ({ legId: l.legId, point: l.geometry.coordinates[l.geometry.coordinates.length - 1] }));
  const destinations = await Destination.find({ publicationStatus: 'published' }).select('name listingType location geoJson').lean();
  const destinationByName = new Map(destinations.map((d) => [norm(d.name), d]));
  const points = await StartingPoint.find().select('name geoJson').lean();
  const placeNames = new Set([...points.map((p) => norm(p.name)), ...junctions.map((j) => norm(j.name))]);
  // Places a spur may start from besides the main road: a junction, a starting point (a port on another
  // island, say) or a boat landing / trailhead.
  const anchors = [
    ...points.filter((p) => p.geoJson?.coordinates).map((p) => p.geoJson.coordinates),
    ...junctions.map((j) => j.location.coordinates),
  ];

  for (const leg of legs.filter((l) => l.kind === 'spur' || l.kind === 'trail')) {
    const line = leg.geometry.coordinates;
    const onRoad = nearestOnLines(mainLines, line[0]);
    const afterBranch = branchEnds.some((b) => b.legId !== leg.legId && distanceMeters(b.point, line[0]) <= JOIN_METERS);
    const atAnchor = anchors.some((a) => distanceMeters(a, line[0]) <= JOIN_METERS);
    if ((!onRoad || onRoad.distance > JOIN_METERS) && !afterBranch && !atAnchor) {
      err(leg.legId, `Starts ${onRoad ? Math.round(onRoad.distance) : '—'} m from the main road and not at a junction, a starting point or the end of another spur or trail.`);
    }
    const destination = destinationByName.get(norm(leg.toName));
    if (!destination) {
      warn(leg.legId, `Leads to "${leg.toName}", which is not a published destination (check the spelling).`);
    } else if (destination.geoJson?.coordinates) {
      const gap = distanceMeters(line[line.length - 1], destination.geoJson.coordinates);
      if (gap > JOIN_METERS) warn(leg.legId, `Ends ${Math.round(gap)} m short of the "${destination.name}" pin.`);
    }
    if (leg.kind === 'spur' && !placeNames.has(norm(leg.fromName))) {
      warn(leg.legId, `Starts at "${leg.fromName}", which is not a junction or starting point.`);
    }
  }

  // Junctions belong on the main road.
  for (const junction of junctions.filter((j) => j.kind === 'junction')) {
    const near = nearestOnLines(mainLines, junction.location.coordinates);
    if (!near || near.distance > JUNCTION_OFF_ROAD_METERS) {
      warn(junction.junctionId, `Junction "${junction.name}" is ${near ? Math.round(near.distance) : '—'} m from the main road.`);
    }
  }

  // Sea legs should join places that exist.
  for (const leg of legs.filter((l) => l.kind === 'sea')) {
    for (const name of [leg.fromName, leg.toName]) {
      if (!placeNames.has(norm(name)) && !destinationByName.has(norm(name))) {
        warn(leg.legId, `Sea leg joins "${name}", which is not a starting point, junction or destination.`);
      }
    }
  }

  // Which published destinations can the logic reach? Via a spur/trail/sea leg that ends at it, or by
  // snapping to the main road when it is within `maxRoadConnectorM` of it.
  const reachedByLeg = new Set(legs.filter((l) => ['spur', 'trail', 'sea'].includes(l.kind)).map((l) => norm(l.toName)));
  const uncoveredDestinations = [];
  let withoutCoordinates = 0;
  for (const d of destinations) {
    if (!d.geoJson?.coordinates) { withoutCoordinates += 1; continue; }
    if (reachedByLeg.has(norm(d.name))) continue;
    const near = nearestOnLines(mainLines, d.geoJson.coordinates);
    const away = near ? Math.round(near.distance) : null;
    if (away === null || away > params.maxRoadConnectorM) {
      uncoveredDestinations.push({
        name: d.name,
        listingType: d.listingType,
        municipality: d.location?.municipality ?? '',
        distanceToRoadM: away,
        reason: away === null
          ? 'There is no main road to measure from.'
          : `${away} m from the main road (limit ${params.maxRoadConnectorM} m): draw a spur or a sea leg to it.`,
      });
    }
  }

  return {
    errors,
    warnings,
    stats: {
      legs: legs.length,
      mainLegs: main.length,
      junctions: junctions.length,
      destinationsChecked: destinations.length - withoutCoordinates,
      destinationsWithoutCoordinates: withoutCoordinates,
      destinationsReachable: destinations.length - withoutCoordinates - uncoveredDestinations.length,
      maxRoadConnectorM: params.maxRoadConnectorM,
    },
    uncoveredDestinations,
  };
}

module.exports = { validateNetwork };
