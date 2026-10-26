const Event = require('../models/Event');
const { logAudit } = require('../services/audit.service');

// Public tourist endpoint: only active events that haven't finished yet (endDate when present,
// startDate otherwise), soonest first.
exports.getUpcomingEvents = async (req, res, next) => {
  try {
    const now = new Date();
    const events = await Event.find({
      isActive: true,
      $or: [
        { endDate: { $ne: null, $gte: now } },
        { endDate: null, startDate: { $gte: now } },
      ],
    }).sort({ startDate: 1 });

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
    });
  } catch (error) {
    next(error);
  }
};

// Admin endpoint: every event regardless of date/active state.
exports.getAllEventsAdmin = async (req, res, next) => {
  try {
    const { isActive, category } = req.query;
    const query = {};
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (category) query.category = category;

    const events = await Event.find(query).sort({ startDate: -1 });

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
    });
  } catch (error) {
    next(error);
  }
};

exports.createEvent = async (req, res, next) => {
  try {
    const event = await Event.create({ ...req.body, createdBy: req.userId });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_event',
      entityType: 'event',
      entityId: event._id,
      entityLabel: event.title,
      newValue: event.toObject(),
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Event created successfully',
      data: event,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const prevEvent = await Event.findById(id);
    if (!prevEvent) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const updatedEvent = await Event.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'edited_event',
      entityType: 'event',
      entityId: updatedEvent._id,
      entityLabel: updatedEvent.title,
      previousValue: prevEvent.toObject(),
      newValue: updatedEvent.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Event updated successfully',
      data: updatedEvent,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const event = await Event.findByIdAndDelete(id);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deleted_event',
      entityType: 'event',
      entityId: event._id,
      entityLabel: event.title,
      previousValue: event.toObject(),
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: 'Event deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
