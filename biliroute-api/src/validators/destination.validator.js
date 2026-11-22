const { body } = require('express-validator');
const { LISTING_TYPES, CATEGORY_BY_LISTING_TYPE, ALL_CATEGORIES } = require('../constants/destinationCategories');
const { ISLANDS } = require('../constants/islands');

const categoryMatchesListingType = (value, { req }) => {
  const listingType = req.body.listingType || 'Go';
  const allowed = CATEGORY_BY_LISTING_TYPE[listingType] || [];
  if (!allowed.includes(value)) {
    throw new Error(`Category "${value}" is not valid for listingType "${listingType}". Allowed: ${allowed.join(', ')}`);
  }
  return true;
};

exports.destinationValidation = [
  body('name').trim().notEmpty().withMessage('Destination name is required'),
  body('slug').trim().notEmpty().withMessage('Slug is required'),
  body('listingType').optional().isIn(LISTING_TYPES).withMessage(`listingType must be one of: ${LISTING_TYPES.join(', ')}`),
  body('category')
    .notEmpty().withMessage('Category is required')
    .isIn(ALL_CATEGORIES).withMessage('Invalid category')
    .custom(categoryMatchesListingType),
  body('location.municipality').notEmpty().withMessage('Municipality is required'),
  body('island').optional({ nullable: true }).isIn(ISLANDS).withMessage(`island must be one of: ${ISLANDS.join(', ')}`),
  body('geoJson.coordinates')
    .isArray({ min: 2, max: 2 }).withMessage('geoJson.coordinates must be an array of 2 numbers [longitude, latitude]')
    .custom((coords) => {
      const [lng, lat] = coords;
      if (typeof lng !== 'number' || typeof lat !== 'number') {
        throw new Error('Coordinates must be numeric numbers');
      }
      if (lng < -180 || lng > 180) {
        throw new Error('Longitude must be between -180 and 180');
      }
      if (lat < -90 || lat > 90) {
        throw new Error('Latitude must be between -90 and 90');
      }
      return true;
    }),
  body('fees.entrance').optional().isNumeric().withMessage('Entrance fee must be a number'),
  body('fees.environmental').optional().isNumeric().withMessage('Environmental fee must be a number'),
];

// PATCH /destinations/:id — previously had no validator at all. All fields optional; the category↔
// listingType cross-check only runs when category is actually present in this request (a PATCH that
// changes only, say, the gallery shouldn't need to resend category/listingType) — the model's own
// pre('findOneAndUpdate') hook is the authoritative check for partial payloads either way.
exports.updateDestinationValidation = [
  body('name').optional().trim().notEmpty().withMessage('Destination name cannot be empty'),
  body('slug').optional().trim().notEmpty().withMessage('Slug cannot be empty'),
  body('listingType').optional().isIn(LISTING_TYPES).withMessage(`listingType must be one of: ${LISTING_TYPES.join(', ')}`),
  body('category')
    .optional()
    .isIn(ALL_CATEGORIES).withMessage('Invalid category')
    .custom(categoryMatchesListingType),
  body('location.municipality').optional().notEmpty().withMessage('Municipality cannot be empty'),
  body('island').optional({ nullable: true }).isIn(ISLANDS).withMessage(`island must be one of: ${ISLANDS.join(', ')}`),
  body('geoJson.coordinates')
    .optional()
    .isArray({ min: 2, max: 2 }).withMessage('geoJson.coordinates must be an array of 2 numbers [longitude, latitude]')
    .custom((coords) => {
      const [lng, lat] = coords;
      if (typeof lng !== 'number' || typeof lat !== 'number') {
        throw new Error('Coordinates must be numeric numbers');
      }
      if (lng < -180 || lng > 180) {
        throw new Error('Longitude must be between -180 and 180');
      }
      if (lat < -90 || lat > 90) {
        throw new Error('Latitude must be between -90 and 90');
      }
      return true;
    }),
  body('fees.entrance').optional().isNumeric().withMessage('Entrance fee must be a number'),
  body('fees.environmental').optional().isNumeric().withMessage('Environmental fee must be a number'),
];
