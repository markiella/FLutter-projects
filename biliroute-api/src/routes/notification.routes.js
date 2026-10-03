const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notification.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const { listNotificationsValidation, notificationIdValidation } = require('../validators/notification.validator');

// Admin and stakeholder accounts only (tourists have no notification feed). `protect` still rejects
// suspended accounts, so a suspended stakeholder cannot read notifications until reactivated.
router.use(protect, restrictTo('admin', 'stakeholder'));

router.get('/', listNotificationsValidation, validate, notificationController.getNotifications);
router.get('/unread-count', notificationController.getUnreadCount);
// Registered before '/:id/read' so 'read-all' is never parsed as an id.
router.patch('/read-all', notificationController.markAllRead);
router.patch('/:id/read', notificationIdValidation, validate, notificationController.markRead);

module.exports = router;
