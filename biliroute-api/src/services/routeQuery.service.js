const RouteQuery = require('../models/RouteQuery');

/**
 * F15: logs one search for the thesis usage results. Called AFTER the underlying query already
 * ran — a logging failure must never turn a successful search into an error response, so this
 * never throws (mirrors notification.service.js's `safely` pattern).
 */
async function logRouteQuery({ destinationId, destinationName, originName, travelDate, transportType, userId = null }) {
  try {
    await RouteQuery.create({
      destinationId: destinationId || null,
      destinationName: destinationName || '',
      originName: originName || '',
      travelDate: travelDate ? new Date(travelDate) : null,
      transportType,
      userId: userId || null,
    });
  } catch (error) {
    console.error('⚠️ [routeQuery] Failed to log search:', error.message);
  }
}

module.exports = { logRouteQuery };
