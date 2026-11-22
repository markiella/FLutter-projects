const { body } = require('express-validator');
const { BILIRAN_MUNICIPALITIES } = require('../constants/municipalities');
const { ISLANDS } = require('../constants/islands');

const TYPES = ['Main Terminal', 'Sub Terminal', 'Waiting Shed', 'Port'];

exports.createStartingPointValidation = [
  body('name').trim().notEmpty().withMessage('Starting point name is required'),
  body('municipality').trim().notEmpty().withMessage('Municipality is required')
    .isIn(BILIRAN_MUNICIPALITIES).withMessage(`Municipality must be one of: ${BILIRAN_MUNICIPALITIES.join(', ')}`),
  body('type').optional({ nullable: true }).isIn(TYPES)
    .withMessage(`type must be one of: ${TYPES.join(', ')}`),
  body('island').optional({ nullable: true }).isIn(ISLANDS).withMessage(`island must be one of: ${ISLANDS.join(', ')}`),
  body('geoJson')
    .optional({ nullable: true })
    .custom((v) => {
      if (v === null) return true;
      if (!v || !Array.isArray(v.coordinates)) {
        throw new Error('geoJson must be { type: "Point", coordinates: [lng, lat] } or null');
      }
      const [lng, lat] = v.coordinates;
      if (typeof lng !== 'number' || typeof lat !== 'number') {
        throw new Error('Coordinates must be numeric');
      }
      if (lng < -180 || lng > 180) throw new Error('Longitude must be between -180 and 180');
      if (lat < -90 || lat > 90) throw new Error('Latitude must be between -90 and 90');
      return true;
    }),
];

exports.updateStartingPointValidation = [
  body('name').optional().trim().notEmpty().withMessage('Starting point name cannot be empty'),
  body('municipality').optional().trim().notEmpty().withMessage('Municipality cannot be empty')
    .isIn(BILIRAN_MUNICIPALITIES).withMessage(`Municipality must be one of: ${BILIRAN_MUNICIPALITIES.join(', ')}`),
  body('type').optional({ nullable: true }).isIn(TYPES)
    .withMessage(`type must be one of: ${TYPES.join(', ')}`),
  body('island').optional({ nullable: true }).isIn(ISLANDS).withMessage(`island must be one of: ${ISLANDS.join(', ')}`),
  body('geoJson')
    .optional({ nullable: true })
    .custom((v) => {
      if (v === null) return true;
      if (!v || !Array.isArray(v.coordinates)) {
        throw new Error('geoJson must be { type: "Point", coordinates: [lng, lat] } or null');
      }
      const [lng, lat] = v.coordinates;
      if (typeof lng !== 'number' || typeof lat !== 'number') {
        throw new Error('Coordinates must be numeric');
      }
      if (lng < -180 || lng > 180) throw new Error('Longitude must be between -180 and 180');
      if (lat < -90 || lat > 90) throw new Error('Latitude must be between -90 and 90');
      return true;
    }),
];

exports.nearestStartingPointValidation = [];
