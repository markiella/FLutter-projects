const express = require('express');
const router = express.Router();
const advisoryController = require('../controllers/advisory.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// Public tourist endpoints (active & non-expired advisories only)
router.get('/', advisoryController.getActiveAdvisories);
router.get('/:id', advisoryController.getAdvisoryById);

// Admin-only endpoints
router.get('/admin/all', protect, restrictTo('admin'), advisoryController.getAllAdvisoriesAdmin);
router.post('/', protect, restrictTo('admin'), advisoryController.createAdvisory);
router.patch('/:id', protect, restrictTo('admin'), advisoryController.updateAdvisory);
router.patch('/:id/deactivate', protect, restrictTo('admin'), advisoryController.deactivateAdvisory);

module.exports = router;
