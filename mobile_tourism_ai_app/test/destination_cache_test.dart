import 'package:dio/dio.dart' show Options;
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/core/services/json_list_cache.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/services/destination_api_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Answers with [list], or fails like a phone with no connection when [down] is true.
class _FakeClient extends ApiClient {
  _FakeClient(this.list);
  final List<Map<String, dynamic>> list;
  bool down = false;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters, Options? options}) async {
    if (down) throw Exception('no connection');
    return list;
  }
}

Map<String, dynamic> _dest(String slug, String name, {String category = 'Waterfalls', num? rating}) => {
      '_id': 'id-$slug',
      'slug': slug,
      'name': name,
      'category': category,
      'location': {'municipality': 'Almeria'},
      'geoJson': {'type': 'Point', 'coordinates': [124.4, 11.6]},
      'rating': ?rating,
    };

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('JsonListCache', () {
    test('saves and loads a list, and loads nothing when nothing was saved', () async {
      final cache = JsonListCache();
      expect(await cache.load('x'), isEmpty);
      await cache.save('x', [{'a': 1}, {'a': 2}]);
      expect((await cache.load('x')).map((m) => m['a']), [1, 2]);
    });

    test('a corrupt saved copy behaves as if nothing was saved', () async {
      SharedPreferences.setMockInitialValues({'biliroute_cache_x': 'not json'});
      expect(await JsonListCache().load('x'), isEmpty);
    });
  });

  group('destinations when the server cannot be reached', () {
    test('the last copy the phone received is shown, and flagged as a saved copy', () async {
      final client = _FakeClient([_dest('tinago', 'Tinago Falls'), _dest('agta', 'Agta Beach Resort', category: 'Beach')]);
      final repo = TouristDestinationRepository(apiService: DestinationApiService(apiClient: client));
      await repo.fetchDestinations();
      expect(repo.destinations.map((d) => d.title), ['Tinago Falls', 'Agta Beach Resort']);
      expect(repo.isUsingFallback, isFalse);

      client.down = true;
      await repo.fetchDestinations();
      expect(repo.isUsingFallback, isTrue);
      expect(repo.destinations.map((d) => d.title), ['Tinago Falls', 'Agta Beach Resort']);
      expect(repo.errorMessage, contains('last saved copy'));

      await repo.fetchDestinationsByCategory('Beach');
      expect(repo.destinations.map((d) => d.title), ['Agta Beach Resort']);
      expect((await repo.fetchDestinationBySlug('tinago'))?.title, 'Tinago Falls');
    });

    test('with nothing saved the list is empty: no built-in sample destination ever appears', () async {
      final client = _FakeClient([])..down = true;
      final repo = TouristDestinationRepository(apiService: DestinationApiService(apiClient: client));
      await repo.fetchDestinations();
      expect(repo.destinations, isEmpty);
      expect(repo.isUsingFallback, isTrue);
      expect(repo.errorMessage, contains('Could not load'));
      expect(await repo.fetchDestinationBySlug('sambawan_island'), isNull);
    });

    test('a filtered fetch does not overwrite the saved full list', () async {
      final client = _FakeClient([_dest('tinago', 'Tinago Falls')]);
      final api = DestinationApiService(apiClient: client);
      await api.getPublishedDestinations();
      final onlyOne = _FakeClient([_dest('agta', 'Agta Beach Resort')]);
      await DestinationApiService(apiClient: onlyOne).getPublishedDestinations(search: 'agta');
      expect((await api.getCachedDestinations()).map((d) => d.title), ['Tinago Falls']);
    });
  });

  group('rating', () {
    test('a destination nobody rated shows "New", not an invented number', () async {
      final repo = TouristDestinationRepository(apiService: DestinationApiService(apiClient: _FakeClient([_dest('a', 'A'), _dest('b', 'B', rating: 4.2)])));
      await repo.fetchDestinations();
      expect(repo.destinations[0].ratingLabel, 'New');
      expect(repo.destinations[1].ratingLabel, '4.2');
    });
  });
}
