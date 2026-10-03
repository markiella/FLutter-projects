// LIVE API test — talks to the real local backend (http://localhost:5000).
// Read-only requests only. Skipped automatically when the backend is not
// running, so it never fails CI; it does NOT use any mocks.

import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/core/network/api_config.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/route_api_service.dart';

Future<bool> _backendUp() async {
  try {
    final c = HttpClient()..connectionTimeout = const Duration(seconds: 2);
    final req = await c.getUrl(Uri.parse('http://localhost:5000/api/v1/destinations'));
    final res = await req.close();
    await res.drain();
    c.close();
    return res.statusCode == 200;
  } catch (_) {
    return false;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  HttpOverrides.global = null; // the test binding blocks real HTTP by default; this test wants it
  // The auth interceptor reads a token from secure storage; there is no
  // platform plugin in a unit test, so report "no token" (public endpoints only).
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
      .setMockMethodCallHandler(
          const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
          (call) async => null);

  test('live: real recommendation response maps to RouteOption', () async {
    if (!await _backendUp()) {
      markTestSkipped('local backend not running on :5000');
      return;
    }
    ApiConfig.customLanIp = 'localhost';
    final api = ApiClient();

    // Real published destinations and the origins that really have routes.
    final dests = await api.get('/destinations') as List;
    final origins = await RouteApiService().getAvailableOrigins();
    expect(origins, isNotEmpty);
    final origin = origins.first;

    // Find a destination that has a route from that origin (data-driven).
    final rec = RecommendationApiService();
    String? destId;
    Map<String, dynamic>? destJson;
    for (final d in dests) {
      final r = await rec.queryRecommendations(originName: origin, destinationId: d['_id'] as String);
      if (r.isNotEmpty) { destId = d['_id'] as String; destJson = Map<String, dynamic>.from(d as Map); break; }
    }
    expect(destId, isNotNull, reason: 'no destination with a route from $origin');

    final routes = await rec.queryRecommendations(
        originName: origin, destinationId: destId!, preferenceProfile: 'recommended');
    expect(routes, isNotEmpty);
    final best = routes.first;
    expect(best.segments, isNotEmpty);
    expect(best.originName, origin);
    expect(best.backendTotalFare, isNotNull);
    expect(best.backendTotalDuration, isNotNull);
    expect(best.numberOfTransfers, isNotNull);
    expect(best.recommendationScore, isNotNull);
    // Backend order is best-first; Flutter must not have re-ordered it.
    for (var i = 1; i < routes.length; i++) {
      expect(routes[i - 1].recommendationScore! >= routes[i].recommendationScore!, isTrue);
    }

    // Through the real repository (real API, no fakes).
    final dest = DestinationItem.fromJson(Map<String, dynamic>.from(dests.first as Map)); // real backend destination
    final repo = TouristRecommendationRepository();
    await repo.fetchRecommendations(
        destination: dest, originName: 'No Such Origin', preferenceProfile: 'recommended');
    expect(repo.status, RecommendationStatus.empty); // valid origin string, no routes → empty, no fallback
    expect(repo.recommendedRoutes, isEmpty);

    // Same repository, real destination + real origin → real ranked routes.
    final real = DestinationItem.fromJson(destJson!);
    expect(real.backendId, destId); // the Mongo _id is what the API needs (id is the slug)
    await repo.fetchRecommendations(destination: real, originName: origin);
    expect(repo.status, RecommendationStatus.success);
    expect(repo.recommendedRoutes.first.originName, origin);
    expect(repo.matches(originName: origin, destinationName: real.title), isTrue);
  });
}
