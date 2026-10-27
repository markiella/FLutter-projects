import 'dart:math' as math;

import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;

import '../../../core/services/offline_network.dart';
import '../models/starting_point_suggestion.dart';

/// Thesis Algorithm 1 run on the phone when the server can't be reached, for destinations in the
/// bundled road network ([OfflineNetwork]). Same stages and parameters as the server
/// (`startingPointSuggestion.service.js`), with two differences it says out loud in its messages:
/// reachability comes from the saved road map (no live advisories or published-route checks), and
/// distances are measured along that map instead of by the online routing servers.
class OfflineStartingPointSuggester {
  OfflineStartingPointSuggester(this.network, {Map<String, dynamic>? parameters})
      : _p = parameters ?? const {};

  final OfflineNetwork network;
  final Map<String, dynamic> _p;

  // The paper's defaults (Tables 4.6 / 4.7), used until the admin's values were saved once online.
  double get _farThresholdM => _num('farThresholdM', 800);
  int get _candidateCount => _num('candidateCount', 5).round();
  double get _maxAccuracyM => _num('maxAccuracyM', 30);
  double get _maxFixAgeSeconds => _num('maxFixAgeSeconds', 8);
  double _speed(String key, double fallback) =>
      ((_p['speeds'] as Map?)?[key] as num?)?.toDouble() ?? fallback;

  double _num(String key, double fallback) => (_p[key] as num?)?.toDouble() ?? fallback;

  static const offlineMessage =
      'You are offline: distances are measured along the saved road map, and advisories may be outdated.';
  // The texts the tourist sees. These are the starting values; the admin's edited versions (saved with the algorithm
  // parameters) replace them through [applyTexts].
  static String estimateNote =
      'Travel times and fares are average estimates, not guarantees; they vary with traffic, weather, sea conditions, waiting time and negotiation.';
  static String roadsideMessage =
      'You can also walk to the nearest point on the main highway (Biliran Circumferential Road) and wait for a passing bus, van, multicab, tricycle, or habal-habal going toward your destination.';
  static List<String> roadsideTips = [
    'Wait on a well-lit part of the road, near houses or residences.',
    'Choose a fairly straight stretch where drivers can see you early.',
    'Avoid waiting on curves or narrow parts of the road.',
  ];

  /// Takes the texts out of the public algorithm parameters; a missing or blank text keeps the current one.
  static void applyTexts(Map<String, dynamic> parameters) {
    String? text(String key) {
      final v = (parameters[key] as String?)?.trim();
      return v != null && v.isNotEmpty ? v : null;
    }

    estimateNote = text('estimateNote') ?? estimateNote;
    roadsideMessage = text('roadsideMessage') ?? roadsideMessage;
    final tips = parameters['roadsideTips'];
    if (tips is List) roadsideTips = [for (final t in tips) if (t is String && t.trim().isNotEmpty) t.trim()];
  }

