const { recommendRoutes, findRankedRoutes } = require('../services/recommendation.service');
const { logRouteQuery } = require('../services/routeQuery.service');
const { suggestStartingPoints } = require('../services/startingPointSuggestion.service');
const { getAlgorithmParameters } = require('../services/algorithmParameters.service');
const { buildJourneys } = require('../services/journey.service');

exports.queryRecommendations = async (req, res, next) => {
  try {
    const { originName, destinationId, preferenceProfile, passengers, fareBasis, departAt } = req.body;

    if (!originName || !destinationId) {
      return res.status(400).json({
        success: false,
        message: 'originName and destinationId are required fields',
      });
    }

    const scored = await recommendRoutes({
      originName,
      destinationId,
      preferenceProfile: preferenceProfile || 'recommended',
    });
    // Fares, times and labels for the chosen passengers, fare basis and departure; best weighted score first.
    const recommendations = (await buildJourneys(scored, { originName, passengers, fareBasis, departAt }))
      .sort((a, b) => b.recommendationScore - a.recommendationScore);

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
    const { originName, destinationId, travelDate, passengers, fareBasis, departAt } = req.query;

    if (!originName || !destinationId) {
      return res.status(400).json({
        success: false,
        message: 'originName and destinationId are required query parameters',
      });
    }

    const ranked = await findRankedRoutes({ originName, destinationId, travelDate });
    // Connecting ride from the chosen point (B-43), fares for the passengers and basis, times, computed labels (B-44).
    const routes = await buildJourneys(ranked, { originName, passengers, fareBasis, departAt });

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

/**
 * Starting-Point Suggestion Algorithm (thesis Algorithm 1). Every outcome — including
 * NO_SUPPORTED_ROUTE, ROUTE_BLOCKED, NO_POSITION and REFRESH_LOCATION — is a normal 200 response
 * with a `status`; only a missing destinationId is a client error.
 */
exports.suggestStartingPoint = async (req, res, next) => {
  try {
    const { destinationId } = req.body;
    if (!destinationId) {
      return res.status(400).json({ success: false, message: 'destinationId is required' });
    }
    const data = await suggestStartingPoints(req.body);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

/** Public: the tourist-facing thresholds, access speeds, texts, and the routing servers' base addresses the app calls
 *  itself (so a self-hosted server needs no app release). Never put credentials in those addresses. */
exports.getPublicParameters = async (req, res, next) => {
  try {
    const p = await getAlgorithmParameters();
    res.status(200).json({
      success: true,
      data: {
        farThresholdM: p.farThresholdM,
        walkingRangeM: p.walkingRangeM,
        maxRoadConnectorM: p.maxRoadConnectorM,
        roadsidePlaceM: p.roadsidePlaceM,
        roadsideDetourM: p.roadsideDetourM,
        maxRoadOffsetM: p.maxRoadOffsetM,
        outsideBiliranM: p.outsideBiliranM,
        mapStopRadiusM: p.mapStopRadiusM,
        candidateCount: p.candidateCount,
        maxAccuracyM: p.maxAccuracyM,
        maxFixAgeSeconds: p.maxFixAgeSeconds,
        transferBufferMinutes: p.transferBufferMinutes,
        boatTransferBufferMinutes: p.boatTransferBufferMinutes,
        inTownRideMode: p.inTownRideMode,
        speeds: p.speeds,
        roadsideMessage: p.roadsideMessage,
        roadsideTips: p.roadsideTips,
        estimateNote: p.estimateNote,
        osrm: {
          walkingBaseUrl: p.osrm.walkingBaseUrl,
          walkingProfile: p.osrm.walkingProfile,
          drivingBaseUrl: p.osrm.drivingBaseUrl,
          drivingProfile: p.osrm.drivingProfile,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};
