import '../../../core/network/api_client.dart';
import '../models/tourist_notification.dart';

/// NotificationApiService — F14 in-app inbox (`/api/v1/notifications/*`).
class NotificationApiService {
  final ApiClient _apiClient;

  NotificationApiService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  Future<List<TouristNotification>> getNotifications({int page = 1, int limit = 20}) async {
    final response = await _apiClient.get('/notifications', queryParameters: {'page': page, 'limit': limit});
    if (response is Map<String, dynamic> && response['data'] is List) {
      return (response['data'] as List)
          .whereType<Map<String, dynamic>>()
          .map(TouristNotification.fromJson)
          .toList();
    }
    return [];
  }

  Future<int> getUnreadCount() async {
    final response = await _apiClient.get('/notifications/unread-count');
    if (response is Map<String, dynamic> && response['data'] is Map<String, dynamic>) {
      return (response['data']['count'] as num?)?.toInt() ?? 0;
    }
    return 0;
  }

  Future<void> markRead(String id) async {
    await _apiClient.patch('/notifications/$id/read');
  }

  Future<void> markAllRead() async {
    await _apiClient.patch('/notifications/read-all');
  }
}
