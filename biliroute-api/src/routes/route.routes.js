const express = require('express');
const router = express.Router();
const routeController = require('../controllers/route.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// Public endpoints
router.get('/', routeController.getRoutes);
router.get('/:id', routeController.getRouteById);

// Admin-only endpoints
router.post('/', protect, restrictTo('admin'), routeController.createRoute);
router.patch('/:id', protect, restrictTo('admin'), routeController.updateRoute);
router.patch('/:id/deactivate', protect, restrictTo('admin'), routeController.deactivateRoute);
router.delete('/:id', protect, restrictTo('admin'), routeController.deleteRoute);

module.exports = router;
