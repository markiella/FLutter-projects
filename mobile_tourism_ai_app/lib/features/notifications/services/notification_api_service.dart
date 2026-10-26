import '../../../core/network/api_client.dart';
import '../models/tourist_notification.dart';

/// NotificationApiService — F14 in-app inbox (`/api/v1/notifications/*`).
class NotificationApiService {
  final ApiClient _apiClient;

  NotificationApiService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  Future<List<TouristNotification>> getNotifications({int page = 1, int limit = 20}) async {
    final response = await _apiClient.get('/notifications', queryParameters: {'page': page, 'limit': limit});
    // The API client already unwraps the server's `{ success, data: [...] }` and returns the list itself; a
    // still-wrapped map is accepted too. (Reading only the wrapped form left the inbox empty.)
    final List? items = response is List
        ? response
        : (response is Map<String, dynamic> && response['data'] is List ? response['data'] as List : null);
    if (items == null) return [];
    return items.whereType<Map<String, dynamic>>().map(TouristNotification.fromJson).toList();
  }

  Future<int> getUnreadCount() async {
    final response = await _apiClient.get('/notifications/unread-count');
    // Unwrapped by the API client, the answer is `{ count }`; a still-wrapped `{ data: { count } }` works too.
    if (response is! Map<String, dynamic>) return 0;
    final body = response['data'] is Map<String, dynamic> ? response['data'] as Map<String, dynamic> : response;
    return (body['count'] as num?)?.toInt() ?? 0;
  }

  Future<void> markRead(String id) async {
    await _apiClient.patch('/notifications/$id/read');
  }

  Future<void> markAllRead() async {
    await _apiClient.patch('/notifications/read-all');
  }
}
