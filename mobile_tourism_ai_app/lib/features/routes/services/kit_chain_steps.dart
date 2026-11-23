import 'dart:math' as math;

import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;

import '../../../core/services/offline_network.dart';
import '../../../data/transport/route_option.dart';
import '../../../data/transport/transport_route.dart';

/// Turns the bundled road network's chain — starting point → main road → junction → spur (→ trail)
/// → destination — into the steps a route shows, so a land trip reads the way it is travelled
/// ("Ride the bus/van/multicab to Talahid Junction 1, then walk 98 m to Agta Beach Resort")
/// instead of town to town. Fares and times are the kit's own estimates, prorated by the part of
/// each leg actually used.
///
/// Only land routes whose starting point and destination are both in the network are rewritten;
/// every other route (boat legs, Eat/Stay, places the kit does not know) is left exactly as the
/// server sent it, and the server's ranking, advisories and notes always stay.
class KitChainSteps {
  const KitChainSteps._();

  static const _fareSource = 'Estimate from town fares';

  /// Connectors shorter than this are the pin standing beside the road, not a walk.
  static const _minConnectorMeters = 60.0;
  static const _mainRoadMode = 'Bus / Van / Multicab';

  /// The chain for [path] as route steps, [origin] being the starting point and [destination] the
  /// destination's display name.
  static List<TransportRoute> stepsFor(NetworkPath path, {required String origin, required String destination}) {
    final segments = path.segments.where((s) => s.kind != NetworkLegKind.approach).toList();

    // The kit's short "pin to road" connectors are not steps of their own: under 60 m they are
    // just a pin standing beside the road. A longer stretch at the very end (a spur that stops
    // short of the destination's pin) becomes a "then walk about X m" note on the last step, a
    // longer one between the road and a spur becomes a "first walk X m" note on the spur, and a
    // longer one at the start (a starting point set back from the road) stays a walking step.
    var trailingWalkMeters = 0.0;
    if (segments.length > 1 && segments.last.kind == NetworkLegKind.connector) {
      final c = segments.removeLast();
      if (c.distanceMeters >= _minConnectorMeters) trailingWalkMeters = c.distanceMeters;
    }
    if (segments.length > 1 &&
        segments.first.kind == NetworkLegKind.connector &&
        segments.first.distanceMeters < _minConnectorMeters) {
      segments.removeAt(0);
    }
    final trailingNote = trailingWalkMeters > 0 ? ' Then walk about ${_metres(trailingWalkMeters)} to the entrance.' : '';

    final steps = <TransportRoute>[];
    var from = origin;
    var leadNote = ''; // a middle connector's "first walk X m", put on the step that follows it
    for (var i = 0; i < segments.length; i++) {
      final s = segments[i];
      final next = i + 1 < segments.length ? segments[i + 1] : null;
      final isLast = next == null;
      final isLeading = steps.isEmpty;
      if (s.kind == NetworkLegKind.connector && !isLeading) {
        if (s.distanceMeters >= _minConnectorMeters) {
          leadNote = 'First walk about ${_metres(s.distanceMeters)} from the road. ';
        }
        continue;
      }
      switch (s.kind) {
        case NetworkLegKind.mainRoad:
          final to = isLast ? destination : (next.fromName ?? path.junctionName ?? 'Main road');
          steps.add(TransportRoute(
            origin: from,
            destination: to,
            type: TransportType.other,
            rawMode: s.mode.isEmpty ? _mainRoadMode : s.mode,
            officialFare: s.fare.ceil(),
            durationMinutes: _minutes(s),
            fareSource: _fareSource,
            notes: leadNote +
                (isLast
                ? '${_metres(s.distanceMeters)} along the main road.$trailingNote'
                : '${_metres(s.distanceMeters)} along the main road. Get off at $to.'),
            needsReview: s.needsReview,
          ));
          from = to;
          leadNote = '';
        case NetworkLegKind.spur:
        case NetworkLegKind.trail:
        case NetworkLegKind.connector:
          final walking = s.kind != NetworkLegKind.spur || s.isWalking;
          final to = isLast ? destination : (s.toName ?? next.fromName ?? 'Main road');
          final distance = _metres(s.distanceMeters);
          steps.add(TransportRoute(
            origin: from, // where the previous step ended — the kit spells a trailhead two ways
            destination: to,
            type: walking ? TransportType.other : TransportType.habalHabal,
            rawMode: walking ? 'Walk' : s.mode,
            officialFare: walking || s.fareNegotiable ? 0 : s.fare.ceil(),
            durationMinutes: _minutes(s),
            fareSource: _fareSource,
            fareIsNegotiable: !walking && s.fareNegotiable,
            notes: leadNote +
                (walking
                    ? 'Walk about $distance.'
                    : 'About $distance by tricycle or habal-habal. Hire it for yourself (pakyaw) and agree on the fare before riding.') +
                (isLast ? trailingNote : ''),
            needsReview: s.needsReview,
          ));
          from = to;
          leadNote = '';
        case NetworkLegKind.approach:
          break; // filtered out above
      }
    }
    return steps;
  }

