const AuditLog = require('../models/AuditLog');
const RecommendationSettings = require('../models/RecommendationSettings');
const Destination = require('../models/Destination');
const Route = require('../models/Route');
const TransportProvider = require('../models/TransportProvider');
const FieldSurvey = require('../models/FieldSurvey');
const Advisory = require('../models/Advisory');
const User = require('../models/User');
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