  /// Null when [destinationName] is not in the bundled network (island destinations, Eat/Stay…) —
  /// the caller then keeps its existing fallback.
  StartingPointSuggestion? suggest({
    required String destinationName,
    LatLng? destinationPosition,
    LatLng? position,
    double? accuracyMeters,
    DateTime? fixTime,
    DateTime? now,
  }) {
    if (!network.hasDestination(destinationName) &&
        (destinationPosition == null || !network.canReachByRoad(destinationPosition))) {
      return null;
    }

    // Stage 1 — reachability: starting points joined to the destination by land.
    final reachable = <({NetworkStartingPoint point, int transfers})>[
      for (final p in network.startingPoints)
        if (network.pathBetween(p.name, destinationName, toPosition: destinationPosition) case final path?)
          (point: p, transfers: _transfers(path)),
    ];
    if (reachable.isEmpty) {
      return StartingPointSuggestion(
        status: SuggestionStatus.noSupportedRoute,
        message: '$destinationName has no supported public transport route yet. $offlineMessage',
        estimateNote: estimateNote,
      );
    }

    // Stage 2 — position check.
    if (position == null) {
      final sorted = [...reachable]..sort((a, b) {
          final byName = a.point.name.compareTo(b.point.name);
          return byName != 0 ? byName : a.point.municipality.compareTo(b.point.municipality);
        });
      return StartingPointSuggestion(
        status: SuggestionStatus.noPosition,
        message: 'Location unavailable. Choose a starting point from the list or set your location manually. '
            '$offlineMessage',
        availablePoints: [for (final c in sorted) _shape(c.point, 0, c.transfers)],
        estimateNote: estimateNote,
      );
    }
    final ageSeconds =
        fixTime == null ? 0 : (now ?? DateTime.now()).difference(fixTime).inMilliseconds / 1000;
    if ((accuracyMeters ?? 0) > _maxAccuracyM || ageSeconds > _maxFixAgeSeconds) {
      return StartingPointSuggestion(
        status: SuggestionStatus.refreshLocation,
        message: 'Your location is not precise or recent enough. Refresh your location or set it manually. '
            '$offlineMessage',
        estimateNote: estimateNote,
      );
    }

    // Stage 3 — straight-line order (ties: fewer transfers, then name), keep k, re-rank by road.
    final candidates = [
      for (final c in reachable) (point: c.point, transfers: c.transfers, straightM: _meters(position, c.point.position)),
    ]..sort((a, b) {
        final byDistance = a.straightM.compareTo(b.straightM);
        if (byDistance != 0) return byDistance;
        final byTransfers = a.transfers.compareTo(b.transfers);
        return byTransfers != 0 ? byTransfers : a.point.name.compareTo(b.point.name);
      });
    final top = candidates.take(math.max(1, _candidateCount)).toList();
    final road = network.roadMetersFrom(position);
    double rankM(({NetworkStartingPoint point, int transfers, double straightM}) c) =>
        road[c.point.name.trim().toLowerCase()] ?? c.straightM;
    top.sort((a, b) {
      final byRoad = rankM(a).compareTo(rankM(b));
      if (byRoad != 0) return byRoad;
      final byTransfers = a.transfers.compareTo(b.transfers);
      return byTransfers != 0 ? byTransfers : a.point.name.compareTo(b.point.name);
    });

    // Stage 4 — suggestion and far warning.
    final n = top.first;
    final far = n.straightM > _farThresholdM;
    final messages = [
      if (far) ...[
        '${n.point.name} is ${(n.straightM / 1000).toStringAsFixed(1)} km away; motorized access is advised.',
        roadsideMessage,
      ],
      offlineMessage,
    ];

    // Stage 5 — access options: distance ÷ the mode's speed v(m).
    final nRoad = rankM(n);
    AccessOption option(String mode, double kmh) => AccessOption(
          mode: mode,
          distanceM: nRoad.roundToDouble(),
          timeMinutes: math.max(1, (nRoad / 1000 / kmh * 60).round()),
          isStraightLine: false,
        );

    return StartingPointSuggestion(
      status: SuggestionStatus.ok,
      flags: [if (far) ...['FAR', 'ROADSIDE_WAITING']],
      messages: messages,
      suggested: _shape(
        n.point,
        nRoad,
        n.transfers,
        accessOptions: [
          option('walking', _speed('walking', 4.8)),
          option('sikad-sikad', _speed('sikadSikad', 10)),
          option('motorcycle', _speed('motorcycle', 40)),
        ],
        roadsideTips: far ? List.of(roadsideTips) : const [],
      ),
      alternatives: [for (final c in top.skip(1)) _shape(c.point, rankM(c), c.transfers)],
      estimateNote: estimateNote,
    );
  }

  /// Rides after the first one: each main-road stretch, spur and trail is one leg of the trip.
  static int _transfers(NetworkPath path) {
    final legs = path.segments
        .where((s) => s.kind == NetworkLegKind.mainRoad || s.kind == NetworkLegKind.spur || s.kind == NetworkLegKind.trail)
        .length;
    return math.max(0, legs - 1);
  }

  static SuggestedPoint _shape(NetworkStartingPoint p, double distanceM, int transfers,
          {List<AccessOption> accessOptions = const [], List<String> roadsideTips = const []}) =>
      SuggestedPoint(
        name: p.name,
        municipality: p.municipality,
        type: p.type,
        latitude: p.position.latitude,
        longitude: p.position.longitude,
        distanceM: distanceM.roundToDouble(),
        isStraightLine: false,
        transfers: transfers,
        accessOptions: accessOptions,
        roadsideTips: roadsideTips,
      );

  static double _meters(LatLng a, LatLng b) {
    const r = 6371000.0;
    double rad(double d) => d * math.pi / 180;
    final dLat = rad(b.latitude - a.latitude);
    final dLng = rad(b.longitude - a.longitude);
    final h = math.pow(math.sin(dLat / 2), 2) +
        math.cos(rad(a.latitude)) * math.cos(rad(b.latitude)) * math.pow(math.sin(dLng / 2), 2);
    return 2 * r * math.asin(math.sqrt(h));
  }
}
