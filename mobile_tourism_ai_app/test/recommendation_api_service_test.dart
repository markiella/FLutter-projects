import 'package:dio/dio.dart' show Options;
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/features/notifications/services/notification_api_service.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';

/// An API client that hands back what the real one does after unwrapping the server's
/// `{ success, count, data }` envelope: the contents of `data`.
class _UnwrappedClient extends ApiClient {
  _UnwrappedClient(this.unwrapped);
  final dynamic unwrapped;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters, Options? options}) async => unwrapped;
}

Map<String, dynamic> composedRoute() => {
      'routeId': 'composed:simbahan:agta-beach-resort:time',
      'composed': true,
      'label': 'Recommended',
      'originName': 'Simbahan',
      'destinationName': 'Agta Beach Resort',
      'totalFarePHP': 44,
      'totalDurationMinutes': 20,
      'numberOfTransfers': 1,
      'steps': [
        {'sequence': 1, 'fromName': 'Simbahan', 'toName': 'Talahid Junction 1', 'transportMode': 'Bus / Van / Multicab', 'farePHP': 44, 'durationMinutes': 19},
        {'sequence': 2, 'fromName': 'Talahid Junction 1', 'toName': 'Agta Beach Resort', 'transportMode': 'Walk', 'farePHP': 0, 'durationMinutes': 1},
      ],
      'activeAdvisoryIds': <dynamic>[],
    };

void main() {
  test('the direct route list the API client returns is turned into routes (it used to be dropped)', () async {
    final service = RecommendationApiService(apiClient: _UnwrappedClient([composedRoute()]));
    final routes = await service.getRankedRoutes(originName: 'Simbahan', destinationId: 'abc');
    expect(routes, hasLength(1));
    expect(routes.single.composed, isTrue);
    expect(routes.single.segments.map((s) => s.destination), ['Talahid Junction 1', 'Agta Beach Resort']);
    expect(routes.single.totalDurationMinutes, 20);
  });

  test('a still-wrapped response and an empty list both work', () async {
    final wrapped = RecommendationApiService(apiClient: _UnwrappedClient({'success': true, 'data': [composedRoute()]}));
    expect(await wrapped.getRankedRoutes(originName: 'Simbahan', destinationId: 'abc'), hasLength(1));

    final empty = RecommendationApiService(apiClient: _UnwrappedClient(<dynamic>[]));
    expect(await empty.getRankedRoutes(originName: 'Simbahan', destinationId: 'abc'), isEmpty);

    final garbage = RecommendationApiService(apiClient: _UnwrappedClient('nope'));
    expect(await garbage.getRankedRoutes(originName: 'Simbahan', destinationId: 'abc'), isEmpty);
  });

  test('the notification inbox and the unread badge read what the API client returns (they used to read nothing)', () async {
    final note = {'_id': 'n1', 'type': 'advisory', 'category': 'safety', 'title': 'Typhoon', 'message': 'Boats are not sailing', 'createdAt': '2026-10-26T01:00:00.000Z'};
    final inbox = NotificationApiService(apiClient: _UnwrappedClient([note]));
    final list = await inbox.getNotifications();
    expect(list, hasLength(1));
    expect(list.single.title, 'Typhoon');

    expect(await NotificationApiService(apiClient: _UnwrappedClient({'count': 3})).getUnreadCount(), 3);
    expect(await NotificationApiService(apiClient: _UnwrappedClient({'data': {'count': 2}})).getUnreadCount(), 2);
    expect(await NotificationApiService(apiClient: _UnwrappedClient('nope')).getUnreadCount(), 0);
    expect(await NotificationApiService(apiClient: _UnwrappedClient(<dynamic>[])).getNotifications(), isEmpty);
  });
}
