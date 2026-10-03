const express = require('express');
const router = express.Router();
const scheduleController = require('../controllers/schedule.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// Public tourist endpoints
router.get('/', scheduleController.getSchedules);

// Admin-only endpoints
router.post('/', protect, restrictTo('admin'), scheduleController.createSchedule);
router.patch('/:id', protect, restrictTo('admin'), scheduleController.updateSchedule);
router.delete('/:id', protect, restrictTo('admin'), scheduleController.deleteSchedule);

module.exports = router;
