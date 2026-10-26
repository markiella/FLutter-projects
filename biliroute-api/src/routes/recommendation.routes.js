const express = require('express');
const router = express.Router();
const recommendationController = require('../controllers/recommendation.controller');

// Public recommendation endpoints
router.post('/query', recommendationController.queryRecommendations);
router.get('/direct', recommendationController.getRankedRoutes);
router.post('/starting-point', recommendationController.suggestStartingPoint);
router.get('/parameters', recommendationController.getPublicParameters);

module.exports = router;
