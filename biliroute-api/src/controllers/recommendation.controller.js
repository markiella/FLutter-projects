const { recommendRoutes, findRankedRoutes } = require('../services/recommendation.service');
const { logRouteQuery } = require('../services/routeQuery.service');

exports.queryRecommendations = async (req, res, next) => {
  try {
    const { originName, destinationId, preferenceProfile } = req.body;

    if (!originName || !destinationId) {
      return res.status(400).json({
        success: false,
        message: 'originName and destinationId are required fields',
      });
    }

    const recommendations = await recommendRoutes({
      originName,
      destinationId,
      preferenceProfile: preferenceProfile || 'recommended',
    });

    res.status(200).json({
      success: true,
      count: recommendations.length,
      preferenceProfile: preferenceProfile || 'recommended',
      data: recommendations,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * No-preference "just the ranked routes, no scoring" endpoint — see `findRankedRoutes`'s doc
 * comment. `data` is always an array (empty when nothing is feasible, never null) — the first
 * entry is the best route (F9), the rest are the alternatives (F10), same single query.
 * `travelDate` (optional, ISO date string) defaults to today in Asia/Manila.
 */
exports.getRankedRoutes = async (req, res, next) => {
  try {
    const { originName, destinationId, travelDate } = req.query;

    if (!originName || !destinationId) {
      return res.status(400).json({
        success: false,
        message: 'originName and destinationId are required query parameters',
      });
    }

    const routes = await findRankedRoutes({ originName, destinationId, travelDate });

    // F15 — usage logging. Fire-and-forget by design (never throws, never blocks the response);
    // the exact tourist GPS position is never part of this — only the already-resolved origin
    // name, same as what the query itself used.
    await logRouteQuery({
      destinationId,
      destinationName: routes[0] ? routes[0].destinationName : '',
      originName,
      travelDate,
      transportType: 'commute',
      userId: req.userId || null,
    });

    res.status(200).json({
      success: true,
      count: routes.length,
      data: routes,
    });
  } catch (error) {
    next(error);
  }
};
