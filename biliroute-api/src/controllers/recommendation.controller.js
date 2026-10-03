const { recommendRoutes } = require('../services/recommendation.service');

exports.queryRecommendations = async (req, res, next) => {
  try {
    const { originName, destinationId, preferenceProfile } = req.body;

    if (!originName || !destinationId) {
      return res.status(400).json({
        success: false,
        message: 'originName and destinationId are required fields',
      });
    }

    const recommendations = await recommendRoutes({
      originName,
      destinationId,
      preferenceProfile: preferenceProfile || 'recommended',
    });

    res.status(200).json({
      success: true,
      count: recommendations.length,
      preferenceProfile: preferenceProfile || 'recommended',
      data: recommendations,
    });
  } catch (error) {
    next(error);
  }
};
