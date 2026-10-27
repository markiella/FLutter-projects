import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/core/network/api_config.dart';
import 'package:mobile_tourism_ai_app/core/services/directions_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/offline_starting_point_suggester.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/route_api_service.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/starting_point_resolver.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/starting_points_cache.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _ParamsClient extends ApiClient {
  _ParamsClient(this.params);
  final Map<String, dynamic>? params; // null: the server cannot be reached

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters, Options? options}) async {
    if (params == null) throw Exception('no connection');
    return params;
  }
}

/// A server that is down, and a phone whose saved starting points and saved parameters are what the test says.
class _OfflineApi extends RouteApiService {
  _OfflineApi(this.saved) : super(apiClient: _ParamsClient(null));
  final Map<String, dynamic>? saved;

  @override
  Future<List<NearestStartingPointResult>> getNearestCandidates({required double latitude, required double longitude, int limit = 5}) async =>
      throw Exception('no connection');

  @override
  Future<Map<String, dynamic>?> cachedAlgorithmParameters() async => saved;
}

class _SavedPoints extends StartingPointsCache {
  @override
  Future<List<NearestStartingPointResult>> load() async => [
        for (var i = 1; i <= 6; i++)
          NearestStartingPointResult(name: 'P$i', municipality: 'Naval', distanceKm: 0, latitude: 11.56 + 0.002 * i, longitude: 124.39),
      ];
}

