const { body } = require('express-validator');

exports.destinationValidation = [
  body('name').trim().notEmpty().withMessage('Destination name is required'),
  body('slug').trim().notEmpty().withMessage('Slug is required'),
  body('category')
    .notEmpty().withMessage('Category is required')
    .isIn(['Island', 'Beach', 'Falls', 'Forest', 'Historical', 'Others']).withMessage('Invalid category'),
  body('location.municipality').notEmpty().withMessage('Municipality is required'),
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
