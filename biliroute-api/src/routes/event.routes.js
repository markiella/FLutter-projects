const express = require('express');
const router = express.Router();
const eventController = require('../controllers/event.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');
const validate = require('../middleware/validate');
const { createEventValidation, updateEventValidation } = require('../validators/event.validator');

// Public tourist endpoint (upcoming, active events only)
router.get('/', eventController.getUpcomingEvents);

// Admin-only endpoints (full CRUD)
router.get('/admin/all', protect, restrictTo('admin'), eventController.getAllEventsAdmin);
router.post('/', protect, restrictTo('admin'), createEventValidation, validate, eventController.createEvent);
router.patch('/:id', protect, restrictTo('admin'), updateEventValidation, validate, eventController.updateEvent);
router.delete('/:id', protect, restrictTo('admin'), eventController.deleteEvent);

module.exports = router;
