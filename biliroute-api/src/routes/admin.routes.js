const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const stakeholderAdminController = require('../controllers/stakeholderAdmin.controller');
const fareRuleController = require('../controllers/fareRule.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const { createStakeholderValidation, assignDestinationValidation } = require('../validators/stakeholder.validator');

// All admin routes require JWT authentication and admin role
router.use(protect, restrictTo('admin'));

router.get('/stats', adminController.getAdminStats);
router.get('/analytics', adminController.getAdminAnalytics);
router.get('/audit-logs', adminController.getAuditLogs);
router.get('/data-health', adminController.getDataHealth);

router.get('/recommendation-settings', adminController.getRecommendationSettings);
router.patch('/recommendation-settings/:profileKey', adminController.updateRecommendationSettings);
router.get('/fare-rules', fareRuleController.listFareRules);
router.post('/fare-rules', fareRuleController.createFareRule);
router.post('/fare-rules/import', fareRuleController.importFareRules);
router.get('/fare-rules/imports', fareRuleController.listFareImports);
router.post('/fare-rules/imports/:id/undo', fareRuleController.undoFareImport);
router.get('/fare-rules/:id', fareRuleController.getFareRule);
router.patch('/fare-rules/:id', fareRuleController.updateFareRule);
router.delete('/fare-rules/:id', fareRuleController.deleteFareRule);
router.get('/algorithm-parameters', adminController.getAlgorithmParameters);
router.patch('/algorithm-parameters', adminController.updateAlgorithmParameters);

// ─── Stakeholder account management (Phase 4A) ────────────────────────────
router.post('/stakeholders', createStakeholderValidation, validate, stakeholderAdminController.createStakeholder);
router.get('/stakeholders', stakeholderAdminController.getStakeholders);
router.get('/stakeholders/:id', stakeholderAdminController.getStakeholderById);
router.patch('/stakeholders/:id/assign-destination', assignDestinationValidation, validate, stakeholderAdminController.assignDestination);
router.patch('/stakeholders/:id/revoke-destination', stakeholderAdminController.revokeDestination);
router.patch('/stakeholders/:id/suspend', stakeholderAdminController.suspendStakeholder);
router.patch('/stakeholders/:id/reactivate', stakeholderAdminController.reactivateStakeholder);

module.exports = router;
