const express = require('express');
const router = express.Router();
const surveyController = require('../controllers/fieldSurvey.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// All field survey endpoints are Admin-only (Primary research team data)
router.use(protect, restrictTo('admin'));

router.post('/', surveyController.createFieldSurvey);
router.get('/', surveyController.getFieldSurveys);
router.get('/:id', surveyController.getFieldSurveyById);
router.patch('/:id/approve', surveyController.approveFieldSurvey);
router.patch('/:id/reject', surveyController.rejectFieldSurvey);

module.exports = router;
