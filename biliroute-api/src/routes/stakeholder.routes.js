const express = require('express');
const router = express.Router();
const stakeholderSelfController = require('../controllers/stakeholderSelf.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const {
  submitDestinationSubmissionValidation,
  resubmitDestinationSubmissionValidation,
} = require('../validators/destinationSubmission.validator');

// All routes here are stakeholder-only.
router.use(protect, restrictTo('stakeholder'));

router.get('/my-destination', stakeholderSelfController.getMyDestination);
router.get('/my-submissions', stakeholderSelfController.getMySubmissions);
router.post('/submissions', submitDestinationSubmissionValidation, validate, stakeholderSelfController.createSubmission);
router.post('/submissions/:id/resubmit', resubmitDestinationSubmissionValidation, validate, stakeholderSelfController.resubmit);

module.exports = router;
