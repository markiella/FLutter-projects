const Review = require('../models/Review');
const Destination = require('../models/Destination');
const { recomputeDestinationRating } = require('../services/review.service');
const { logAudit } = require('../services/audit.service');
const notificationEvents = require('../services/notification.events');

// ─── Public ──────────────────────────────────────────────────────────────────

/** GET /reviews?destinationId= — visible reviews only, newest first. */
exports.listReviewsForDestination = async (req, res, next) => {
  try {
    const { destinationId } = req.query;
    if (!destinationId) {
      return res.status(400).json({ success: false, message: 'destinationId is required' });
    }
    const reviews = await Review.find({ destinationId, status: 'visible' })
      .populate('userId', 'fullName avatarUrl')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: reviews.length, data: reviews });
  } catch (error) {
    next(error);
  }
};

/** GET /reviews/recent?limit= — most recent visible reviews across every destination, for the
 * tourist app's Home-screen "Recent Reviews" feed. Newest first, capped at [limit] (default 10,
 * max 30 to keep the Home screen light). */
exports.listRecentReviews = async (req, res, next) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 30);
    const reviews = await Review.find({ status: 'visible' })
      .populate('userId', 'fullName avatarUrl')
      .populate('destinationId', 'name slug')
      .sort({ createdAt: -1 })
      .limit(limit);
    res.status(200).json({ success: true, count: reviews.length, data: reviews });
  } catch (error) {
    next(error);
  }
};

// ─── Tourist (logged in) ─────────────────────────────────────────────────────

/**
 * POST /reviews — create or edit the caller's own review for a destination (one per tourist
 * per destination, upserted by the unique index). Editing preserves the review's current
 * moderation status rather than resetting it to 'visible' — an admin takedown shouldn't be
 * silently undone by a cosmetic text edit.
 */
exports.createOrUpdateReview = async (req, res, next) => {
  try {
    const { destinationId, rating, comment } = req.body;
    if (!destinationId || rating === undefined) {
      return res.status(400).json({ success: false, message: 'destinationId and rating are required' });
    }
    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ success: false, message: 'rating must be an integer from 1 to 5' });
    }
    const destination = await Destination.findById(destinationId);
    if (!destination) {
      return res.status(404).json({ success: false, message: 'Destination not found' });
    }

    const existing = await Review.findOne({ destinationId, userId: req.userId });
    let review;
    if (existing) {
      existing.rating = numericRating;
      existing.comment = comment || '';
      review = await existing.save();
    } else {
      review = await Review.create({
        destinationId,
        userId: req.userId,
        rating: numericRating,
        comment: comment || '',
      });
    }

    await recomputeDestinationRating(destinationId);

    res.status(existing ? 200 : 201).json({
      success: true,
      message: existing ? 'Review updated' : 'Review posted',
      data: review,
    });
  } catch (error) {
    if (error.code === 11000) {
      // Race with another request for the same (destinationId, userId) — retry once.
      try {
        const existing = await Review.findOne({ destinationId: req.body.destinationId, userId: req.userId });
        if (existing) {
          existing.rating = Number(req.body.rating);
          existing.comment = req.body.comment || '';
          const saved = await existing.save();
          await recomputeDestinationRating(req.body.destinationId);
          return res.status(200).json({ success: true, message: 'Review updated', data: saved });
        }
      } catch (retryError) {
        return next(retryError);
      }
    }
    next(error);
  }
};

/** GET /reviews/mine?destinationId= — the caller's own review for this destination, any status. */
exports.getMyReview = async (req, res, next) => {
  try {
    const { destinationId } = req.query;
    if (!destinationId) {
      return res.status(400).json({ success: false, message: 'destinationId is required' });
    }
    const review = await Review.findOne({ destinationId, userId: req.userId });
    res.status(200).json({ success: true, data: review });
  } catch (error) {
    next(error);
  }
};

/** GET /reviews/mine/all — every review the logged-in tourist has written (any status), newest
 * first, with just enough of each destination to show a title and link back to it. */
exports.listMyReviews = async (req, res, next) => {
  try {
    const reviews = await Review.find({ userId: req.userId })
      .populate('destinationId', 'name slug category gallery')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: reviews.length, data: reviews });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /reviews/:id/report — a tourist flags someone else's review. Pulls it from the public
 * list (same visibility effect as an admin hide) pending admin review; never self-reportable.
 */
exports.reportReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    const review = await Review.findById(id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }
    if (review.userId.toString() === req.userId.toString()) {
      return res.status(400).json({ success: false, message: 'You cannot report your own review' });
    }
    review.status = 'reported';
    await review.save();
    await recomputeDestinationRating(review.destinationId);

    res.status(200).json({ success: true, message: 'Review reported for admin review', data: review });
  } catch (error) {
    next(error);
  }
};

// ─── Stakeholder (owner reply) ───────────────────────────────────────────────

/**
 * PATCH /reviews/:id/reply — the stakeholder assigned to a review's destination posts (or edits)
 * the one reply it can have. Restricted to the stakeholder actually assigned to that destination
 * — not stakeholders in general — the same assignment check the Owner Portal's other endpoints use.
 */
exports.replyToReview = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: 'Reply text is required' });
    }
    const review = await Review.findById(id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }
    if (
      !req.user.assignedDestinationId ||
      req.user.assignedDestinationId.toString() !== review.destinationId.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: 'You are not the assigned stakeholder for this review\'s destination',
      });
    }

    review.ownerReply = { text: text.trim(), repliedBy: req.userId, repliedAt: new Date() };
    await review.save();

    const destination = await Destination.findById(review.destinationId).select('name').lean();
    await notificationEvents.reviewReplied(review, destination ? destination.name : null);

    res.status(200).json({ success: true, message: 'Reply posted', data: review });
  } catch (error) {
    next(error);
  }
};

// ─── Admin moderation ────────────────────────────────────────────────────────

exports.getAllReviewsAdmin = async (req, res, next) => {
  try {
    const { status, destinationId } = req.query;
    const query = {};
    if (status) query.status = status;
    if (destinationId) query.destinationId = destinationId;

    const reviews = await Review.find(query)
      .populate('userId', 'fullName email')
      .populate('destinationId', 'name slug')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: reviews.length, data: reviews });
  } catch (error) {
    next(error);
  }
};

async function setReviewStatus(req, res, next, newStatus) {
  try {
    const { id } = req.params;
    const review = await Review.findById(id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }
    const previousStatus = review.status;
    review.status = newStatus;
    await review.save();
    await recomputeDestinationRating(review.destinationId);

    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: newStatus === 'hidden' ? 'hid_review' : 'unhid_review',
      entityType: 'review',
      entityId: review._id,
      entityLabel: `Review on destination ${review.destinationId}`,
      previousValue: { status: previousStatus },
      newValue: { status: newStatus },
      ipAddress: req.ip,
    });

    res.status(200).json({ success: true, message: `Review ${newStatus}`, data: review });
  } catch (error) {
    next(error);
  }
}

exports.hideReview = (req, res, next) => setReviewStatus(req, res, next, 'hidden');
exports.unhideReview = (req, res, next) => setReviewStatus(req, res, next, 'visible');
