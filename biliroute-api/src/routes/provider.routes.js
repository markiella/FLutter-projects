const express = require('express');
const router = express.Router();
const providerController = require('../controllers/provider.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// Public tourist endpoints (verified providers only)
router.get('/', providerController.getVerifiedProviders);
router.get('/:id', providerController.getProviderById);

// Admin-only endpoints (all providers, CRUD)
router.get('/admin/all', protect, restrictTo('admin'), providerController.getAllProvidersAdmin);
router.post('/', protect, restrictTo('admin'), providerController.createProvider);
router.patch('/:id', protect, restrictTo('admin'), providerController.updateProvider);
router.patch('/:id/verify', protect, restrictTo('admin'), providerController.verifyProvider);

module.exports = router;
