const Advisory = require('../models/Advisory');
const { logAudit } = require('../services/audit.service');

// Public tourist endpoint: ONLY active advisories where expiresAt > now
exports.getActiveAdvisories = async (req, res, next) => {
  try {
    const { category, severity, destinationId } = req.query;
    const query = {
      isActive: true,
      expiresAt: { $gt: new Date() }, // EXPIRED advisories excluded automatically
    };

    if (category) query.category = category;
    if (severity) query.severity = severity;
    if (destinationId) query.affectedDestinationIds = destinationId;

    const advisories = await Advisory.find(query)
      .populate('affectedDestinationIds')
      .populate('affectedRouteIds')
      .sort({ severity: -1, publishedAt: -1 });

    res.status(200).json({
      success: true,
      count: advisories.length,
      data: advisories,
    });
  } catch (error) {
    next(error);
  }
};

exports.getAdvisoryById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const advisory = await Advisory.findById(id)
      .populate('affectedDestinationIds')
      .populate('affectedRouteIds');

    if (!advisory) {
      return res.status(404).json({ success: false, message: 'Advisory not found' });
    }

    res.status(200).json({
      success: true,
      data: advisory,
    });
  } catch (error) {
    next(error);
  }
};

// Admin endpoint: all advisories including expired/inactive
exports.getAllAdvisoriesAdmin = async (req, res, next) => {
  try {
    const { isActive, severity } = req.query;
    const query = {};
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (severity) query.severity = severity;

    const advisories = await Advisory.find(query).sort({ publishedAt: -1 });

    res.status(200).json({
      success: true,
      count: advisories.length,
      data: advisories,
    });
  } catch (error) {
    next(error);
  }
};

exports.createAdvisory = async (req, res, next) => {
  try {
    const advisoryData = { ...req.body, createdBy: req.userId };
    const advisory = await Advisory.create(advisoryData);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'published_advisory',
      entityType: 'advisory',
      entityId: advisory._id,
      entityLabel: advisory.title,
      newValue: advisory.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Travel advisory published successfully',
      data: advisory,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateAdvisory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prevAdvisory = await Advisory.findById(id);

    if (!prevAdvisory) {
      return res.status(404).json({ success: false, message: 'Advisory not found' });
    }

    const updatedAdvisory = await Advisory.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'published_advisory',
      entityType: 'advisory',
      entityId: updatedAdvisory._id,
      entityLabel: updatedAdvisory.title,
      previousValue: prevAdvisory.toObject(),
      newValue: updatedAdvisory.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Advisory updated successfully',
      data: updatedAdvisory,
    });
  } catch (error) {
    next(error);
  }
};

exports.deactivateAdvisory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const advisory = await Advisory.findById(id);

    if (!advisory) {
      return res.status(404).json({ success: false, message: 'Advisory not found' });
    }

    advisory.isActive = false;
    await advisory.save();

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deactivated_advisory',
      entityType: 'advisory',
      entityId: advisory._id,
      entityLabel: advisory.title,
      newValue: { isActive: false },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Advisory deactivated successfully',
      data: advisory,
    });
  } catch (error) {
    next(error);
  }
};
