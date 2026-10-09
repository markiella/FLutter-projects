const express = require('express');
const router = express.Router();
const startingPointController = require('../controllers/startingPoint.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const {
  createStartingPointValidation,
  updateStartingPointValidation,
} = require('../validators/startingPoint.validator');

// Public tourist endpoints
router.get('/', startingPointController.getActiveStartingPoints);
router.get('/nearest', startingPointController.getNearestStartingPoint);
router.get('/reachable', startingPointController.getReachableStartingPoints);
router.get('/candidates', startingPointController.getNearestCandidates);

// Admin-only endpoints (full CRUD)
router.get('/admin/all', protect, restrictTo('admin'), startingPointController.getAllStartingPointsAdmin);
router.post('/', protect, restrictTo('admin'), createStartingPointValidation, validate, startingPointController.createStartingPoint);
router.patch('/:id', protect, restrictTo('admin'), updateStartingPointValidation, validate, startingPointController.updateStartingPoint);
router.patch('/:id/deactivate', protect, restrictTo('admin'), startingPointController.deactivateStartingPoint);

module.exports = router;
