import 'dart:math' as math;

import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;

import 'directions_service.dart';
import 'offline_network.dart';
import 'route_path_builder.dart';

/// The Map tab's route for Personal transport (own car or motorbike): drive on the real streets from where the
/// tourist is, then walk the last stretch a vehicle cannot use. No starting points or junction waits — those are
/// for commuters.
class PersonalRoute {
  const PersonalRoute({
    required this.plan,
    required this.driveMeters,
    required this.driveSeconds,
    required this.walkMeters,
    required this.walkSeconds,
    required this.approximate,
    this.parkNear,
  });

  final RoutePlan plan;
  final double driveMeters;
  final double driveSeconds;
  final double walkMeters;
  final double walkSeconds;

  /// True when the street router could not be reached and the line is the bundled road network instead.
  final bool approximate;

  /// Where the walk begins (the junction or road end), when the network names it.
  final String? parkNear;
}

class PersonalRoutePlanner {
  PersonalRoutePlanner({required this.directions, required this.network});

  final DirectionsService directions;
  final OfflineNetwork? network;

  /// Walking pace used when the foot router gives no time (≈ 4.5 km/h).
  static const walkMetersPerSecond = 1.25;

  /// A destination farther than this from where the drive ends gets a walking line.
  static const walkGapMeters = 30.0;

  Future<PersonalRoute?> plan({
    required LatLng start,
    required String destinationName,
    required LatLng destination,
  }) async {
    // 1. Where the vehicle has to stop: the start of the walking-only end of the network path (a footpath spur,
    //    a trail, the last few metres from the road to the pin). Without network data: the destination itself.
    final path = _networkPath(start, destinationName, destination);
    final tail = <NetworkSegment>[];
    if (path != null) {
      for (final s in path.segments.reversed) {
        if (_walkOnly(s)) {
          tail.insert(0, s);
        } else {
          break;
        }
      }
    }
    // Only a footpath someone actually drew (a walking spur or a trail) means the car must stop there. A bare
    // connector is just a straight line from the bundled MAIN road to the pin — the network has no town streets,
    // so for a place in town it would park the car on the main road and walk straight across blocks. In that case
    // drive to the pin itself and let the street router find the nearest street.
    if (!tail.any((s) => s.kind == NetworkLegKind.trail || s.kind == NetworkLegKind.spur)) tail.clear();
    final walkPoints = <LatLng>[for (final s in tail) ...s.points];
    final driveTarget = walkPoints.isNotEmpty ? walkPoints.first : destination;
    final parkNear = tail.isNotEmpty ? path?.junctionName : null;

    // 2. The drive, on the real streets.
    final drive = await directions.getRouteLine(origin: start, destination: driveTarget);
    if (drive == null) return _offline(path);

    // 3. The walk: the network's own footpath when there is one, else the foot router, else a straight
    //    (dashed, unverified) line — but only when the destination is not already where the drive ends.
    var walk = <LatLng>[];
    var walkSeconds = 0.0;
    var walkVerified = true;
    final driveEnd = drive.points.last;
    if (walkPoints.isNotEmpty) {
      walk = [driveEnd, ...walkPoints];
      walkSeconds = _length(walk) / walkMetersPerSecond;
    } else if (_meters(driveEnd, destination) > walkGapMeters) {
      final foot = await directions.getRouteLine(origin: driveEnd, destination: destination, walking: true);
      if (foot != null) {
        walk = [driveEnd, ...foot.points.skip(1)];
        walkSeconds = foot.durationSeconds > 0 ? foot.durationSeconds : _length(walk) / walkMetersPerSecond;
      } else {
        walk = [driveEnd, destination];
        walkSeconds = _length(walk) / walkMetersPerSecond;
        walkVerified = false;
      }
    }

    final points = <LatLng>[...drive.points];
    final segs = <RouteSegment>[RouteSegment(0, points.length - 1, false, kind: RouteLineKind.road)];
    if (walk.length >= 2) {
      final from = points.length - 1;
      points.addAll(walk.skip(1));
      segs.add(RouteSegment(from, points.length - 1, false, kind: RouteLineKind.walk, unverified: !walkVerified));
    }
    return PersonalRoute(
      plan: RoutePlan(points, segs, junctionName: parkNear),
      driveMeters: drive.distanceMeters > 0 ? drive.distanceMeters : _length(drive.points),
      driveSeconds: drive.durationSeconds,
      walkMeters: walk.length >= 2 ? _length(walk) : 0,
      walkSeconds: walkSeconds,
      approximate: false,
      parkNear: parkNear,
    );
  }

  /// Offline: the bundled road network from the tourist's own road entry, without any waiting spot or pin.
  PersonalRoute? _offline(NetworkPath? path) {
    if (path == null || path.segments.isEmpty) return null;
    final full = RoutePlan.fromNetwork(path);
    var drive = 0.0, walk = 0.0;
    for (final s in path.segments) {
      if (_walkOnly(s) || s.kind == NetworkLegKind.approach) {
        walk += s.distanceMeters;
      } else {
        drive += s.distanceMeters;
      }
    }
    return PersonalRoute(
      plan: RoutePlan(full.points, full.segs, junctionName: path.junctionName),
      driveMeters: drive,
      driveSeconds: 0,
      walkMeters: walk,
      walkSeconds: walk / walkMetersPerSecond,
      approximate: true,
      parkNear: path.junctionName,
    );
  }

  NetworkPath? _networkPath(LatLng start, String name, LatLng position) {
    final net = network;
    if (net == null) return null;
    try {
      final trips = net.tripsFromPosition(start, name, toPosition: position);
      return trips.roadside ?? trips.viaStartingPoint;
    } catch (_) {
      return null;
    }
  }

  static bool _walkOnly(NetworkSegment s) =>
      s.kind == NetworkLegKind.trail ||
      s.kind == NetworkLegKind.connector ||
      (s.kind == NetworkLegKind.spur && s.isWalking);

  static double _length(List<LatLng> line) {
    var total = 0.0;
    for (var i = 1; i < line.length; i++) {
      total += _meters(line[i - 1], line[i]);
    }
    return total;
  }

  static double _meters(LatLng a, LatLng b) {
    const r = 6371000.0;
    final dLat = (b.latitude - a.latitude) * math.pi / 180;
    final dLon = (b.longitude - a.longitude) * math.pi / 180;
    final h = math.pow(math.sin(dLat / 2), 2) +
        math.cos(a.latitude * math.pi / 180) * math.cos(b.latitude * math.pi / 180) * math.pow(math.sin(dLon / 2), 2);
    return 2 * r * math.asin(math.sqrt(h));
  }
}
