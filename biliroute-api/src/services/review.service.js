const Review = require('../models/Review');
const Destination = require('../models/Destination');

/**
 * Recomputes `Destination.ratingAverage`/`ratingCount` from only `status: 'visible'` reviews for
 * that destination — called after any write that can change which reviews count (create, edit,
 * hide, unhide, report). Never guesses or backfills from the legacy `rating` field.
 */
async function recomputeDestinationRating(destinationId) {
  const visible = await Review.find({ destinationId, status: 'visible' }).select('rating');
  const count = visible.length;
  const average = count === 0 ? null : visible.reduce((sum, r) => sum + r.rating, 0) / count;

  await Destination.findByIdAndUpdate(destinationId, {
    ratingAverage: average === null ? null : Math.round(average * 10) / 10,
    ratingCount: count,
  });
}

module.exports = { recomputeDestinationRating };
