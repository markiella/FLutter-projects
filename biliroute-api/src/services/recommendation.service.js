const Route = require('../models/Route');
const RecommendationSettings = require('../models/RecommendationSettings');
const Advisory = require('../models/Advisory');

/**
 * Route Recommendation Engine
 * Evaluates feasible candidate routes using hard constraint filtering
 * and weighted preference scoring.
 */
const recommendRoutes = async ({ originName, destinationId, preferenceProfile = 'recommended' }) => {
  // 1. Fetch active candidate routes
  const routes = await Route.find({
    originName: new RegExp(`^${originName}$`, 'i'),
    destinationId,
    isActive: true,
  }).populate('activeAdvisoryIds');

  if (!routes || routes.length === 0) {
    return [];
  }

  // 2. Hard constraint validation — remove routes with Critical active advisories
  const activeAdvisories = await Advisory.find({
    isActive: true,
    expiresAt: { $gt: new Date() },
  });

  const criticalAdvisoryRouteIds = new Set(
    activeAdvisories
      .filter((a) => a.severity === 'Critical')
      .flatMap((a) => a.affectedRouteIds.map((id) => id.toString()))
  );

  const feasibleRoutes = routes.filter((r) => {
    if (criticalAdvisoryRouteIds.has(r._id.toString())) {
      return false;
    }
    return r.isAvailable;
  });

  if (feasibleRoutes.length === 0) {
    return [];
  }

  // 3. Fetch recommendation settings weights for the profile
  let settings = await RecommendationSettings.findOne({
    profileKey: preferenceProfile,
    isActive: true,
  });

  if (!settings) {
    // Fallback to default 'recommended' profile weights
    settings = {
      weights: { cost: 30, time: 30, transfers: 25, scheduleAvailability: 15 },
    };
  }

  const { cost: wCost, time: wTime, transfers: wTransfers, scheduleAvailability: wSchedule } = settings.weights;

  // 4. Min/Max ranges for normalization
  const fares = feasibleRoutes.map((r) => r.totalFarePHP);
  const durations = feasibleRoutes.map((r) => r.totalDurationMinutes);
  const transfers = feasibleRoutes.map((r) => r.numberOfTransfers);

  const minFare = Math.min(...fares);
  const maxFare = Math.max(...fares);
  const minDur = Math.min(...durations);
  const maxDur = Math.max(...durations);
  const minTrans = Math.min(...transfers);
  const maxTrans = Math.max(...transfers);

  const normalizeMinBest = (val, min, max) => {
    if (max === min) return 100;
    return 100 - ((val - min) / (max - min)) * 100;
  };

  // 5. Score each route
  const scoredRoutes = feasibleRoutes.map((route) => {
    const costScore = normalizeMinBest(route.totalFarePHP, minFare, maxFare);
    const timeScore = normalizeMinBest(route.totalDurationMinutes, minDur, maxDur);
    const transferScore = normalizeMinBest(route.numberOfTransfers, minTrans, maxTrans);
    const scheduleScore = route.isAvailable ? 100 : 50;

    const totalScore =
      (costScore * wCost +
        timeScore * wTime +
        transferScore * wTransfers +
        scheduleScore * wSchedule) /
      100;

    const routeObj = route.toObject();
    routeObj.recommendationScore = Math.round(totalScore * 10) / 10;
    routeObj.scoreBreakdown = {
      costScore: Math.round(costScore),
      timeScore: Math.round(timeScore),
      transferScore: Math.round(transferScore),
      scheduleScore,
    };

    return routeObj;
  });

  // 6. Rank routes descending by totalScore
  scoredRoutes.sort((a, b) => b.recommendationScore - a.recommendationScore);

  return scoredRoutes;
};

module.exports = { recommendRoutes };
