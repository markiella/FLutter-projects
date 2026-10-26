import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/services/directions_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/route_path_builder.dart';
import 'package:mobile_tourism_ai_app/core/services/walking_route_planner.dart';

class _FakeDirections extends DirectionsService {
  _FakeDirections({this.online = true});
  final bool online;
  final calls = <bool>[];

  @override
  Future<DirectionsRoute?> getRouteLine({required LatLng origin, required LatLng destination, bool walking = false}) async {
    calls.add(walking);
    if (!online) return null;
    final mid = LatLng((origin.latitude + destination.latitude) / 2, (origin.longitude + destination.longitude) / 2 + 0.0004);
    return DirectionsRoute(points: [origin, mid, destination], distanceMeters: 480, durationSeconds: 400);
  }
}

void main() {
  late OfflineNetwork net;
  const simbahan = LatLng(11.561471, 124.394612);
  // 600 m north of Simbahan: every starting point in Naval is farther than 500 m.
  const commuter = LatLng(11.566871, 124.394612);

  setUpAll(() {
    net = OfflineNetwork.fromGeoJson(
      File(OfflineNetwork.pointsAsset).readAsStringSync(),
      File(OfflineNetwork.legsAsset).readAsStringSync(),
    );
  });
  setUp(() {
    OfflineNetwork.walkingRangeMeters = 800;
    OfflineNetwork.mapStopRadiusMeters = 3000;
    OfflineNetwork.walkingKmh = 4.8;
  });

  group('the walk rule', () {
    test('a destination within W that is closer than the nearest terminal is walked', () {
      final walk = net.walkInstead(commuter, const LatLng(11.568671, 124.394612)); // 200 m north
      expect(walk, isNotNull);
      expect(walk!.destinationM, closeTo(200, 10));
      expect(walk.nearestM, greaterThan(walk.destinationM));
    });

    test('a terminal that is nearer than the destination keeps the transport chain', () {
      expect(net.walkInstead(simbahan, const LatLng(11.565071, 124.394612)), isNull); // 400 m away, Simbahan is at 0 m
    });

    test('beyond the walking range W it is never walked, even with no terminal nearby', () {
      expect(net.walkInstead(commuter, const LatLng(11.581871, 124.394612)), isNull); // 1.7 km
    });

    test('W is the admin setting: lower it and the same 200 m destination is no longer walked', () {
      const near = LatLng(11.568671, 124.394612); // 200 m north of the commuter
      expect(net.walkInstead(commuter, near), isNotNull);
      OfflineNetwork.walkingRangeMeters = 150;
      expect(net.walkInstead(commuter, near), isNull);
    });
  });

  group('which starting points a commuter sees', () {
    test('only those within the admin radius, and always the nearest', () {
      final all = net.startingPoints.length;
      final near = net.startingPointsNear(simbahan);
      expect(near.length, lessThan(all));
      expect(near.map((p) => p.name), contains('Simbahan'));
      OfflineNetwork.mapStopRadiusMeters = 100;
      final tight = net.startingPointsNear(const LatLng(11.65, 124.5)); // nowhere near a starting point
      expect(tight, hasLength(1)); // the nearest one is kept so the map is never empty
    });

    test('no known position: every starting point', () {
      expect(net.startingPointsNear(null), hasLength(net.startingPoints.length));
    });
  });

  group('the walking path', () {
    test('follows the pedestrian router, drawn as one green walking line, time at the admin walking speed', () async {
      final directions = _FakeDirections();
      final route = await WalkingRoutePlanner(directions: directions)
          .plan(start: commuter, destination: const LatLng(11.568671, 124.394612), nearestName: 'Simbahan', nearestMeters: 600);
      expect(directions.calls, [true]); // the walking (foot) router, not the car one
      expect(route.plan.segs.map((s) => s.kind), [RouteLineKind.walk]);
      expect(route.meters, 480);
      expect(route.minutes, 6); // 480 m at 4.8 km/h = 6 min
      expect(route.approximate, isFalse);
      expect(route.nearestName, 'Simbahan');
    });

    test('offline: a straight dashed line marked approximate, never invented streets', () async {
      final route = await WalkingRoutePlanner(directions: _FakeDirections(online: false))
          .plan(start: commuter, destination: const LatLng(11.568671, 124.394612), nearestName: 'Simbahan', nearestMeters: 600);
      expect(route.approximate, isTrue);
      expect(route.plan.points, hasLength(2));
      expect(route.plan.segs.single.unverified, isTrue);
      expect(route.meters, closeTo(200, 10));
    });
  });

  group('outside Biliran: the trip starts where the journey into Biliran ends', () {
    const tacloban = LatLng(11.2444, 125.0039);

    test('Tacloban is outside; the default arrival point (Bus/Van Terminal) reaches the land destinations', () {
      expect(net.isOutsideBiliran(tacloban), isTrue);
      final path = net.pathBetween('Bus/Van Terminal', 'Agta Beach Resort', toPosition: const LatLng(11.63892, 124.36154));
      expect(path, isNotNull);
      // The line begins in Naval at the terminal, nowhere near Tacloban, and never crosses the sea.
      expect(path!.segments.first.points.first.latitude, closeTo(11.5607, 0.001));
      expect(path.distanceMeters, lessThan(30000));
    });
  });
}
