const express = require('express');
const router = express.Router();
const recommendationController = require('../controllers/recommendation.controller');

// Public recommendation endpoint
router.post('/query', recommendationController.queryRecommendations);

module.exports = router;
