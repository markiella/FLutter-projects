const { body } = require('express-validator');

exports.createStakeholderValidation = [
  body('fullName')
    .trim()
    .notEmpty().withMessage('Full name is required')
    .isLength({ min: 3, max: 50 }).withMessage('Full name must be 3–50 characters')
    // Unicode letters (accents such as ñ/é), spaces, hyphens, apostrophes and periods (initials such as "A.", "Jr.").
    // Still rejects digits, commas and symbols. Tourist registration (auth.validator.js) is deliberately unchanged.
    .matches(/^[\p{L}\p{M}][\p{L}\p{M}\s'’.\-]*$/u).withMessage('Full name may only contain letters, spaces, hyphens, apostrophes and periods (e.g. "Mark Kenneth A. Nacua")'),
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please provide a valid email address'),
  body('phoneNumber').optional().trim(),
];

exports.assignDestinationValidation = [
  body('destinationId').trim().notEmpty().withMessage('destinationId is required'),
];