void main() {
  late OfflineNetwork net;

  setUpAll(() {
    net = OfflineNetwork.fromGeoJson(
      File(OfflineNetwork.pointsAsset).readAsStringSync(),
      File(OfflineNetwork.legsAsset).readAsStringSync(),
    );
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  // The values below are statics, like the rest of the admin parameters; put the starting values back after each test.
  tearDown(() {
    DirectionsService.drivingBaseUrl = 'https://router.project-osrm.org';
    DirectionsService.drivingProfile = 'driving';
    DirectionsService.walkingBaseUrl = 'https://routing.openstreetmap.de/routed-foot';
    DirectionsService.walkingProfile = 'foot';
    OfflineStartingPointSuggester.roadsideMessage =
        'You can also walk to the nearest point on the main highway (Biliran Circumferential Road) and wait for a passing bus, van, multicab, tricycle, or habal-habal going toward your destination.';
    OfflineStartingPointSuggester.roadsideTips = [
      'Wait on a well-lit part of the road, near houses or residences.',
      'Choose a fairly straight stretch where drivers can see you early.',
      'Avoid waiting on curves or narrow parts of the road.',
    ];
    OfflineStartingPointSuggester.estimateNote =
        'Travel times and fares are average estimates, not guarantees; they vary with traffic, weather, sea conditions, waiting time and negotiation.';
    OfflineNetwork.walkingRangeMeters = 800;
    OfflineNetwork.walkingKmh = 4.8;
  });

  group('routing servers come from the admin parameters', () {
    Future<List<String>> requested(void Function() before) async {
      final urls = <String>[];
      final dio = Dio()
        ..interceptors.add(InterceptorsWrapper(onRequest: (options, handler) {
          urls.add(options.uri.toString());
          handler.resolve(Response(requestOptions: options, data: {'routes': <dynamic>[]}));
        }));
      before();
      final service = DirectionsService(dio: dio);
      const a = LatLng(11.56, 124.39);
      const b = LatLng(11.57, 124.40);
      await service.getRouteLine(origin: a, destination: b);
      await service.getRouteLine(origin: a, destination: b, walking: true);
      await service.getRouteSummary(origin: a, destination: b, profile: 'driving');
      return urls;
    }

    test('the starting values are used until the parameters are fetched', () async {
      final urls = await requested(() {});
      expect(urls[0], startsWith('https://router.project-osrm.org/route/v1/driving/124.39,11.56;124.4,11.57'));
      expect(urls[1], startsWith('https://routing.openstreetmap.de/routed-foot/route/v1/foot/'));
      expect(urls[2], startsWith('https://router.project-osrm.org/route/v1/driving/'));
    });

    test('the admin\'s servers replace them, trailing slash and all; anything that is not a web address is ignored', () async {
      final urls = await requested(() => DirectionsService.applyServers({
            'drivingBaseUrl': 'https://osrm.example.ph/car/',
            'drivingProfile': 'driving',
            'walkingBaseUrl': 'ftp://nope',
            'walkingProfile': 'walk',
          }));
      expect(urls[0], startsWith('https://osrm.example.ph/car/route/v1/driving/'));
      expect(urls[1], startsWith('https://routing.openstreetmap.de/routed-foot/route/v1/walk/')); // bad address ignored, profile taken
      expect(urls[2], startsWith('https://osrm.example.ph/car/route/v1/driving/'));
    });

    test('fetching the parameters applies the servers, the texts and the walking range; with no server the saved copy does', () async {
      final params = {
        'walkingRangeM': 1000,
        'speeds': {'walking': 5.0},
        'osrm': {'drivingBaseUrl': 'https://osrm.example.ph', 'drivingProfile': 'driving', 'walkingBaseUrl': 'https://osrm.example.ph/foot', 'walkingProfile': 'foot'},
        'roadsideMessage': 'Wait at the highway.',
        'roadsideTips': ['Stay visible.', ' ', 'Stay safe.'],
        'estimateNote': 'Prices change.',
      };
      await RouteApiService(apiClient: _ParamsClient(params)).getAlgorithmParameters();
      expect(DirectionsService.drivingBaseUrl, 'https://osrm.example.ph');
      expect(OfflineNetwork.walkingRangeMeters, 1000);
      expect(OfflineNetwork.walkingKmh, 5.0);
      expect(OfflineStartingPointSuggester.roadsideMessage, 'Wait at the highway.');
      expect(OfflineStartingPointSuggester.roadsideTips, ['Stay visible.', 'Stay safe.']);
      expect(OfflineStartingPointSuggester.estimateNote, 'Prices change.');

      DirectionsService.drivingBaseUrl = 'https://router.project-osrm.org';
      await RouteApiService(apiClient: _ParamsClient(null)).getAlgorithmParameters(); // down: the saved copy is applied
      expect(DirectionsService.drivingBaseUrl, 'https://osrm.example.ph');
    });
  });

  group('the advice texts the tourist sees', () {
    test('the offline suggestion uses the admin\'s roadside advice, tips and estimate note', () {
      OfflineStartingPointSuggester.applyTexts({
        'roadsideMessage': 'Wait at the highway.',
        'roadsideTips': ['Stay visible.'],
        'estimateNote': 'Prices change.',
      });
      final start = net.startingPoints.firstWhere((s) => s.name == 'Talahid').position;
      final s = OfflineStartingPointSuggester(net, parameters: {'farThresholdM': 100}).suggest(
        destinationName: 'Agta Beach Resort',
        position: LatLng(start.latitude + 0.003, start.longitude),
        accuracyMeters: 10,
        fixTime: DateTime(2026, 10, 25, 9),
        now: DateTime(2026, 10, 25, 9),
      )!;
      expect(s.messages, contains('Wait at the highway.'));
      expect(s.suggested!.roadsideTips, ['Stay visible.']);
      expect(s.estimateNote, 'Prices change.');
    });

    test('a blank text keeps the current one', () {
      OfflineStartingPointSuggester.applyTexts({'roadsideMessage': '   ', 'estimateNote': ''});
      expect(OfflineStartingPointSuggester.roadsideMessage, contains('Biliran Circumferential Road'));
    });
  });

  group('the last-resort fallback when the server cannot be reached (straight-line distances)', () {
    test('candidates are in straight-line order, marked approximate, and k comes from the admin\'s parameters', () async {
      final resolver = StartingPointResolver(routeApi: _OfflineApi({'candidateCount': 3, 'mapStopRadiusM': 100}), cache: _SavedPoints());
      final r = await resolver.resolve(latitude: 11.5605, longitude: 124.39);
      expect(r.candidates.map((c) => c.name), ['P1', 'P2', 'P3']);
      expect(r.candidates.every((c) => c.isApprox), isTrue);
      expect(r.candidates.first.distanceKm, lessThan(r.candidates.last.distanceKm));
      expect(r.autoSuggested, isNull); // the nearest is farther than the admin's 100 m radius
    });

    test('the nearest is suggested without asking when it is within the admin\'s radius; without parameters the starting values apply', () async {
      final close = StartingPointResolver(routeApi: _OfflineApi({'candidateCount': 5, 'mapStopRadiusM': 5000}), cache: _SavedPoints());
      expect((await close.resolve(latitude: 11.5605, longitude: 124.39)).autoSuggested?.name, 'P1');

      final noParams = StartingPointResolver(routeApi: _OfflineApi(null), cache: _SavedPoints());
      final r = await noParams.resolve(latitude: 11.5605, longitude: 124.39);
      expect(r.candidates, hasLength(5)); // the starting k
      expect(r.autoSuggested?.name, 'P1'); // within the starting 3 km
    });
  });

  test('the API address is a build flag; without it the development address is used', () {
    expect(ApiConfig.baseUrl, endsWith('/api/v1'));
  });
}
