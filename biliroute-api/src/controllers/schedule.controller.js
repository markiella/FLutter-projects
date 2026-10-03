const TransportSchedule = require('../models/TransportSchedule');
const { logAudit } = require('../services/audit.service');

exports.getSchedules = async (req, res, next) => {
  try {
    const { routeId, providerId } = req.query;
    const query = { isAvailable: true };

    if (routeId) query.routeId = routeId;
    if (providerId) query.providerId = providerId;

    const schedules = await TransportSchedule.find(query)
      .populate('providerId')
      .populate('routeId');

    res.status(200).json({
      success: true,
      count: schedules.length,
      data: schedules,
    });
  } catch (error) {
    next(error);
  }
};

exports.createSchedule = async (req, res, next) => {
  try {
    const schedule = await TransportSchedule.create(req.body);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_schedule',
      entityType: 'schedule',
      entityId: schedule._id,
      entityLabel: `Step ${schedule.routeStepSequence} Schedule`,
      newValue: schedule.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Transport schedule created successfully',
      data: schedule,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateSchedule = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prevSchedule = await TransportSchedule.findById(id);

    if (!prevSchedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found' });
    }

    const updatedSchedule = await TransportSchedule.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'modified_schedule',
      entityType: 'schedule',
      entityId: updatedSchedule._id,
      entityLabel: `Schedule ${id}`,
      previousValue: prevSchedule.toObject(),
      newValue: updatedSchedule.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Transport schedule updated successfully',
      data: updatedSchedule,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteSchedule = async (req, res, next) => {
  try {
    const { id } = req.params;
    const schedule = await TransportSchedule.findByIdAndDelete(id);

    if (!schedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found' });
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deleted_schedule',
      entityType: 'schedule',
      entityId: schedule._id,
      entityLabel: `Schedule ${id}`,
      previousValue: schedule.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Schedule deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
