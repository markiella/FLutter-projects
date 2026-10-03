const { param, query } = require('express-validator');
const { NOTIFICATION_CATEGORIES } = require('../models/Notification');

exports.listNotificationsValidation = [
  query('unread').optional().isIn(['true', 'false']).withMessage("unread must be 'true' or 'false'"),
  query('category').optional().isIn(NOTIFICATION_CATEGORIES).withMessage(`category must be one of: ${NOTIFICATION_CATEGORIES.join(', ')}`),
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be between 1 and 50'),
];

exports.notificationIdValidation = [
  param('id').isMongoId().withMessage('Invalid notification id'),
];
