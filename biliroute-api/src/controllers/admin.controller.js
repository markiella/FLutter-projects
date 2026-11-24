const AuditLog = require('../models/AuditLog');
const RecommendationSettings = require('../models/RecommendationSettings');
const { getAlgorithmParameters } = require('../services/algorithmParameters.service');
const Destination = require('../models/Destination');
const Route = require('../models/Route');
const TransportProvider = require('../models/TransportProvider');
const FieldSurvey = require('../models/FieldSurvey');
const Advisory = require('../models/Advisory');
const User = require('../models/User');
const Review = require('../models/Review');
const RouteQuery = require('../models/RouteQuery');
const { logAudit } = require('../services/audit.service');

exports.getAuditLogs = async (req, res, next) => {
  try {
    const { action, entityType, limit = 50, page = 1 } = req.query;
    const query = {};

    if (action) query.action = action;
    if (entityType) query.entityType = entityType;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const logs = await AuditLog.find(query)
      .populate('actorId', 'fullName email role')
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await AuditLog.countDocuments(query);

    res.status(200).json({
      success: true,
      count: logs.length,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      data: logs,
    });
  } catch (error) {
    next(error);
  }
};

exports.getRecommendationSettings = async (req, res, next) => {
  try {
    const settings = await RecommendationSettings.find().sort({ profileKey: 1 });
    res.status(200).json({
      success: true,
      count: settings.length,
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateRecommendationSettings = async (req, res, next) => {
  try {
    const { profileKey } = req.params;
    const { weights, description, isActive } = req.body;

    const setting = await RecommendationSettings.findOne({ profileKey });
    if (!setting) {
      return res.status(404).json({
        success: false,
        message: `Recommendation profile '${profileKey}' not found`,
      });
    }

    if (weights) {
      const { cost, time, transfers, scheduleAvailability } = weights;
      const total = (cost || 0) + (time || 0) + (transfers || 0) + (scheduleAvailability || 0);

      if (total !== 100) {
        return res.status(400).json({
          success: false,
          message: `Recommendation weights MUST total exactly 100. Provided sum: ${total}`,
        });
      }
      setting.weights = weights;
    }

    if (description !== undefined) setting.description = description;
    if (isActive !== undefined) setting.isActive = isActive;
    setting.lastModifiedBy = req.userId;

    await setting.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'modified_recommendation_weights',
      entityType: 'settings',
      entityId: setting._id,
      entityLabel: setting.profileLabel,
      newValue: setting.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: `Recommendation profile '${setting.profileLabel}' updated successfully`,
      data: setting,
    });
  } catch (error) {
    next(error);
  }
};

exports.getAdminStats = async (req, res, next) => {
  try {
    const [
      destinationsCount,
      publishedDestinationsCount,
      fieldVerifiedCount,
      routesCount,
      providersCount,
      pendingSurveysCount,
      activeAdvisoriesCount,
      touristsCount,
    ] = await Promise.all([
      Destination.countDocuments(),
      Destination.countDocuments({ publicationStatus: 'published' }),
      Destination.countDocuments({ isFieldVerified: true }),
      Route.countDocuments({ isActive: true }),
      TransportProvider.countDocuments({ verificationStatus: 'verified' }),
      FieldSurvey.countDocuments({ verificationStatus: 'pending' }),
      Advisory.countDocuments({ isActive: true, expiresAt: { $gt: new Date() } }),
      User.countDocuments({ role: 'tourist' }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        destinations: { total: destinationsCount, published: publishedDestinationsCount, fieldVerified: fieldVerifiedCount },
        routes: { active: routesCount },
        providers: { verified: providersCount },
        fieldSurveys: { pendingReview: pendingSurveysCount },
        advisories: { active: activeAdvisoriesCount },
        users: { tourists: touristsCount },
      },
    });
  } catch (error) {
    next(error);
  }
};

// Real aggregates only — every number below is computed straight off the live collections at
// request time, nothing precomputed/cached/estimated. Printable report for the Dashboard's
// "Full Analytics" section (F-dashboard addendum).
exports.getAdminAnalytics = async (req, res, next) => {
  try {
    const [
      destinationsByMunicipality,
      destinationsByCategory,
      routesByType,
      transportModeUsage,
      advisoriesBySeverity,
      usersByRole,
      providersByVerification,
      reviewSummary,
      queriesByTransportType,
      queriesLast7Days,
    ] = await Promise.all([
      Destination.aggregate([
        { $group: { _id: '$location.municipality', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Destination.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Route.aggregate([
        { $group: { _id: '$routeType', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Route.aggregate([
        { $unwind: '$transportModes' },
        { $group: { _id: '$transportModes', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Advisory.aggregate([
        { $group: { _id: '$severity', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      User.aggregate([
        { $group: { _id: '$role', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      TransportProvider.aggregate([
        { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Review.aggregate([
        { $match: { status: 'visible' } },
        { $group: { _id: null, totalReviews: { $sum: 1 }, averageRating: { $avg: '$rating' } } },
      ]),
      RouteQuery.aggregate([
        { $group: { _id: '$transportType', count: { $sum: 1 } } },
      ]),
      RouteQuery.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const toCounts = (rows) => rows.map((r) => ({ label: r._id || 'Unspecified', count: r.count }));

    res.status(200).json({
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        destinationsByMunicipality: toCounts(destinationsByMunicipality),
        destinationsByCategory: toCounts(destinationsByCategory),
        routesByType: toCounts(routesByType),
        transportModeUsage: toCounts(transportModeUsage),
        advisoriesBySeverity: toCounts(advisoriesBySeverity),
        usersByRole: toCounts(usersByRole),
        providersByVerification: toCounts(providersByVerification),
        reviews: {
          totalReviews: reviewSummary[0]?.totalReviews || 0,
          averageRating: reviewSummary[0]?.averageRating ? Math.round(reviewSummary[0].averageRating * 10) / 10 : 0,
        },
        queriesByTransportType: toCounts(queriesByTransportType),
        queriesLast7Days: queriesLast7Days.map((r) => ({ date: r._id, count: r.count })),
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Where the system still holds placeholders, drafts or gaps that tourists would see (read-only). */
exports.getDataHealth = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await require('../services/dataHealth.service').dataHealth() });
  } catch (error) {
    next(error);
  }
};

exports.getAlgorithmParameters = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await getAlgorithmParameters() });
  } catch (error) {
    next(error);
  }
};

const PARAM_FIELDS = ['farThresholdM', 'walkingRangeM', 'candidateCount', 'maxAccuracyM', 'maxFixAgeSeconds', 'maxRoadConnectorM', 'roadsidePlaceM', 'roadsideDetourM', 'maxRoadOffsetM', 'outsideBiliranM', 'mapStopRadiusM', 'transferBufferMinutes', 'boatTransferBufferMinutes'];
const SPEED_FIELDS = ['bus', 'van', 'multicab', 'tricycle', 'habalHabal', 'walking', 'sikadSikad', 'motorcycle'];
const OSRM_FIELDS = ['walkingBaseUrl', 'walkingProfile', 'drivingBaseUrl', 'drivingProfile', 'timeoutMs'];

exports.updateAlgorithmParameters = async (req, res, next) => {
  try {
    const doc = await getAlgorithmParameters();
    const body = req.body || {};
    const before = doc.toObject();

    for (const f of PARAM_FIELDS) {
      if (body[f] === undefined) continue;
      const n = Number(body[f]);
      const zeroOk = f === 'transferBufferMinutes' || f === 'boatTransferBufferMinutes'; // 0 = no wait between rides
      if (!Number.isFinite(n) || n < 0 || (n === 0 && !zeroOk)) {
        return res.status(400).json({ success: false, message: `${f} must be a positive number${zeroOk ? ' or 0' : ''}` });
      }
      doc[f] = n;
    }
    if (body.speeds) {
      for (const f of SPEED_FIELDS) {
        if (body.speeds[f] === undefined) continue;
        const n = Number(body.speeds[f]);
        if (!Number.isFinite(n) || n <= 0) {
          return res.status(400).json({ success: false, message: `speeds.${f} must be a positive number` });
        }
        doc.speeds[f] = n;
      }
    }
    if (body.inTownRideMode !== undefined) {
      if (!['Tricycle', 'Multicab'].includes(body.inTownRideMode)) {
        return res.status(400).json({ success: false, message: 'inTownRideMode must be Tricycle or Multicab' });
      }
      doc.inTownRideMode = body.inTownRideMode;
    }
    let seaSwitchChanged = false;
    if (body.composeSeaTrips !== undefined) {
      if (typeof body.composeSeaTrips !== 'boolean') {
        return res.status(400).json({ success: false, message: 'composeSeaTrips must be true or false' });
      }
      seaSwitchChanged = Boolean(doc.composeSeaTrips) !== body.composeSeaTrips;
      doc.composeSeaTrips = body.composeSeaTrips;
    }
    if (body.osrm) {
      for (const f of OSRM_FIELDS) {
        if (body.osrm[f] !== undefined) doc.osrm[f] = f === 'timeoutMs' ? Number(body.osrm[f]) : String(body.osrm[f]).trim();
      }
    }
    for (const f of ['roadsideMessage', 'estimateNote']) {
      if (body[f] === undefined) continue;
      const text = String(body[f]).trim();
      if (!text || text.length > 500) {
        return res.status(400).json({ success: false, message: `${f} must be 1 to 500 characters` });
      }
      doc[f] = text;
    }
    if (body.roadsideTips !== undefined) {
      if (!Array.isArray(body.roadsideTips) || body.roadsideTips.length > 10) {
        return res.status(400).json({ success: false, message: 'roadsideTips must be a list of at most 10 tips' });
      }
      const tips = body.roadsideTips.map((t) => String(t).trim()).filter(Boolean);
      if (tips.some((t) => t.length > 200)) {
        return res.status(400).json({ success: false, message: 'each roadside tip must be at most 200 characters' });
      }
      doc.roadsideTips = tips;
    }
    doc.lastModifiedBy = req.userId;
    await doc.save();
    // The network the app downloads depends on the switch: a new version makes phones fetch it again.
    if (seaSwitchChanged) await require('../models/NetworkSettings').bump();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'modified_algorithm_parameters',
      entityType: 'settings',
      entityId: doc._id,
      entityLabel: 'Starting-point algorithm parameters',
      previousValue: before,
      newValue: doc.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({ success: true, data: doc });
  } catch (error) {
    next(error);
  }
};
