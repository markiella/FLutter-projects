const express = require('express');
const router = express.Router();
const c = require('../controllers/support.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const v = require('../validators/support.validator');

// ── Public: the tourist app's Profile → Safety / Help / Legal / About content ───────────────
router.get('/emergency-contacts', c.listEmergencyContacts);
router.get('/faqs', c.listFaqs);
router.get('/gateways', c.listGateways);
router.get('/content/:slug', c.getContentPage);

// ── Tourist: report incorrect info ──────────────────────────────────────────────────────────
router.post('/reports', protect, restrictTo('tourist'), v.issueReportValidation, validate, c.createIssueReport);

// ── Admin: single source of truth for all of the above ──────────────────────────────────────
const admin = [protect, restrictTo('admin')];

router.get('/admin/emergency-contacts', ...admin, c.emergencyContacts.list);
router.post('/admin/emergency-contacts', ...admin, v.emergencyContactValidation, validate, c.emergencyContacts.create);
router.patch('/admin/emergency-contacts/:id', ...admin, v.emergencyContactUpdateValidation, validate, c.emergencyContacts.update);
router.delete('/admin/emergency-contacts/:id', ...admin, c.emergencyContacts.remove);

router.get('/admin/faqs', ...admin, c.faqs.list);
router.post('/admin/faqs', ...admin, v.faqValidation, validate, c.faqs.create);
router.patch('/admin/faqs/:id', ...admin, v.faqUpdateValidation, validate, c.faqs.update);
router.delete('/admin/faqs/:id', ...admin, c.faqs.remove);

router.get('/admin/gateways', ...admin, c.gateways.list);
router.post('/admin/gateways', ...admin, v.gatewayValidation, validate, c.gateways.create);
router.patch('/admin/gateways/:id', ...admin, v.gatewayUpdateValidation, validate, c.gateways.update);
router.delete('/admin/gateways/:id', ...admin, c.gateways.remove);

router.get('/admin/content', ...admin, c.listContentPagesAdmin);
router.put('/admin/content/:slug', ...admin, v.contentPageValidation, validate, c.upsertContentPage);

router.get('/admin/reports', ...admin, c.listIssueReportsAdmin);
router.patch('/admin/reports/:id', ...admin, v.issueReportUpdateValidation, validate, c.updateIssueReport);

module.exports = router;
