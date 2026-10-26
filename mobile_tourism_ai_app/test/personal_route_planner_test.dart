import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/services/directions_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/personal_route_planner.dart';
import 'package:mobile_tourism_ai_app/core/services/route_path_builder.dart';

/// Answers like the street router: a 3-point line from origin to destination, or nothing when offline.
class _FakeDirections extends DirectionsService {
  _FakeDirections({this.online = true});
  final bool online;
  final calls = <({LatLng from, LatLng to, bool walking})>[];

  @override
  Future<DirectionsRoute?> getRouteLine({required LatLng origin, required LatLng destination, bool walking = false}) async {
    calls.add((from: origin, to: destination, walking: walking));
    if (!online) return null;
    final mid = LatLng((origin.latitude + destination.latitude) / 2 + 0.001, (origin.longitude + destination.longitude) / 2);
    return DirectionsRoute(points: [origin, mid, destination], distanceMeters: 12000, durationSeconds: 1200);
  }
}

void main() {
  late OfflineNetwork net;
  const simbahan = LatLng(11.56147, 124.39461); // Naval
  const agta = LatLng(11.63892, 124.36154); // Agta Beach Resort (walking spur S01 from Talahid Junction 1)

  setUpAll(() {
    net = OfflineNetwork.fromGeoJson(
      File(OfflineNetwork.pointsAsset).readAsStringSync(),
      File(OfflineNetwork.legsAsset).readAsStringSync(),
    );
  });

  test('drives the real streets to where the footpath starts, then walks the footpath', () async {
    final directions = _FakeDirections();
    final route = (await PersonalRoutePlanner(directions: directions, network: net)
        .plan(start: simbahan, destinationName: 'Agta Beach Resort', destination: agta))!;

    expect(route.approximate, isFalse);
    // One drive request, from the tourist to the start of the walking part (not to the beach itself).
    expect(directions.calls, hasLength(1));
    expect(directions.calls.single.from, simbahan);
    expect(directions.calls.single.walking, isFalse);
    expect(directions.calls.single.to, isNot(agta));
    // Drawn as a road line then a walking line ending at the destination; no starting point or waiting pin.
    expect(route.plan.segs.map((s) => s.kind), [RouteLineKind.road, RouteLineKind.walk]);
    expect(route.plan.points.last.latitude, closeTo(agta.latitude, 0.0005));
    expect(route.plan.boarding, isNull);
    expect(route.driveMeters, 12000);
    expect(route.walkMeters, greaterThan(50));
    expect(route.parkNear, 'Talahid Junction 1');
  });

  test('a destination where the drive ends gets no walking line', () async {
    final directions = _FakeDirections();
    // Without network data the drive goes to the pin itself; the street router reaches it, so there is no walk.
    final route = (await PersonalRoutePlanner(directions: directions, network: null)
        .plan(start: simbahan, destinationName: 'Agta Beach Resort', destination: agta))!;
    expect(route.plan.segs.map((s) => s.kind), [RouteLineKind.road]);
    expect(route.walkMeters, 0);
    expect(directions.calls.single.to, agta);
  });

  test('offline it falls back to the bundled road network and says it is approximate', () async {
    final route = (await PersonalRoutePlanner(directions: _FakeDirections(online: false), network: net)
        .plan(start: simbahan, destinationName: 'Agta Beach Resort', destination: agta))!;
    expect(route.approximate, isTrue);
    expect(route.plan.boarding, isNull); // no waiting pin for a driver
    expect(route.driveMeters, greaterThan(5000));
    expect(route.walkMeters, greaterThan(0));
  });

  test('offline with no network data either: nothing to draw', () async {
    final route = await PersonalRoutePlanner(directions: _FakeDirections(online: false), network: null)
        .plan(start: simbahan, destinationName: 'Agta Beach Resort', destination: agta);
    expect(route, isNull);
  });

  test('a place in town that only the main road reaches drives to the place on the streets, not to the main road', () async {
    // A snack bar in Naval, 343 m from the bundled main road but next to a town street.
    const snackBar = LatLng(11.5660, 124.3975);
    const user = LatLng(11.5650, 124.3925);
    final directions = _FakeDirections();
    final route = (await PersonalRoutePlanner(directions: directions, network: net)
        .plan(start: user, destinationName: 'Streetbites Snack Bar', destination: snackBar))!;
    expect(directions.calls.first.to, snackBar); // the drive goes to the place itself
    expect(route.plan.segs.map((s) => s.kind), [RouteLineKind.road]); // and arrives: no walk across blocks
    expect(route.walkMeters, 0);
  });
}
