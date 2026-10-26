const { body } = require('express-validator');
const { CATEGORIES } = require('../models/EmergencyContact');
const { STATUSES, TARGET_TYPES } = require('../models/IssueReport');

exports.emergencyContactValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('category').optional().isIn(CATEGORIES).withMessage('Invalid category'),
  body('phone').optional({ nullable: true }).trim().matches(/^[0-9+()\-\s#*]*$/).withMessage('Phone may only contain digits, spaces and + ( ) - # *'),
  body('sortOrder').optional().isInt({ min: 0, max: 100000 }),
];

exports.emergencyContactUpdateValidation = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('category').optional().isIn(CATEGORIES).withMessage('Invalid category'),
  body('phone').optional({ nullable: true }).trim().matches(/^[0-9+()\-\s#*]*$/).withMessage('Phone may only contain digits, spaces and + ( ) - # *'),
  body('sortOrder').optional().isInt({ min: 0, max: 100000 }),
];

exports.faqValidation = [
  body('question').trim().notEmpty().withMessage('Question is required'),
  body('answer').trim().notEmpty().withMessage('Answer is required'),
  body('sortOrder').optional().isInt({ min: 0, max: 100000 }),
];

exports.faqUpdateValidation = [
  body('question').optional().trim().notEmpty().withMessage('Question cannot be empty'),
  body('answer').optional().trim().notEmpty().withMessage('Answer cannot be empty'),
  body('sortOrder').optional().isInt({ min: 0, max: 100000 }),
];

const { MODES } = require('../models/TravelGateway');

const gatewayStepRules = [
  body('steps.*.fromName').trim().notEmpty().withMessage('Each step needs a starting place'),
  body('steps.*.toName').trim().notEmpty().withMessage('Each step needs a destination'),
  body('steps.*.mode').optional().isIn(MODES).withMessage(`Mode must be one of: ${MODES.join(', ')}`),
  body('tips').optional().isArray().withMessage('tips must be a list'),
  body('sortOrder').optional().isInt({ min: 0, max: 100000 }),
  body('isActive').optional().isBoolean(),
];

exports.gatewayValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('steps').isArray({ min: 1 }).withMessage('Add at least one step'),
  ...gatewayStepRules,
];

exports.gatewayUpdateValidation = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('steps').optional().isArray({ min: 1 }).withMessage('Add at least one step'),
  ...gatewayStepRules,
];

exports.contentPageValidation = [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('body').optional().isString(),
  body('meta').optional().isObject().withMessage('meta must be an object'),
];

exports.issueReportValidation = [
  body('message').trim().isLength({ min: 10, max: 1000 }).withMessage('Please describe the problem (10–1000 characters)'),
  body('targetType').optional().isIn(TARGET_TYPES),
  body('targetId').optional({ nullable: true }).isMongoId().withMessage('Invalid targetId'),
];

exports.issueReportUpdateValidation = [
  body('status').optional().isIn(STATUSES),
  body('adminNote').optional().isString().isLength({ max: 500 }),
];

exports.changePasswordValidation = [
  body('currentPassword').notEmpty().withMessage('Current password is required'),
  body('newPassword')
    .notEmpty().withMessage('New password is required')
    .isLength({ min: 6 }).withMessage('New password must be at least 6 characters long'),
];

exports.deleteAccountValidation = [
  body('password').notEmpty().withMessage('Password is required to delete your account'),
];
