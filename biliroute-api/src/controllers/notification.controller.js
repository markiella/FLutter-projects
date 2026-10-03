const Notification = require('../models/Notification');

// Every query is scoped to req.userId (from the verified JWT). No client-supplied user id is read
// anywhere, so one user can never see or change another user's notifications.

exports.getNotifications = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const filter = { recipientId: req.userId };
    if (req.query.unread === 'true') filter.readAt = null;
    if (req.query.category) filter.category = req.query.category;

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      Notification.countDocuments(filter),
      Notification.countDocuments({ recipientId: req.userId, readAt: null }),
    ]);

    res.status(200).json({ success: true, count: items.length, total, page, limit, unreadCount, data: items });
  } catch (error) {
    next(error);
  }
};

exports.getUnreadCount = async (req, res, next) => {
  try {
    const count = await Notification.countDocuments({ recipientId: req.userId, readAt: null });
    res.status(200).json({ success: true, data: { count } });
  } catch (error) {
    next(error);
  }
};

exports.markRead = async (req, res, next) => {
  try {
    // Owner-scoped lookup: someone else's id is indistinguishable from a missing one (404).
    const existing = await Notification.findOne({ _id: req.params.id, recipientId: req.userId });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    if (!existing.readAt) {
      // Conditional so a concurrent double-click keeps the first read time.
      await Notification.updateOne({ _id: existing._id, recipientId: req.userId, readAt: null }, { $set: { readAt: new Date() } });
    }
    const fresh = await Notification.findOne({ _id: existing._id, recipientId: req.userId });
    res.status(200).json({ success: true, data: fresh });
  } catch (error) {
    next(error);
  }
};

exports.markAllRead = async (req, res, next) => {
  try {
    const r = await Notification.updateMany({ recipientId: req.userId, readAt: null }, { $set: { readAt: new Date() } });
    res.status(200).json({ success: true, data: { updated: r.modifiedCount } });
  } catch (error) {
    next(error);
  }
};
