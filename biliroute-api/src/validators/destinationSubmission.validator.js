const { body } = require('express-validator');
const { ALL_CATEGORIES } = require('../constants/destinationCategories');

// Fields a stakeholder may propose. Deliberately excludes verificationStatus,
// publicationStatus, verification, isFieldVerified, rating and slug — those
// stay admin-only. All optional here (partial-update semantics); the
// controller strips anything not in this whitelist regardless of validation.
exports.submitDestinationSubmissionValidation = [
  body('submissionType')
    .notEmpty().withMessage('submissionType is required')
    .isIn(['create', 'edit']).withMessage("submissionType must be 'create' or 'edit'"),
  body('destinationId').optional().trim(),
  body('proposedData').isObject().withMessage('proposedData is required'),
  body('proposedData.category')
    .optional()
    .isIn(ALL_CATEGORIES).withMessage('Invalid category'),
  body('proposedData.geoJson.coordinates')
    .optional()
    .isArray({ min: 2, max: 2 }).withMessage('geoJson.coordinates must be [longitude, latitude]')
    .custom((coords) => {
      const [lng, lat] = coords;
      if (typeof lng !== 'number' || typeof lat !== 'number') {
        throw new Error('Coordinates must be numeric');
      }
      if (lng < -180 || lng > 180) throw new Error('Longitude must be between -180 and 180');
      if (lat < -90 || lat > 90) throw new Error('Latitude must be between -90 and 90');
      return true;
    }),
  body('proposedData.fees.entrance').optional().isNumeric().withMessage('Entrance fee must be a number'),
  body('proposedData.fees.environmental').optional().isNumeric().withMessage('Environmental fee must be a number'),
];

exports.resubmitDestinationSubmissionValidation = [
  body('proposedData').isObject().withMessage('proposedData is required'),
];

exports.rejectSubmissionValidation = [
  body('reviewNotes').trim().notEmpty().withMessage('A rejection reason (reviewNotes) is required'),
];

exports.approveSubmissionValidation = [
  body('reviewNotes').optional().trim(),
];
