import '../../../core/network/api_client.dart';
import '../../../core/preferences/trip_options.dart';
import '../../../data/transport/route_option.dart';

/// RecommendationApiService
/// Communicates with Node.js Express recommendation endpoint (`POST /api/v1/recommendations/query`).
class RecommendationApiService {
  final ApiClient _apiClient;

  RecommendationApiService({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient();

  /// POST /api/v1/recommendations/query
  /// Sends user travel preferences to backend recommendation engine.
  Future<List<RouteOption>> queryRecommendations({
    required String originName,
    required String destinationId,
    String preferenceProfile = 'recommended',
  }) async {
    final response = await _apiClient.post(
      '/recommendations/query',
      data: {
        'originName': originName,
        'destinationId': destinationId,
        'preferenceProfile': preferenceProfile,
        // Passengers, per head / per trip and departure: the server prices and times every journey.
        ...TripOptions.instance.query,
      },
    );

    if (response is Map<String, dynamic> && response['data'] is List) {
      final list = response['data'] as List;
      return list
          .map((item) => RouteOption.fromJson(item as Map<String, dynamic>))
          .toList();
    } else if (response is List) {
      return response
          .map((item) => RouteOption.fromJson(item as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// GET /api/v1/recommendations/direct
  /// The revised Commute flow's "no preference scoring, no ranking" endpoint (F9) — returns EVERY
  /// feasible route, shortest-time-first; the backend's own ranking, not re-sorted here. The first
  /// entry is the best route, the rest are F10's alternatives. Empty list when nothing is feasible
  /// for the given date (a valid, expected answer, not a failure — never null).
  Future<List<RouteOption>> getRankedRoutes({
    required String originName,
    required String destinationId,
    DateTime? travelDate,
  }) async {
    final response = await _apiClient.get(
      '/recommendations/direct',
      queryParameters: {
        'originName': originName,
        'destinationId': destinationId,
        if (travelDate != null) 'travelDate': travelDate.toIso8601String(),
        ...TripOptions.instance.query,
      },
    );
    // The API client already unwraps the server's `{ success, count, data: [...] }` and hands back the list
    // itself; a still-wrapped map is accepted too. (Reading only the wrapped form dropped every route.)
    final List? items = response is List
        ? response
        : (response is Map<String, dynamic> && response['data'] is List ? response['data'] as List : null);
    if (items == null) return [];
    return items.map((item) => RouteOption.fromJson(item as Map<String, dynamic>)).toList();
  }
}
