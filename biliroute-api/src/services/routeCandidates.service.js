const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { composeRoutes, prepareComposer, preferComposed } = require('./routeComposer.service');
const { travelContext } = require('./startingPointSuggestion.service');

/**
 * Where a route query gets its candidates: the routes the logic composes from the road-network parts, or the
 * stored routes. A trip is composed when the parts reach the destination by land; a trip that needs a boat
 * keeps using its stored routes (their boats, fares and providers are the system's own) and is composed only
 * when no stored route exists. Nothing is lost: wherever the logic cannot reach, the stored routes answer.
 */

const escape = (s) => String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The composed routes from the starting point named `originName` to the destination, or `[]`. */
async function composedRoutes({ originName, destinationId, travelDate, travelTime, context = null }) {
  const [origin, destination] = await Promise.all([
    StartingPoint.findOne({ name: new RegExp(`^${escape(originName)}$`, 'i'), geoJson: { $ne: null } }).lean(),
    Destination.findById(destinationId).lean().catch(() => null),
  ]);
  if (!origin || !destination) return [];
  const travel = travelContext({ travelDate, travelTime }, new Date());
  return composeRoutes({ origin, destination, travel }, context);
}

module.exports = { composedRoutes, preferComposed, prepareComposer, travelContext };
