const { body } = require('express-validator');

const dateOrderCheck = (value, { req }) => {
  if (!value) return true;
  const start = req.body.startDate ? new Date(req.body.startDate) : null;
  const end = new Date(value);
  if (start && end < start) throw new Error('endDate cannot be before startDate');
  return true;
};

exports.createEventValidation = [
  body('title').trim().notEmpty().withMessage('Event title is required'),
  body('startDate').notEmpty().withMessage('Start date is required').isISO8601().withMessage('startDate must be a valid date'),
  body('endDate').optional({ nullable: true }).isISO8601().withMessage('endDate must be a valid date').custom(dateOrderCheck),
  body('category').optional().isIn(['Festival', 'Cultural', 'Sports', 'Religious', 'Tourism', 'Other']),
];

exports.updateEventValidation = [
  body('title').optional().trim().notEmpty().withMessage('Event title cannot be empty'),
  body('startDate').optional().isISO8601().withMessage('startDate must be a valid date'),
  body('endDate').optional({ nullable: true }).isISO8601().withMessage('endDate must be a valid date').custom(dateOrderCheck),
  body('category').optional().isIn(['Festival', 'Cultural', 'Sports', 'Religious', 'Tourism', 'Other']),
];
