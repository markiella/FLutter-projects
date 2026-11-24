const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const dotenv = require('dotenv');
const cron = require('node-cron');

dotenv.config();

const connectDB = require('./src/config/database');
const errorHandler = require('./src/middleware/errorHandler');
const Advisory = require('./src/models/Advisory');

// Initialize MongoDB connection (retries with backoff until MongoDB answers; see src/config/database.js)
connectDB().catch((err) => {
  console.error(`❌ MongoDB: ${err.message}`);
  process.exit(1);
});

const app = express();

// ─── Middleware ──────────────────────────────────────────────────────────────

// CORS configuration — allows Flutter web/mobile development client requests
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '1mb' })); // room for a fares CSV upload (up to 2,000 rows)
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// ─── Cron Jobs ───────────────────────────────────────────────────────────────

// Check & deactivate expired advisories hourly
cron.schedule('0 * * * *', async () => {
  try {
    const result = await Advisory.updateMany(
      { isActive: true, expiresAt: { $lt: new Date() } },
      { $set: { isActive: false } }
    );
    if (result.modifiedCount > 0) {
      console.log(`⏰ Cron: Automatically deactivated ${result.modifiedCount} expired advisory(ies).`);
    }
  } catch (err) {
    console.error('❌ Cron advisory cleanup error:', err.message);
  }
});

// ─── API Routes ──────────────────────────────────────────────────────────────

// Health Endpoint (Requirement 20)
app.get('/api/v1/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'BiliRoute API is running',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/v1/auth', require('./src/routes/auth.routes'));
app.use('/api/v1/destinations', require('./src/routes/destination.routes'));
app.use('/api/v1/routes', require('./src/routes/route.routes'));
app.use('/api/v1/network', require('./src/routes/network.routes'));
app.use('/api/v1/recommendations', require('./src/routes/recommendation.routes'));
app.use('/api/v1/providers', require('./src/routes/provider.routes'));
app.use('/api/v1/starting-points', require('./src/routes/startingPoint.routes'));
app.use('/api/v1/schedules', require('./src/routes/schedule.routes'));
app.use('/api/v1/advisories', require('./src/routes/advisory.routes'));
app.use('/api/v1/field-surveys', require('./src/routes/fieldSurvey.routes'));
app.use('/api/v1/admin', require('./src/routes/admin.routes'));
app.use('/api/v1/stakeholder', require('./src/routes/stakeholder.routes'));
app.use('/api/v1/admin/destination-submissions', require('./src/routes/destinationSubmission.routes'));
app.use('/api/v1/notifications', require('./src/routes/notification.routes'));
app.use('/api/v1/reviews', require('./src/routes/review.routes'));
app.use('/api/v1/events', require('./src/routes/event.routes'));
app.use('/api/v1/support', require('./src/routes/support.routes'));
app.use('/api/v1/uploads', require('./src/routes/upload.routes'));

// 404 Handler for undefined routes
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route '${req.originalUrl}' not found on BiliRoute API server.`,
  });
});

// Centralized Error Handler (Requirement 17)
app.use(errorHandler);

// ─── Server Start ────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`\n🚀 BiliRoute API Server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
  console.log(`📍 Health Check: http://localhost:${PORT}/api/v1/health\n`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error(`❌ Unhandled Rejection: ${err.message}`);
  server.close(() => process.exit(1));
});

module.exports = app;
