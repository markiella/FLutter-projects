const Route = require('../models/Route');
const RecommendationSettings = require('../models/RecommendationSettings');
const Advisory = require('../models/Advisory');
const { originFilterForName } = require('./startingPoint.service');
// Registers these schemas with Mongoose so `findRankedRoutes`'s `.populate('steps.providerId')`/
// `.populate('steps.scheduleId')` can resolve them regardless of what else happened to load them
// first — populate throws MissingSchemaError otherwise, and relying on another module's require
// order to register them first is fragile (confirmed: a test importing only this service, with no
// other file requiring these models, hit exactly that error before this was added).
require('../models/TransportProvider');
require('../models/TransportSchedule');

/**
 * Route Recommendation Engine
 * Evaluates feasible candidate routes using hard constraint filtering
 * and weighted preference scoring.
 */
/** A composed route with the one method (`toObject`) the scoring code calls on a stored one. */
const asDocument = (route) => ({
  ...route,
  toObject() {
    const { toObject: _toObject, ...rest } = this;
    return { ...rest };
  },
});

const recommendRoutes = async ({ originName, destinationId, preferenceProfile = 'recommended' }) => {
  // 1. Fetch active candidate routes
  const routes = await Route.find({
    originName: await originFilterForName(originName),
    destinationId,
    isActive: true,
  }).populate('activeAdvisoryIds');

  // Routes the logic composes from the road-network parts answer when they reach the destination by land
  // (see routeCandidates.service.js); otherwise the stored routes do.
  const { composedRoutes, preferComposed } = require('./routeCandidates.service');
  const composed = await composedRoutes({ originName, destinationId });
  const candidates = preferComposed(composed, routes.length) ? composed.map(asDocument) : routes;

  if (!candidates || candidates.length === 0) {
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

  const feasibleRoutes = candidates.filter((r) => {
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

function manilaWeekday(date) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Asia/Manila' }).format(date);
}

function manilaMonth(date) {
  return parseInt(
    new Intl.DateTimeFormat('en-US', { month: 'numeric', timeZone: 'Asia/Manila' }).format(date),
    10
  );
}

/**
 * Returns every feasible route for (originName, destinationId), ranked with NO scoring/weights —
 * just the deterministic rule: shortest total time first, ties broken by lower fare, then fewer
 * transfers. The first element is "the best route"; the rest are the alternatives the tourist can
 * expand via "Show alternatives" — same list, no separate query. Returns `[]` when nothing is
 * feasible (never null/undefined — a caller can always safely check `.length`).
 *
 * `travelDate` (defaults to today, Asia/Manila) additionally excludes any route whose steps
 * include a fixed schedule that doesn't run that day — a seasonal schedule outside its months, or
 * a weekly schedule whose `operatingDays` doesn't include that weekday. Steps with no `scheduleId`
 * (on-demand modes like habal-habal/tricycle) are never excluded by this check.
 *
 * Each step's `providerId`/`scheduleId` come back as plain ids, not the populated documents —
 * `providerVerified`/`providerContactNumber` are the only provider fields surfaced, and the
 * contact number is included only when the provider has recorded consent to share it.
 */
const findRankedRoutes = async ({ originName, destinationId, travelDate }) => {
  const date = travelDate ? new Date(travelDate) : new Date();

  const routes = await Route.find({
    originName: await originFilterForName(originName),
    destinationId,
    isActive: true,
  })
    .populate('activeAdvisoryIds')
    .populate('steps.providerId')
    .populate('steps.scheduleId');

  // Composed when the logic reaches the destination by land, else the stored routes (see routeCandidates).
  const { composedRoutes, preferComposed } = require('./routeCandidates.service');
  const composed = await composedRoutes({ originName, destinationId, travelDate });
  if (preferComposed(composed, (routes || []).length)) {
    return composed
      .filter((r) => r.isAvailable)
      .sort((a, b) =>
        a.totalDurationMinutes - b.totalDurationMinutes ||
        a.totalFarePHP - b.totalFarePHP ||
        a.numberOfTransfers - b.numberOfTransfers);
  }

  if (!routes || routes.length === 0) {
    return [];
  }

  const activeAdvisories = await Advisory.find({
    isActive: true,
    expiresAt: { $gt: new Date() },
  });

  const criticalAdvisoryRouteIds = new Set(
    activeAdvisories
      .filter((a) => a.severity === 'Critical')
      .flatMap((a) => a.affectedRouteIds.map((id) => id.toString()))
  );

  const weekday = manilaWeekday(date);
  const month = manilaMonth(date);

  const routeRunsOnDate = (route) =>
    route.steps.every((step) => {
      const schedule = step.scheduleId;
      if (!schedule) return true; // on-demand mode — unaffected by the date
      if (
        schedule.isSeasonalOnly &&
        Array.isArray(schedule.seasonalMonths) &&
        !schedule.seasonalMonths.includes(month)
      ) {
        return false;
      }
      return schedule.operatingDays.includes(weekday);
    });

  const feasibleRoutes = routes.filter((r) => {
    if (criticalAdvisoryRouteIds.has(r._id.toString())) return false;
    if (!r.isAvailable) return false;
    return routeRunsOnDate(r);
  });

  if (feasibleRoutes.length === 0) {
    return [];
  }

  feasibleRoutes.sort((a, b) => {
    if (a.totalDurationMinutes !== b.totalDurationMinutes) {
      return a.totalDurationMinutes - b.totalDurationMinutes;
    }
    if (a.totalFarePHP !== b.totalFarePHP) {
      return a.totalFarePHP - b.totalFarePHP;
    }
    return a.numberOfTransfers - b.numberOfTransfers;
  });

  return feasibleRoutes.map((route) => {
    const obj = route.toObject();
    obj.fareIsVariable = route.steps.some((s) => s.fareIsNegotiable);
    obj.steps = obj.steps.map((step, i) => {
      const provider = route.steps[i].providerId;
      const schedule = route.steps[i].scheduleId;
      return {
        ...step,
        providerId: provider ? provider._id : null,
        providerVerified: provider ? provider.verificationStatus === 'verified' : false,
        providerContactNumber: provider && provider.contactConsent ? provider.contactNumber : null,
        scheduleId: schedule ? schedule._id : null,
        scheduleDepartureTimes: schedule ? schedule.departureTimes : null,
        scheduleOperatingDays: schedule ? schedule.operatingDays : null,
      };
    });
    return obj;
  });
};

module.exports = { recommendRoutes, findRankedRoutes, manilaWeekday, manilaMonth };
