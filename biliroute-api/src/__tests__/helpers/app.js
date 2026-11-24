const express = require('express');

/**
 * Minimal Express app wiring only the routes this test suite exercises,
 * mirroring server.js's mounting exactly (same middleware stack per route
 * file) without starting a real HTTP listener or touching cron/email setup.
 */
function buildApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' })); // as server.js

  app.use('/api/v1/auth', require('../../routes/auth.routes'));
  app.use('/api/v1/destinations', require('../../routes/destination.routes'));
  app.use('/api/v1/routes', require('../../routes/route.routes'));
  app.use('/api/v1/network', require('../../routes/network.routes'));
  app.use('/api/v1/admin', require('../../routes/admin.routes'));
  app.use('/api/v1/stakeholder', require('../../routes/stakeholder.routes'));
  app.use('/api/v1/admin/destination-submissions', require('../../routes/destinationSubmission.routes'));
  app.use('/api/v1/notifications', require('../../routes/notification.routes'));
  app.use('/api/v1/starting-points', require('../../routes/startingPoint.routes'));
  app.use('/api/v1/providers', require('../../routes/provider.routes'));
  app.use('/api/v1/recommendations', require('../../routes/recommendation.routes'));
  app.use('/api/v1/reviews', require('../../routes/review.routes'));
  app.use('/api/v1/events', require('../../routes/event.routes'));
  app.use('/api/v1/support', require('../../routes/support.routes'));
  app.use('/api/v1/uploads', require('../../routes/upload.routes'));

  app.use('*', (req, res) => res.status(404).json({ success: false, message: 'Not found' }));
  app.use(require('../../middleware/errorHandler'));
  return app;
}

module.exports = { buildApp };
