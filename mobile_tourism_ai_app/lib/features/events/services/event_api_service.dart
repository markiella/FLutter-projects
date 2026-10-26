import '../../../core/network/api_client.dart';
import '../models/event.dart';

/// EventApiService
/// Communicates with Node.js Express event endpoints (`/api/v1/events`).
class EventApiService {
  final ApiClient _apiClient;

  EventApiService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  /// GET /api/v1/events — upcoming, active events only, soonest first (backend-filtered).
  Future<List<EventItem>> getUpcomingEvents() async {
    final response = await _apiClient.get('/events');
    if (response is List) {
      return response
          .whereType<Map<String, dynamic>>()
          .map(EventItem.fromJson)
          .toList();
    }
    return [];
  }
}
