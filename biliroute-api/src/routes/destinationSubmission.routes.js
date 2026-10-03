const express = require('express');
const router = express.Router();
const destinationSubmissionAdminController = require('../controllers/destinationSubmissionAdmin.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const {
  approveSubmissionValidation,
  rejectSubmissionValidation,
} = require('../validators/destinationSubmission.validator');

// Admin-only review queue for stakeholder destination submissions.
router.use(protect, restrictTo('admin'));

router.get('/', destinationSubmissionAdminController.getSubmissions);
router.get('/:id', destinationSubmissionAdminController.getSubmissionById);
router.patch('/:id/approve', approveSubmissionValidation, validate, destinationSubmissionAdminController.approveSubmission);
router.patch('/:id/reject', rejectSubmissionValidation, validate, destinationSubmissionAdminController.rejectSubmission);

module.exports = router;