  /// The best route the phone can compose by itself from its copy of the road network, for when the server
  /// cannot be reached (F13: the best route works offline). Land trips only; null when the network cannot
  /// chain this pair. It is an estimate — boat schedules and advisories are not known offline.
  static RouteOption? offlineRoute(
    OfflineNetwork network, {
    required String origin,
    required String destination,
    LatLng? destinationPosition,
  }) {
    final path = network.pathBetween(origin, destination, toPosition: destinationPosition);
    if (path == null) return null;
    final steps = stepsFor(path, origin: origin, destination: destination);
    if (steps.isEmpty) return null;
    return RouteOption(
      id: 'offline:${origin.toLowerCase()}:${destination.toLowerCase()}',
      label: RouteLabel.recommended,
      description: 'Offline estimate',
      segments: steps,
      tags: const [],
      note: 'You are offline: this route is worked out on your phone from the saved road map. '
          'Fares and times are estimates, and advisories were not checked.',
      originName: origin,
      destinationName: destination,
      backendTotalFare: steps.fold<int>(0, (sum, s) => sum + s.officialFare),
      backendTotalDuration: steps.fold<int>(0, (sum, s) => sum + s.durationMinutes),
      numberOfTransfers: steps.length - 1,
      fareIsVariable: steps.any((s) => s.fareIsNegotiable),
      composed: true,
    );
  }

  /// [route] with its steps replaced by the chain for [origin] → [destination], or [route] itself
  /// when it has a sea leg or the network cannot chain this pair.
  static RouteOption apply(RouteOption route, OfflineNetwork network, {required String origin, required String destination}) {
    if (route.composed) return route; // the server already completed it from the same parts
    if (route.segments.any((s) => s.type.isWater)) return route;
    final path = network.pathBetween(origin, destination);
    if (path == null) return route;
    final steps = stepsFor(path, origin: origin, destination: destination);
    if (steps.isEmpty) return route;
    return route.withSteps(
      steps,
      totalFare: steps.fold(0, (sum, s) => sum + s.officialFare),
      totalDurationMinutes: steps.fold(0, (sum, s) => sum + s.durationMinutes),
      fareIsVariable: steps.any((s) => s.fareIsNegotiable),
    );
  }

  /// [apply] over a ranked list, keeping the server's order. Several server routes can
  /// become the same chain (they differed only in the town-to-town vehicle), so repeats are
  /// dropped — the first, best-ranked one stays.
  static List<RouteOption> applyAll(List<RouteOption> routes, OfflineNetwork network,
      {required String origin, required String destination}) {
    final seen = <String>{};
    final out = <RouteOption>[];
    for (final r in routes) {
      // A route the server already priced and timed is its own chain (the server composes land trips from the
      // same road network); re-chaining it here would drop its fares and times.
      final chained = r.journey != null ? r : apply(r, network, origin: origin, destination: destination);
      final key = identical(chained, r)
          ? r.id
          : [for (final s in chained.segments) '${s.origin}>${s.destination}>${s.rawMode}'].join('|');
      if (seen.add(key)) out.add(chained);
    }
    return out;
  }

  static int _minutes(NetworkSegment s) => math.max(1, s.minutes.round());

  /// "6.6 km", or whole metres under a kilometre ("98 m"; rounded to 10 m from 100 m up).
  static String _metres(double meters) {
    if (meters >= 1000) return '${(meters / 1000).toStringAsFixed(1)} km';
    return '${meters < 100 ? meters.round() : (meters / 10).round() * 10} m';
  }
}
