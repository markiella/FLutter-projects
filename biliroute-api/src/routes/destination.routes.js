const express = require('express');
const router = express.Router();
const destController = require('../controllers/destination.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const { destinationValidation, updateDestinationValidation } = require('../validators/destination.validator');

// Public tourist endpoints
router.get('/', destController.getPublishedDestinations);
router.get('/nearby', destController.getNearbyDestinations);
router.get('/category/:category', destController.getDestinationsByCategory);
router.get('/:id/sea-crossing', destController.getSeaCrossingInfo);
router.get('/:slug', destController.getDestinationBySlug);

// Admin-only endpoints
router.get('/admin/all', protect, restrictTo('admin'), destController.getAllDestinationsAdmin);
router.post('/', protect, restrictTo('admin'), destinationValidation, validate, destController.createDestination);
router.patch('/:id', protect, restrictTo('admin'), updateDestinationValidation, validate, destController.updateDestination);
router.patch('/:id/publish', protect, restrictTo('admin'), destController.publishDestination);
router.patch('/:id/archive', protect, restrictTo('admin'), destController.archiveDestination);
router.delete('/:id', protect, restrictTo('admin'), destController.deleteDestination);

module.exports = router;
