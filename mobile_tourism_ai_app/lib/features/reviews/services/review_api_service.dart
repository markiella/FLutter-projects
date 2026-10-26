import '../../../core/network/api_client.dart';
import '../models/review.dart';

/// ReviewApiService
/// Communicates with Node.js Express review endpoints (`/api/v1/reviews/*`) — F18.
class ReviewApiService {
  final ApiClient _apiClient;

  ReviewApiService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  /// GET /api/v1/reviews?destinationId= — visible reviews only, newest first.
  ///
  /// [ApiClient] already unwraps the `{success, data}` envelope (returns `data['data']`
  /// directly), so what lands here for a list endpoint is the plain array itself — never a Map
  /// with its own nested `.data` key. Checking for that nested key (as this used to) silently
  /// discarded every real response and always returned empty, even on a 200 with real reviews.
  Future<List<Review>> getReviewsForDestination(String destinationId) async {
    final response = await _apiClient.get('/reviews', queryParameters: {'destinationId': destinationId});
    if (response is! List) return [];
    return response.whereType<Map<String, dynamic>>().map(Review.fromJson).toList();
  }

  /// GET /api/v1/reviews/recent?limit= — most recent visible reviews across every destination,
  /// for the Home screen's "Recent Reviews" feed. Each entry's [Review.destinationName] is
  /// populated (the backend sends the destination name alongside the id for this endpoint only).
  Future<List<Review>> getRecentReviews({int limit = 10}) async {
    final response = await _apiClient.get('/reviews/recent', queryParameters: {'limit': limit});
    if (response is! List) return [];
    return response.whereType<Map<String, dynamic>>().map(Review.fromJson).toList();
  }

  /// GET /api/v1/reviews/mine?destinationId= — the caller's own review, any status, or null.
  Future<Review?> getMyReview(String destinationId) async {
    final response = await _apiClient.get('/reviews/mine', queryParameters: {'destinationId': destinationId});
    if (response is Map<String, dynamic>) return Review.fromJson(response);
    return null;
  }

  /// POST /api/v1/reviews — create or edit the caller's own review for a destination.
  Future<Review?> postReview({
    required String destinationId,
    required int rating,
    String comment = '',
  }) async {
    final response = await _apiClient.post('/reviews', data: {
      'destinationId': destinationId,
      'rating': rating,
      'comment': comment,
    });
    if (response is Map<String, dynamic>) return Review.fromJson(response);
    return null;
  }

  /// PATCH /api/v1/reviews/:id/report
  Future<bool> reportReview(String reviewId) async {
    // A successful report returns the updated review object (already unwrapped by ApiClient);
    // a thrown ApiException (handled by the caller) is the failure signal, not a `success` flag
    // in this body — there isn't one once the envelope is unwrapped.
    final response = await _apiClient.patch('/reviews/$reviewId/report');
    return response is Map<String, dynamic>;
  }
}
