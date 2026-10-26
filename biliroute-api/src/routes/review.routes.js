const express = require('express');
const router = express.Router();
const reviewController = require('../controllers/review.controller');
const { protect } = require('../middleware/auth');
const { restrictTo } = require('../middleware/role');

// Public
router.get('/recent', reviewController.listRecentReviews);
router.get('/', reviewController.listReviewsForDestination);

// Tourist (logged in)
router.get('/mine', protect, restrictTo('tourist'), reviewController.getMyReview);
router.get('/mine/all', protect, restrictTo('tourist'), reviewController.listMyReviews);
router.post('/', protect, restrictTo('tourist'), reviewController.createOrUpdateReview);
router.patch('/:id/report', protect, restrictTo('tourist'), reviewController.reportReview);

// Stakeholder (owner reply)
router.patch('/:id/reply', protect, restrictTo('stakeholder'), reviewController.replyToReview);

// Admin moderation
router.get('/admin/all', protect, restrictTo('admin'), reviewController.getAllReviewsAdmin);
router.patch('/:id/hide', protect, restrictTo('admin'), reviewController.hideReview);
router.patch('/:id/unhide', protect, restrictTo('admin'), reviewController.unhideReview);

module.exports = router;
