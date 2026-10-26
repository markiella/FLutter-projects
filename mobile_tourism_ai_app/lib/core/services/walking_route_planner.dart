import 'dart:math' as math;

import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;

import 'directions_service.dart';
import 'offline_network.dart';
import 'route_path_builder.dart';

/// The commuter's walk straight to a destination that is closer than the nearest terminal: the pedestrian route
/// from the live location (it may follow a highway or go against a one-way street, because people walk there).
class WalkingRoute {
  const WalkingRoute({
    required this.plan,
    required this.meters,
    required this.minutes,
    required this.approximate,
    required this.nearestName,
    required this.nearestMeters,
  });

  final RoutePlan plan;
  final double meters;
  final int minutes;

  /// True when the walking router could not be reached: a straight dashed line instead of streets.
  final bool approximate;

  /// The terminal / shed that is farther away than the destination, for the message.
  final String nearestName;
  final double nearestMeters;
}

class WalkingRoutePlanner {
  WalkingRoutePlanner({required this.directions});

  final DirectionsService directions;

  Future<WalkingRoute> plan({
    required LatLng start,
    required LatLng destination,
    required String nearestName,
    required double nearestMeters,
  }) async {
    final foot = await directions.getRouteLine(origin: start, destination: destination, walking: true);
    final points = foot?.points ?? [start, destination];
    final meters = foot != null && foot.distanceMeters > 0 ? foot.distanceMeters : _straight(start, destination);
    // The admin's walking speed, not the router's own pace, the same way the thesis computes time (distance ÷ v).
    final minutes = (meters / (OfflineNetwork.walkingKmh * 1000 / 60)).ceil().clamp(1, 1000);
    return WalkingRoute(
      plan: RoutePlan(points, [RouteSegment(0, points.length - 1, false, kind: RouteLineKind.walk, unverified: foot == null)]),
      meters: meters,
      minutes: minutes,
      approximate: foot == null,
      nearestName: nearestName,
      nearestMeters: nearestMeters,
    );
  }

  static double _straight(LatLng a, LatLng b) {
    final dx = (b.longitude - a.longitude) * 109000;
    final dy = (b.latitude - a.latitude) * 111320;
    return math.sqrt(dx * dx + dy * dy);
  }
}
