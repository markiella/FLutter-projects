import '../../../core/network/api_client.dart';
import '../models/review.dart';

/// ReviewApiService
/// Communicates with Node.js Express review endpoints (`/api/v1/reviews/*`) — F18.
class ReviewApiService {
  final ApiClient _apiClient;

  ReviewApiService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  /// GET /api/v1/reviews?destinationId= — visible reviews only, newest first.
  Future<List<Review>> getReviewsForDestination(String destinationId) async {
    final response = await _apiClient.get('/reviews', queryParameters: {'destinationId': destinationId});
    if (response is Map<String, dynamic> && response['data'] is List) {
      return (response['data'] as List)
          .whereType<Map<String, dynamic>>()
          .map(Review.fromJson)
          .toList();
    }
    return [];
  }

  /// GET /api/v1/reviews/mine?destinationId= — the caller's own review, any status, or null.
  Future<Review?> getMyReview(String destinationId) async {
    final response = await _apiClient.get('/reviews/mine', queryParameters: {'destinationId': destinationId});
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return Review.fromJson(response['data'] as Map<String, dynamic>);
    }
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
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return Review.fromJson(response['data'] as Map<String, dynamic>);
    }
    return null;
  }

  /// PATCH /api/v1/reviews/:id/report
  Future<bool> reportReview(String reviewId) async {
    final response = await _apiClient.patch('/reviews/$reviewId/report');
    return response is Map<String, dynamic> && response['success'] == true;
  }
}
