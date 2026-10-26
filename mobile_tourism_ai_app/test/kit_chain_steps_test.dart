import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart' show Icons;
import 'package:mobile_tourism_ai_app/core/network/api_exception.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/data/transport/route_option.dart';
import 'package:mobile_tourism_ai_app/data/transport/transport_route.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/kit_chain_steps.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';

/// The server's town-to-town steps for a route (what the result screen showed before).
RouteOption serverRoute(String id, List<TransportRoute> steps, {String? note}) => RouteOption(
      id: id,
      label: RouteLabel.recommended,
      description: 'd',
      segments: steps,
      tags: const ['Budget Friendly'],
      note: note,
      recommendationScore: 91.5,
      backendTotalFare: 0,
      backendTotalDuration: 13,
      numberOfTransfers: 1,
      safetyStatus: 'safe',
    );

TransportRoute townStep(String from, String to, TransportType type) => TransportRoute(
      origin: from,
      destination: to,
      type: type,
      officialFare: 0,
      durationMinutes: 9,
      fareIsNegotiable: true,
    );

void main() {
  late OfflineNetwork net;

  setUpAll(() {
    net = OfflineNetwork.fromGeoJson(
      File(OfflineNetwork.pointsAsset).readAsStringSync(),
      File(OfflineNetwork.legsAsset).readAsStringSync(),
    );
  });

  test('a walking spur: main road to the junction, then walk — with kit fares and times', () {
    final route = serverRoute('r1', [
      townStep('Naval', 'Almeria', TransportType.multicab),
      townStep('Almeria', 'Agta Beach Resort', TransportType.habalHabal),
    ]);
    final chained = KitChainSteps.apply(route, net, origin: 'Talahid', destination: 'Agta Beach Resort');

    final steps = chained.segments;
    expect(steps.map((s) => '${s.origin} → ${s.destination}'),
        ['Talahid → Talahid Junction 1', 'Talahid Junction 1 → Agta Beach Resort']);
    expect(steps.first.rawMode, 'Bus / Van / Multicab');
    expect(steps.first.notes, contains('Get off at Talahid Junction 1'));
    expect(steps.last.rawMode, 'Walk');
    expect(steps.last.officialFare, 0);
    expect(steps.last.fareIsNegotiable, isFalse);
    // S01 is 98 m; the junction's pin stands ~12 m from the road, so the walk is about 110 m.
    final walked = int.parse(RegExp(r'(\d+) m').firstMatch(steps.last.notes!)!.group(1)!);
    expect(walked, inInclusiveRange(90, 130));

    // Everything except the steps and totals is the server's.
    expect(chained.id, 'r1');
    expect(chained.recommendationScore, 91.5);
    expect(chained.tags, ['Budget Friendly']);
    expect(chained.safetyStatus, 'safe');
    expect(chained.totalFare, steps.fold<int>(0, (sum, s) => sum + s.officialFare));
    expect(chained.totalDurationMinutes, steps.fold<int>(0, (sum, s) => sum + s.durationMinutes));
    expect(chained.transfers, 1);
    expect(chained.fareIsVariable, isFalse);
  });

  test('a pakyaw spur: negotiated fare, hire-for-yourself advice, fare varies overall', () {
    final route = serverRoute('r2', [townStep('Naval', 'Ulan-ulan Falls', TransportType.habalHabal)]);
    final chained = KitChainSteps.apply(route, net, origin: 'Bus/Van Terminal', destination: 'Ulan-ulan Falls');

    final spur = chained.segments.firstWhere((s) => s.type == TransportType.habalHabal);
    expect(spur.type, TransportType.habalHabal);
    expect(spur.fareIsNegotiable, isTrue);
    expect(spur.officialFare, 0);
    expect(spur.notes, contains('pakyaw'));
    expect(spur.origin, 'Jamorawon Junction 1');
    expect(chained.fareIsVariable, isTrue);
    expect(chained.segments.first.officialFare, greaterThan(0));
  });

  test('a trail past the end of the road is its own walking step, marked not yet verified', () {
    final route = serverRoute('r3', [townStep('Kawayan', 'Mt. Camp Beben', TransportType.habalHabal)]);
    final chained = KitChainSteps.apply(route, net, origin: 'Kawayan Terminal', destination: 'Mt. Camp Beben');

    final trail = chained.segments.last;
    expect(trail.destination, 'Mt. Camp Beben');
    expect(trail.rawMode, 'Walk');
    expect(trail.needsReview, isTrue);
    expect(chained.segments.map((s) => s.rawMode), contains('Walk'));
    expect(chained.segments.any((s) => s.type == TransportType.habalHabal), isTrue); // the spur to the road end
    // Each step starts where the previous one ended.
    for (var i = 1; i < chained.segments.length; i++) {
      expect(chained.segments[i].origin, chained.segments[i - 1].destination);
    }
  });

  test('routes the network cannot chain are left exactly as the server sent them', () {
    final boat = serverRoute('b', [
      townStep('Kawayan', 'Kawayan Port', TransportType.multicab),
      townStep('Kawayan Port', 'Sambawan Island', TransportType.boatCharter),
    ]);
    expect(identical(KitChainSteps.apply(boat, net, origin: 'Talahid', destination: 'Agta Beach Resort'), boat), isTrue);

    final unknown = serverRoute('u', [townStep('Naval', 'Some Eatery', TransportType.multicab)]);
    expect(identical(KitChainSteps.apply(unknown, net, origin: 'Talahid', destination: 'Some Eatery'), unknown), isTrue);
    expect(identical(KitChainSteps.apply(unknown, net, origin: 'Nowhere', destination: 'Agta Beach Resort'), unknown), isTrue);
  });

  test('alternatives that become the same chain are listed once, in the server\'s order', () {
    final a = serverRoute('first', [townStep('Naval', 'Agta Beach Resort', TransportType.multicab)]);
    final b = serverRoute('second', [townStep('Naval', 'Agta Beach Resort', TransportType.van)]);
    final boat = serverRoute('boat', [townStep('Kawayan Port', 'Sambawan Island', TransportType.boat)]);
    final out = KitChainSteps.applyAll([a, b, boat], net, origin: 'Talahid', destination: 'Agta Beach Resort');
    expect(out.map((r) => r.id), ['first', 'boat']);
  });

  test('walking and the shared road ride get their own icon, and the road ride the traveller tip (F12)', () {
    final route = serverRoute('r', [townStep('Naval', 'Agta Beach Resort', TransportType.multicab)]);
    final chained = KitChainSteps.apply(route, net, origin: 'Talahid', destination: 'Agta Beach Resort');
    final ride = chained.segments.first;
    final walk = chained.segments.last;
    expect(walk.isWalk, isTrue);
    expect(walk.icon, Icons.directions_walk_rounded);
    expect(ride.isRoadTransport, isTrue);
    expect(ride.icon, TransportType.multicab.icon);
    expect(ride.tip, contains('informal'));
    expect(walk.tip, isNull);
    // A pakyaw spur keeps the habal-habal tip about negotiating.
    final pakyaw = KitChainSteps.apply(serverRoute('p', [townStep('Naval', 'Ulan-ulan Falls', TransportType.habalHabal)]), net,
        origin: 'Bus/Van Terminal', destination: 'Ulan-ulan Falls');
    expect(pakyaw.segments.last.tip, contains('negotiable'));
  });

  test('offline route from the phone: land trips only, estimate noted, steps and totals present', () {
    final route = KitChainSteps.offlineRoute(net, origin: 'Talahid', destination: 'Agta Beach Resort')!;
    expect(route.composed, isTrue);
    expect(route.note, contains('offline'));
    expect(route.segments.map((s) => s.destination), ['Talahid Junction 1', 'Agta Beach Resort']);
    expect(route.totalFare, route.segments.fold<int>(0, (sum, s) => sum + s.officialFare));
    expect(route.totalDurationMinutes, greaterThan(0));
    expect(KitChainSteps.offlineRoute(net, origin: 'Talahid', destination: 'Sambawan Island'), isNull);
    expect(KitChainSteps.offlineRoute(net, origin: 'Nowhere', destination: 'Agta Beach Resort'), isNull);
  });

  group('recommendation repository', () {
    DestinationItem agta() => DestinationItem.fromJson({
          '_id': 'dest-1',
          'name': 'Agta Beach Resort',
          'category': 'Beach, Pool',
          'location': {'municipality': 'Almeria'},
          'geoJson': {'type': 'Point', 'coordinates': [124.3, 11.6]},
        });

    test('uses the chain when the network is loaded, and the server steps when it is not', () async {
      final api = _FakeApi([serverRoute('r', [townStep('Naval', 'Agta Beach Resort', TransportType.multicab)])]);

      final withNet = TouristRecommendationRepository(apiService: api, network: () => net);
      await withNet.fetchDirectRoute(destination: agta(), originName: 'Talahid');
      expect(withNet.recommendedRoutes.single.segments.last.rawMode, 'Walk');

      final withoutNet = TouristRecommendationRepository(apiService: api, network: () => null);
      await withoutNet.fetchDirectRoute(destination: agta(), originName: 'Talahid');
      expect(withoutNet.recommendedRoutes.single.segments.single.destination, 'Agta Beach Resort');
      expect(withoutNet.recommendedRoutes.single.segments.single.type, TransportType.multicab);
    });

    test('with no signal (F13) the best route is composed on the phone; any other failure is still an error', () async {
      final offline = TouristRecommendationRepository(
        apiService: _ThrowingApi(const ApiException(message: 'no signal', type: ApiExceptionType.networkError)),
        network: () => net,
      );
      await offline.fetchDirectRoute(destination: agta(), originName: 'Talahid');
      expect(offline.status, RecommendationStatus.success);
      expect(offline.usedOfflineRoute, isTrue);
      expect(offline.recommendedRoutes.single.segments.last.rawMode, 'Walk');
      expect(offline.error, isNull);

      // A server error is not "offline": the tourist is told, no made-up route.
      final broken = TouristRecommendationRepository(
        apiService: _ThrowingApi(const ApiException(message: 'boom', statusCode: 500, type: ApiExceptionType.serverError)),
        network: () => net,
      );
      await broken.fetchDirectRoute(destination: agta(), originName: 'Talahid');
      expect(broken.status, RecommendationStatus.error);
      expect(broken.usedOfflineRoute, isFalse);

      // No saved network on the phone either: still an error, not an invented route.
      final noNetwork = TouristRecommendationRepository(
        apiService: _ThrowingApi(const ApiException(message: 'no signal', type: ApiExceptionType.networkError)),
        network: () => null,
      );
      await noNetwork.fetchDirectRoute(destination: agta(), originName: 'Talahid');
      expect(noNetwork.status, RecommendationStatus.error);
    });
  });
}

class _ThrowingApi extends RecommendationApiService {
  _ThrowingApi(this.error);
  final ApiException error;

  @override
  Future<List<RouteOption>> getRankedRoutes({
    required String originName,
    required String destinationId,
    DateTime? travelDate,
  }) async =>
      throw error;
}

class _FakeApi extends RecommendationApiService {
  _FakeApi(this.routes);
  final List<RouteOption> routes;

  @override
  Future<List<RouteOption>> getRankedRoutes({
    required String originName,
    required String destinationId,
    DateTime? travelDate,
  }) async =>
      routes;
}
