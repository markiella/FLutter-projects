import 'dart:collection';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:shared_preferences/shared_preferences.dart';

/// What a stretch of a [NetworkPath] is: the main road (bus/van/multicab), a spur from a junction to
/// a destination (walk or pakyaw), a walking trail past the end of a road, a short straight
/// connector between a pin and the road it stands next to, or — when the tourist is far from
/// Biliran's roads (e.g. still off the island) — a straight approach line to the nearest starting
/// point, which is a direction, not a route.
enum NetworkLegKind { mainRoad, spur, trail, connector, approach }

/// One stretch of a [NetworkPath], drawn as one line.
class NetworkSegment {
  const NetworkSegment({
    required this.kind,
    required this.legIds,
    required this.mode,
    required this.points,
    required this.distanceMeters,
    this.needsReview = false,
    this.fare = 0,
    this.fareNegotiable = false,
    this.minutes = 0,
    this.fromName,
    this.toName,
  });

  final NetworkLegKind kind;

  /// The kit's own names for where a spur or trail starts and ends (e.g. "Talahid Junction 1" →
  /// "Agta Beach Resort"). Null for main-road and connector stretches.
  final String? fromName;
  final String? toName;

  /// Kit leg ids this stretch was cut from (M01…, S03, T01). Empty for connectors.
  final List<String> legIds;

  /// The kit's transport mode text, e.g. "Bus / Van / Multicab", "Walking",
  /// "Tricycle / Habal-habal (pakyaw)".
  final String mode;
  final List<LatLng> points;
  final double distanceMeters;

  /// The kit marks some traced paths as drafted and not yet checked on the ground.
  final bool needsReview;

  /// Estimated fare in pesos for this stretch (the kit's leg fare, prorated by the distance used
  /// when the stretch is only part of a leg), and whether it is negotiated (pakyaw) instead.
  final double fare;
  final bool fareNegotiable;

  /// Estimated travel time in minutes (the middle of the kit's range, prorated the same way).
  final double minutes;

  bool get isWalking => mode.toLowerCase().startsWith('walk');
}

/// A starting point in the bundled network (same names as the server's starting points).
class NetworkStartingPoint {
  const NetworkStartingPoint({
    required this.name,
    required this.municipality,
    required this.position,
    this.type,
  });

  final String name;
  final String municipality;
  final String? type;
  final LatLng position;
}

/// Where a tourist who is not at a starting point begins the trip: at a [startingPoint] (the way there is
/// shown first, then the trip) or at a spot by the [roadside] where a passing vehicle can be flagged down.
enum BoardingKind { startingPoint, roadside }

/// Starting point → main road (cut at the junction) → spur → destination.
class NetworkPath {
  const NetworkPath({
    required this.segments,
    this.junctionName,
    this.approachTo,
    this.boarding,
    this.boardingPlace,
    this.boardingPoint,
  });

  final List<NetworkSegment> segments;

  /// The junction where the main road is left for the spur (null when the trip never leaves it).
  final String? junctionName;

  /// When the tourist was far from Biliran's roads: the starting point the approach line goes to.
  final String? approachTo;

  /// Only for a trip that starts from the tourist's own position: where it begins ([boarding]), the name of
  /// that place — a starting point or a junction; null for a bare spot on the road — and its position.
  final BoardingKind? boarding;
  final String? boardingPlace;
  final LatLng? boardingPoint;

  /// Length of the straight approach line (0 when the tourist was already near the road).
  double get approachMeters => segments
      .where((s) => s.kind == NetworkLegKind.approach)
      .fold(0, (sum, s) => sum + s.distanceMeters);

  double get distanceMeters => segments.fold(0, (sum, s) => sum + s.distanceMeters);

  double get mainRoadMeters => segments
      .where((s) => s.kind == NetworkLegKind.mainRoad)
      .fold(0, (sum, s) => sum + s.distanceMeters);

  List<LatLng> get points => [
        for (var i = 0; i < segments.length; i++)
          ...(i == 0 ? segments[i].points : segments[i].points.skip(1)),
      ];
}

class _Edge {
  _Edge(this.to, this.kind, this.legId, this.mode, this.points, this.meters, this.needsReview,
      this.junction, this.fare, this.fareNegotiable, this.minutes, this.fromName, this.toName);
  final int to;
  final NetworkLegKind kind;
  final String? legId;
  final String mode;
  final List<LatLng> points;
  final double meters;
  final bool needsReview;
  final String? junction;
  final double fare;
  final bool fareNegotiable;
  final double minutes;
  final String? fromName;
  final String? toName;
}

class _Cut {
  _Cut(this.along, this.point, this.node);
  final double along;
  final LatLng point;
  int node;
}

/// The bundled BiliRoute road network (assets/network, from the GeoJSON kit), usable with no
/// internet: every main-road leg is cut wherever a starting point, junction or spur meets it, so a
/// trip can be drawn along the real road from any starting point, stopping exactly at the junction
/// where its spur turns off. Sea legs are not used here — boat trips follow the server's routes.
class OfflineNetwork {
  OfflineNetwork._();

  static const pointsAsset = 'assets/network/points.geojson';
  static const legsAsset = 'assets/network/legs.geojson';

  /// A starting point or junction further than this from every main road is not joined to it
  /// (e.g. Maripipi Port, on another island). Off-road pins closer than this get a connector.
  static const _maxConnectorMeters = 500.0;

  /// Leg ends this close together are the same place.
  static const _joinMeters = 30.0;

  /// A place within this distance of a second main leg is on that leg too (two legs sharing one street).
  static const _sharedRoadMeters = 20.0;

  static Future<OfflineNetwork>? _shared;
  static OfflineNetwork? _loaded;

  static const _cacheKey = 'biliroute_network_cache';

  /// The network, built once: the copy last downloaded from the server (saved on the phone, so it is
  /// there with no signal) or, when none was ever downloaded, the one bundled with the app.
  static Future<OfflineNetwork> load() => _shared ??= () async {
        final saved = await _readSaved();
        if (saved != null) return _loaded = saved;
        final points = await rootBundle.loadString(pointsAsset);
        final legs = await rootBundle.loadString(legsAsset);
        return _loaded = OfflineNetwork.fromGeoJson(points, legs);
      }();

  static Future<OfflineNetwork?> _readSaved() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey);
      if (raw == null) return null;
      final data = jsonDecode(raw) as Map<String, dynamic>;
      return OfflineNetwork.fromGeoJson(jsonEncode(data['points']), jsonEncode(data['legs']));
    } catch (_) {
      return null; // unreadable copy: fall back to the bundled one
    }
  }

  /// The version of the network saved on the phone (null when none was downloaded yet).
  static Future<int?> savedVersion() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey);
      if (raw == null) return null;
      return ((jsonDecode(raw) as Map<String, dynamic>)['version'] as num?)?.toInt();
    } catch (_) {
      return null;
    }
  }

  /// Saves a network downloaded from the server (`GET /network`) and starts using it. A payload that does
  /// not build into a network is ignored, so a bad download never replaces a working copy.
  static Future<bool> useDownloaded(Map<String, dynamic> payload) async {
    try {
      final network = OfflineNetwork.fromGeoJson(jsonEncode(payload['points']), jsonEncode(payload['legs']));
      if (network.startingPoints.isEmpty || network._mainEdges.isEmpty) return false;
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        _cacheKey,
        jsonEncode({'version': payload['version'], 'points': payload['points'], 'legs': payload['legs']}),
      );
      _loaded = network;
      _shared = Future.value(network);
      return true;
    } catch (_) {
      return false;
    }
  }

  /// The network if [load] has already finished, else null — for code that must not wait on
  /// asset loading (and should simply behave as before until the network is ready).
  static OfflineNetwork? get loadedOrNull => _loaded;

  /// Starts [load] at app start so [loadedOrNull] is ready well before the first trip is planned.
  /// A failure is ignored here: callers of [load] see it themselves, the rest use the server's data.
  static void preload() {
    load().then<void>((_) {}, onError: (Object _) {
      _shared = null; // allow a later retry
    });
  }

  final List<LatLng> _nodes = [];
  final List<List<_Edge>> _adj = [];
  final Map<String, int> _pointNode = {};
  final Map<String, LatLng> _pointPosition = {};
  final Map<String, String> _pinName = {}; // lower-cased → the name as written
  final Map<String, int> _destinationNode = {};
  final List<NetworkStartingPoint> _startingPoints = [];
  final List<NetworkSegment> _overview = [];
  final List<({int a, int b, List<LatLng> points, double meters, _Edge edge})> _mainEdges = [];

  /// Builds the network from the kit's split files (`points.geojson`, `legs.geojson`).
  factory OfflineNetwork.fromGeoJson(String pointsJson, String legsJson) {
    final net = OfflineNetwork._();
    net._build(
      (jsonDecode(pointsJson)['features'] as List).cast<Map<String, dynamic>>(),
      (jsonDecode(legsJson)['features'] as List).cast<Map<String, dynamic>>(),
    );
    return net;
  }

  /// Destination names that can be reached on land in this network.
  Set<String> get destinationNames => UnmodifiableSetView(_destinationNode.keys.toSet());

  bool hasDestination(String name) => _destinationNode.containsKey(_key(name));

  /// Starting points and junctions joined to the road network.
  bool hasPoint(String name) => _pointNode.containsKey(_key(name));

  /// Shortest path on land from the starting point [fromName] to the destination [toName], or null
  /// when either is unknown or they are not connected (e.g. island destinations).
  ///
  /// A destination with no spur / trail of its own is reached by snapping [toPosition] to the main road
  /// (within [roadSnapMeters]) and walking from there — the same rule the server applies.
  NetworkPath? pathBetween(String fromName, String toName, {LatLng? toPosition}) {
    final from = _pointNode[_key(fromName)];
    if (from == null) return null;
    final to = _destinationNode[_key(toName)];
    if (to != null) return _shortest(from, to);
    final snap = toPosition == null ? null : _roadSnap(toPosition);
    if (snap == null) return null;
    final result = _dijkstra({from: 0});
    final end = _snapEnd(result.dist, snap);
    if (end == null) return null;
    final head = end.node == from
        ? const NetworkPath(segments: [])
        : _segmentsFrom(result.prev, result.prevNode, from, end.node);
    return _withTail(head, _roadTail(snap, toPosition!, fromA: end.fromA));
  }

  /// A destination with no spur of its own snaps to the main road when it is this close to it (the
  /// admin's "road snap distance"; the paper's R). Updated from the saved algorithm parameters.
  static double roadSnapMeters = 600;

  /// True when [pos] is close enough to the main road for a destination there to be reached on foot from it.
  bool canReachByRoad(LatLng pos) => _roadSnap(pos) != null;

  /// Where [pos] meets the main road: which road piece, how far along it, and how far off — or null
  /// when it is further than [roadSnapMeters] from every road.
  ({int edge, double along, LatLng point, double distance})? _roadSnap(LatLng pos) {
    if (_mainEdges.isEmpty) return null;
    var best = (edge: 0, along: 0.0, point: pos, distance: double.infinity);
    for (var i = 0; i < _mainEdges.length; i++) {
      final s = _nearestOnLines([_mainEdges[i].points], pos);
      if (s.distance < best.distance) best = (edge: i, along: s.along, point: s.point, distance: s.distance);
    }
    return best.distance <= roadSnapMeters ? best : null;
  }

  /// Which end of the snapped road piece the path reaches first, given distances from the start.
  ({int node, bool fromA})? _snapEnd(List<double> dist, ({int edge, double along, LatLng point, double distance}) snap) {
    final e = _mainEdges[snap.edge];
    final viaA = dist[e.a] + snap.along;
    final viaB = dist[e.b] + (e.meters - snap.along);
    if (!viaA.isFinite && !viaB.isFinite) return null;
    final fromA = viaA <= viaB;
    return (node: fromA ? e.a : e.b, fromA: fromA);
  }

  /// The last pieces of a trip to a snapped destination: the part of the road piece from the node it
  /// was reached at up to the snap point, then the walk from the road to the destination's pin.
  List<NetworkSegment> _roadTail(({int edge, double along, LatLng point, double distance}) snap, LatLng pos,
      {required bool fromA}) {
    final e = _mainEdges[snap.edge];
    final share = e.meters == 0 ? 0.0 : (fromA ? snap.along / e.meters : 1 - snap.along / e.meters);
    final piece = fromA
        ? _sliceAlong(e.points, 0, snap.along)
        : _sliceAlong(e.points, snap.along, e.meters).reversed.toList();
    return [
      if (piece.length >= 2)
        NetworkSegment(
          kind: NetworkLegKind.mainRoad,
          legIds: [if (e.edge.legId != null) e.edge.legId!],
          mode: e.edge.mode,
          points: piece,
          distanceMeters: _length(piece),
          fare: e.edge.fare * share,
          minutes: e.edge.minutes * share,
        ),
      if (snap.distance >= 5) _walk(snap.point, pos),
    ];
  }

  /// A straight walk between two points, timed at the walking speed.
  NetworkSegment _walk(LatLng from, LatLng to) {
    final meters = _meters(from, to);
    return NetworkSegment(
      kind: NetworkLegKind.connector,
      legIds: const [],
      mode: 'Walking',
      points: [from, to],
      distanceMeters: meters,
      minutes: meters / 1000 / walkingKmh * 60,
    );
  }

  /// [base] followed by [tail]; a road stretch at the end of [base] and one at the start of [tail] become one.
  NetworkPath _withTail(NetworkPath base, List<NetworkSegment> tail) {
    final merged = _join(base.segments, NetworkPath(segments: tail));
    return NetworkPath(segments: merged.segments, junctionName: base.junctionName, approachTo: base.approachTo);
  }

  /// A position further than this from the main road is off the road network (e.g. still off the island),
  /// so road distances measured from it are only rough.
  static double maxRoadOffsetMeters = 1500;

  /// Farther than this (m) from every starting point and junction on the islands, the tourist is not in Biliran yet
  /// and is shown the "Getting to Biliran" guide (admin setting `outsideBiliranM`).
  static double outsideBiliranMeters = 15000;

  /// Commute on the Map tab: only starting points within this distance (m) of the tourist are drawn (admin
  /// setting `mapStopRadiusM`); the nearest one is always kept.
  static double mapStopRadiusMeters = 3000;

  /// W — the admin's walking range (m) and walking speed (km/h): a destination this near, and nearer than the
  /// nearest starting point, is reached on foot.
  static double walkingRangeMeters = 800;
  static double walkingKmh = 4.8;

  /// The starting points to draw for a commuter at [from]: those within [mapStopRadiusMeters], and always the
  /// nearest one. With no known position every starting point is returned.
  List<NetworkStartingPoint> startingPointsNear(LatLng? from) {
    if (from == null) return startingPoints;
    final sorted = [..._startingPoints]..sort((a, b) => _meters(a.position, from).compareTo(_meters(b.position, from)));
    if (sorted.isEmpty) return const [];
    return [
      sorted.first,
      for (final p in sorted.skip(1))
        if (_meters(p.position, from) <= mapStopRadiusMeters) p,
    ];
  }

  /// The commuter's walk rule: [to] is within the walking range AND closer than the nearest starting point, so no
  /// terminal is needed — walk straight there. Null when it does not apply. Straight-line distances, like the
  /// paper's "far" test; the drawn path follows the real walking route.
  ({double destinationM, NetworkStartingPoint nearest, double nearestM})? walkInstead(LatLng from, LatLng to) {
    if (_startingPoints.isEmpty) return null;
    final destinationM = _meters(from, to);
    if (destinationM > walkingRangeMeters) return null;
    var nearest = _startingPoints.first;
    var nearestM = _meters(nearest.position, from);
    for (final p in _startingPoints.skip(1)) {
      final d = _meters(p.position, from);
      if (d < nearestM) {
        nearest = p;
        nearestM = d;
      }
    }
    if (destinationM >= nearestM) return null;
    return (destinationM: destinationM, nearest: nearest, nearestM: nearestM);
  }

  /// True when [position] is not in Biliran (nor on Maripipi or Higatangan): no starting point or junction within
  /// [outsideBiliranMeters]. False when the network has no places loaded (never guessed).
  bool isOutsideBiliran(LatLng position) {
    if (_pointPosition.isEmpty) return false;
    for (final p in _pointPosition.values) {
      if (_meters(p, position) <= outsideBiliranMeters) return false;
    }
    return true;
  }

  /// A tourist already this close to a starting point is at it: no "way there" is drawn.
  static const atStartingPointMeters = 40.0;

  /// The starting point a tourist at [from] should head for to reach [toName]: of the 5 nearest by straight
  /// line, the nearest by road (straight line when the position is far from any road), provided the
  /// destination can be reached from it; else the next nearest that can. Null when none can.
  NetworkStartingPoint? nearestStartingPointFor(LatLng from, String toName, {LatLng? toPosition}) {
    if (_startingPoints.isEmpty) return null;
    final byStraight = [..._startingPoints]
      ..sort((a, b) => _meters(from, a.position).compareTo(_meters(from, b.position)));
    final road = roadMetersFrom(from);
    double rank(NetworkStartingPoint p) => road[_key(p.name)] ?? _meters(from, p.position);
    final top = byStraight.take(5).toList()..sort((a, b) => rank(a).compareTo(rank(b)));
    for (final p in [...top, ...byStraight.skip(5)]) {
      if (pathBetween(p.name, toName, toPosition: toPosition) != null) return p;
    }
    return null;
  }

  /// The trip for a tourist at [from] (not at a starting point) to the destination [toName]: first the way to
  /// the nearest starting point that reaches it (an [NetworkLegKind.approach] stretch — getting there is the
  /// tourist's own business, shown apart from the trip), then the trip itself from that starting point:
  /// main road, junction, spur, destination. A destination with no spur of its own snaps to the road (see
  /// [pathBetween]; pass [toPosition]). Null when no starting point reaches it.
  NetworkPath? pathFromPosition(LatLng from, String toName, {LatLng? toPosition}) {
    final point = nearestStartingPointFor(from, toName, toPosition: toPosition);
    if (point == null) return null;
    final rest = pathBetween(point.name, toName, toPosition: toPosition);
    if (rest == null) return null;
    final gap = _meters(from, point.position);
    return NetworkPath(
      segments: [
        if (gap >= atStartingPointMeters)
          NetworkSegment(
            kind: NetworkLegKind.approach,
            legIds: const [],
            mode: '',
            points: [from, point.position],
            distanceMeters: gap,
          ),
        ...rest.segments,
      ],
      junctionName: rest.junctionName,
      approachTo: point.name,
      boarding: BoardingKind.startingPoint,
      boardingPlace: point.name,
      boardingPoint: point.position,
    );
  }

  /// A junction or starting point within this distance of the spot where a tourist meets the road is the
  /// better place to wait: drivers know it, and it is easier to describe.
  static double roadsidePlaceMeters = 150;

  /// A known place counts as "not ahead of the road entry" when at most this much (m) less of the trip is left
  /// from it than from the entry: pins stand beside the road and traces carry a few metres of noise, so a
  /// place that is effectively at the entry must not be rejected.
  static const roadsideAheadToleranceMeters = 10.0;

  /// Waiting by the road beats going to the starting point only when it saves at least this much overall.
  static double roadsideDetourMeters = 500;

  /// The trip for a tourist at [from] who waits by the main road for a passing vehicle instead of going to a
  /// starting point (the paper's far-from-the-starting-point advice): the way to the nearest spot on the road
  /// (a junction or starting point when one is within [roadsidePlaceMeters] of it), then the trip from there.
  /// The trip starts where the tourist boards, so nothing is ridden back toward a starting point. Null when
  /// the position is farther than [maxRoadOffsetMeters] from the road or the destination cannot be reached.
  NetworkPath? pathFromRoadside(LatLng from, String toName, {LatLng? toPosition}) {
    final spot = _roadEntry(from);
    if (spot == null || spot.distance > maxRoadOffsetMeters) return null;

    // What is left to travel from the tourist's own road entry (the bare spot).
    final bare = _pathFromRoadSpot(spot, toName, toPosition);
    if (bare == null) return null;
    final bareRemaining = bare.distanceMeters;

    // A known place beside that spot is a better waiting place than a bare roadside — but never one AHEAD of the
    // tourist's own road entry toward the destination: it would have them walk along the road past their entry.
    // A place is ahead when less of the trip is left from it than from the entry (not counting the walk from a
    // pin set back from the road, which is no progress toward the destination).
    final nearby = <({String key, double gap})>[];
    for (final key in _pointNode.keys) {
      final at = _pointPosition[key];
      if (at == null) continue;
      final gap = _meters(spot.point, at);
      if (gap <= roadsidePlaceMeters) nearby.add((key: key, gap: gap));
    }
    nearby.sort((x, y) => x.gap.compareTo(y.gap));

    String? placeKey;
    NetworkPath? placeTrip;
    for (final candidate in nearby) {
      final t = pathBetween(_pinName[candidate.key]!, toName, toPosition: toPosition);
      if (t == null) continue;
      final leadWalk = t.segments.isNotEmpty && t.segments.first.kind == NetworkLegKind.connector
          ? t.segments.first.distanceMeters
          : 0.0;
      final remaining = t.distanceMeters - leadWalk;
      if (remaining < bareRemaining - roadsideAheadToleranceMeters) continue; // ahead of the entry: not allowed
      placeKey = candidate.key;
      placeTrip = t;
      break;
    }

    final NetworkPath trip;
    final LatLng boardAt;
    final String? place;
    if (placeKey != null && placeTrip != null) {
      place = _pinName[placeKey];
      boardAt = _pointPosition[placeKey]!;
      trip = placeTrip;
    } else {
      place = null;
      boardAt = spot.point;
      trip = bare;
    }

    final gap = _meters(from, boardAt);
    return NetworkPath(
      segments: [
        if (gap >= atStartingPointMeters)
          NetworkSegment(
            kind: NetworkLegKind.approach,
            legIds: const [],
            mode: '',
            points: [from, boardAt],
            distanceMeters: gap,
          ),
        ...trip.segments,
      ],
      junctionName: trip.junctionName,
      boarding: BoardingKind.roadside,
      boardingPlace: place,
      boardingPoint: boardAt,
    );
  }

  /// Where [from] meets the main road: the nearest point of it (road piece, distance along it, the spot, and how
  /// far [from] is). Null when there is no road.
  ({int edge, double along, LatLng point, double distance})? _roadEntry(LatLng from) {
    if (_mainEdges.isEmpty) return null;
    var spot = (edge: 0, along: 0.0, point: from, distance: double.infinity);
    for (var i = 0; i < _mainEdges.length; i++) {
      final s = _nearestOnLines([_mainEdges[i].points], from);
      if (s.distance < spot.distance) spot = (edge: i, along: s.along, point: s.point, distance: s.distance);
    }
    return spot;
  }

  /// How much of the trip to [toName] is left from the point where [from] meets the main road (the tourist's
  /// "road entry"); null when the destination cannot be reached from there.
  @visibleForTesting
  double? roadEntryRemainingMeters(LatLng from, String toName, {LatLng? toPosition}) {
    final spot = _roadEntry(from);
    if (spot == null) return null;
    return _pathFromRoadSpot(spot, toName, toPosition)?.distanceMeters;
  }

  /// The trip from a spot ON the main road ([spot], a place on one road piece) to the destination: along the
  /// road in whichever direction is shorter, then the destination's spur, or the walk from the road when it has
  /// none. The road piece the spot is on is split at the spot itself.
  NetworkPath? _pathFromRoadSpot(
      ({int edge, double along, LatLng point, double distance}) spot, String toName, LatLng? toPosition) {
    final e = _mainEdges[spot.edge];
    var to = _destinationNode[_key(toName)];
    final destinationSnap = to == null && toPosition != null ? _roadSnap(toPosition) : null;
    if (to == null && destinationSnap == null) return null;

    // The spot and the destination are on the same piece of road: just ride between them.
    if (destinationSnap != null && destinationSnap.edge == spot.edge) {
      final lo = math.min(spot.along, destinationSnap.along);
      final hi = math.max(spot.along, destinationSnap.along);
      var between = _sliceAlong(e.points, lo, hi);
      if (spot.along > destinationSnap.along) between = between.reversed.toList();
      final share = e.meters == 0 ? 0.0 : (hi - lo) / e.meters;
      return NetworkPath(segments: [
        if (_length(between) >= 1)
          NetworkSegment(
            kind: NetworkLegKind.mainRoad,
            legIds: [if (e.edge.legId != null) e.edge.legId!],
            mode: e.edge.mode,
            points: between,
            distanceMeters: _length(between),
            fare: e.edge.fare * share,
            minutes: e.edge.minutes * share,
          ),
        if (destinationSnap.distance >= 5) _walk(destinationSnap.point, toPosition!),
      ]);
    }

    final (:dist, :prev, :prevNode) = _dijkstra({
      e.a: spot.along,
      e.b: (e.meters - spot.along).clamp(0.0, double.infinity),
    }, stopAt: to);

    var tail = const <NetworkSegment>[];
    if (to == null) {
      final end = _snapEnd(dist, destinationSnap!);
      if (end == null) return null;
      to = end.node;
      tail = _roadTail(destinationSnap, toPosition!, fromA: end.fromA);
    }
    if (!dist[to].isFinite) return null;
    var first = to;
    while (prevNode[first] != -1) {
      first = prevNode[first];
    }
    // The part of this road piece between the spot and the end the search left from.
    final startsAtA = first == e.a;
    final piece = startsAtA
        ? _sliceAlong(e.points, 0, spot.along).reversed.toList()
        : _sliceAlong(e.points, spot.along, e.meters);
    final share = e.meters == 0 ? 0.0 : (startsAtA ? spot.along / e.meters : 1 - spot.along / e.meters);
    final lead = [
      if (piece.length >= 2 && _length(piece) >= 1)
        NetworkSegment(
          kind: NetworkLegKind.mainRoad,
          legIds: [if (e.edge.legId != null) e.edge.legId!],
          mode: e.edge.mode,
          points: piece,
          distanceMeters: _length(piece),
          fare: e.edge.fare * share,
          minutes: e.edge.minutes * share,
        ),
    ];
    final rest = first == to ? null : _segmentsFrom(prev, prevNode, first, to);
    final joined = _join(lead, rest);
    return tail.isEmpty ? joined : _withTail(joined, tail);
  }

  /// Both ways a tourist at [from] can begin the trip to [toName] — via the nearest starting point, or by
  /// waiting at the roadside — and which one to show: the roadside when the starting point is a detour (going
  /// there and on costs at least [roadsideDetourMeters] more overall), otherwise the starting point. Either
  /// path is null when that option does not exist; [recommended] is null when neither does.
  ({NetworkPath? viaStartingPoint, NetworkPath? roadside, BoardingKind? recommended}) tripsFromPosition(
    LatLng from,
    String toName, {
    LatLng? toPosition,
  }) {
    final viaStartingPoint = pathFromPosition(from, toName, toPosition: toPosition);
    final roadside = pathFromRoadside(from, toName, toPosition: toPosition);
    BoardingKind? recommended;
    if (viaStartingPoint != null && roadside != null) {
      recommended = roadside.distanceMeters + roadsideDetourMeters < viaStartingPoint.distanceMeters
          ? BoardingKind.roadside
          : BoardingKind.startingPoint;
    } else if (viaStartingPoint != null) {
      recommended = BoardingKind.startingPoint;
    } else if (roadside != null) {
      recommended = BoardingKind.roadside;
    }
    return (viaStartingPoint: viaStartingPoint, roadside: roadside, recommended: recommended);
  }

  /// Starting points joined to the road network (Maripipi Port, on its own island, is not).
  List<NetworkStartingPoint> get startingPoints => List.unmodifiable(_startingPoints);

  /// Every land leg of the network as drawn in the kit — the main road legs (M01–M08) first, then
  /// each spur and trail — for showing the whole network at once.
  List<NetworkSegment> get overviewLines => List.unmodifiable(_overview);

  /// Road distance in metres from an arbitrary position [from] (the tourist) to every starting
  /// point, keyed by lower-cased name: straight to the nearest spot on the main road, then along
  /// the road. Points that cannot be reached by land are left out.
  Map<String, double> roadMetersFrom(LatLng from) {
    if (_mainEdges.isEmpty) return const {};
    var best = (edge: 0, along: 0.0, distance: double.infinity);
    for (var ei = 0; ei < _mainEdges.length; ei++) {
      final line = _mainEdges[ei].points;
      final snap = _nearestOnLines([line], from);
      if (snap.distance < best.distance) best = (edge: ei, along: snap.along, distance: snap.distance);
    }
    final e = _mainEdges[best.edge];
    final dist = _dijkstra({
      e.a: best.distance + best.along,
      e.b: best.distance + (e.meters - best.along).clamp(0.0, double.infinity),
    }).dist;
    return {
      for (final p in _startingPoints)
        if (dist[_pointNode[_key(p.name)]!].isFinite) _key(p.name): dist[_pointNode[_key(p.name)]!],
    };
  }

  // ── building ──────────────────────────────────────────────────────────────

  void _build(List<Map<String, dynamic>> points, List<Map<String, dynamic>> legs) {
    final mainLegs = <Map<String, dynamic>>[];
    final otherLegs = <Map<String, dynamic>>[];
    for (final leg in legs) {
      final id = (leg['properties']['legId'] ?? '') as String;
      if (id.startsWith('M')) {
        mainLegs.add(leg);
      } else if (id.startsWith('S') || id.startsWith('T')) {
        otherLegs.add(leg);
      }
      // C (connector) legs are covered by the connectors made below. B (boat) legs are not used:
      // sea trips follow the server's routes and the lanes traced in the admin.
    }
    final mainLines = [for (final leg in mainLegs) _line(leg)];
    for (final leg in [...mainLegs, ...otherLegs]) {
      final props = leg['properties'] as Map<String, dynamic>;
      final id = props['legId'] as String;
      final line = _line(leg);
      _overview.add(NetworkSegment(
        kind: id.startsWith('M')
            ? NetworkLegKind.mainRoad
            : id.startsWith('T')
                ? NetworkLegKind.trail
                : NetworkLegKind.spur,
        legIds: [id],
        mode: props['transportMode'] as String? ?? '',
        points: line,
        distanceMeters: _length(line),
        needsReview: props['needsReview'] == true,
      ));
    }

    // Every place that meets the main road becomes a cut on its nearest main leg.
    final cuts = [for (final _ in mainLegs) <_Cut>[]];
    _Cut addCutOn(int line, ({double along, LatLng point}) at) {
      final list = cuts[line];
      for (final c in list) {
        if ((c.along - at.along).abs() < 1) return c;
      }
      final cut = _Cut(at.along, at.point, -1);
      list.add(cut);
      return cut;
    }

    _Cut addCut(LatLng p) {
      final snap = _nearestOnLines(mainLines, p);
      final cut = addCutOn(snap.line, (along: snap.along, point: snap.point));
      // Several main legs can run along the same street (in Naval town M01, M07 and M08 all do): a place on
      // that street is on every one of them, so it joins them all. Cutting only the nearest left the legs
      // joined at their far ends only, and a trip from Simbahan rode out to the terminal and back.
      for (var i = 0; i < mainLines.length; i++) {
        if (i == snap.line) continue;
        final other = _nearestOnLines([mainLines[i]], p);
        if (other.distance <= _sharedRoadMeters) {
          addCutOn(i, (along: other.along, point: other.point));
        }
      }
      return cut;
    }

    // Leg ends are cut too, so neighbouring main legs share their end nodes.
    for (var i = 0; i < mainLines.length; i++) {
      final line = mainLines[i];
      cuts[i]
        ..add(_Cut(0, line.first, -1))
        ..add(_Cut(_length(line), line.last, -1));
    }

    // Main legs that run along the same road (M04 and M08 share ~7 km east of Caibiran; M01, M07 and M08 share
    // Naval's streets) are joined where the shared stretch starts and ends, so a trip changes legs there instead
    // of riding to the far end of the first leg and back along the second.
    _joinSharedStretches(mainLines, addCutOn);

    final pointCuts = <String, _Cut>{};
    final pointOffsets = <String, double>{};
    for (final f in points) {
      final props = f['properties'] as Map<String, dynamic>;
      final kind = props['kind'] as String? ?? '';
      if (kind != 'starting point' && kind != 'junction') continue;
      final name = _key(props['name'] as String);
      final p = _point(f);
      _pointPosition[name] = p;
      _pinName[name] = props['name'] as String;
      final snap = _nearestOnLines(mainLines, p);
      if (snap.distance > _maxConnectorMeters) continue;
      pointCuts[name] = addCut(p);
      pointOffsets[name] = snap.distance;
      if (kind == 'starting point') {
        _startingPoints.add(NetworkStartingPoint(
          name: props['name'] as String,
          municipality: props['municipality'] as String? ?? '',
          type: props['type'] as String?,
          position: p,
        ));
      }
    }

    final spurStartCuts = <Map<String, dynamic>, _Cut>{};
    for (final leg in otherLegs) {
      final start = _line(leg).first;
      if (_nearestOnLines(mainLines, start).distance <= _joinMeters) {
        spurStartCuts[leg] = addCut(start);
      }
    }

    // Main-road edges between consecutive cuts.
    for (var i = 0; i < mainLines.length; i++) {
      final line = mainLines[i];
      final props = mainLegs[i]['properties'] as Map<String, dynamic>;
      final list = cuts[i]..sort((a, b) => a.along.compareTo(b.along));
      for (final c in list) {
        c.node = _nodeAt(c.point);
      }
      for (var k = 1; k < list.length; k++) {
        final a = list[k - 1], b = list[k];
        if (a.node == b.node) continue;
        final piece = _slice(line, a, b);
        final forward = _addEdge(a.node, b.node, NetworkLegKind.mainRoad, props['legId'] as String,
            props['transportMode'] as String? ?? 'Bus / Van / Multicab', piece, false, props: props);
        _mainEdges.add((a: a.node, b: b.node, points: piece, meters: _length(piece), edge: forward));
      }
    }

    // Starting points and junctions: their own node, joined to the road by a connector when the
    // pin stands away from it.
    pointCuts.forEach((name, cut) {
      final offset = pointOffsets[name]!;
      final p = _pointPosition[name]!;
      if (offset < 5) {
        _pointNode[name] = cut.node;
      } else {
        final node = _newNode(p);
        _addEdge(node, cut.node, NetworkLegKind.connector, null, 'Walking', [p, cut.point], false);
        _pointNode[name] = node;
      }
    });

    // Spurs and trails.
    for (final leg in otherLegs) {
      final props = leg['properties'] as Map<String, dynamic>;
      final line = _line(leg);
      final startCut = spurStartCuts[leg];
      final from = startCut?.node ?? _nodeAt(line.first);
      final geometry = startCut == null ? line : [startCut.point, ...line];
      final to = _nodeAt(line.last);
      final id = props['legId'] as String;
      _addEdge(from, to, id.startsWith('T') ? NetworkLegKind.trail : NetworkLegKind.spur, id,
          props['transportMode'] as String? ?? '', geometry, props['needsReview'] == true,
          junction: props['junction'] as String?, props: props);
    }

    // Destinations: the end of the leg leading to them, plus a connector when the leg stops short
    // of the pin (several spurs end where the road does, before the destination itself).
    final legsTo = <String, Map<String, dynamic>>{
      for (final leg in otherLegs) _key(leg['properties']['to'] as String? ?? ''): leg,
    };
    for (final f in points) {
      final props = f['properties'] as Map<String, dynamic>;
      if (props['kind'] != 'destination') continue;
      final name = _key(props['name'] as String);
      final pin = _point(f);
      final leg = legsTo[name];
      final end = leg != null ? _line(leg).last : _nearestNode(pin);
      if (end == null) continue;
      final endNode = _nodeAt(end);
      final gap = _meters(end, pin);
      if (leg == null && gap > _maxConnectorMeters) continue;
      if (gap < 5) {
        _destinationNode[name] = endNode;
      } else {
        final node = _newNode(pin);
        _addEdge(endNode, node, NetworkLegKind.connector, null, 'Walking', [end, pin], false);
        _destinationNode[name] = node;
      }
    }
  }

  /// Cuts both legs where they start and stop running along each other (within [_sharedRoadMeters]).
  void _joinSharedStretches(
    List<List<LatLng>> lines,
    _Cut Function(int line, ({double along, LatLng point}) at) addCutOn,
  ) {
    ({double minLat, double maxLat, double minLon, double maxLon}) box(List<LatLng> l) {
      var minLat = l.first.latitude, maxLat = minLat, minLon = l.first.longitude, maxLon = minLon;
      for (final p in l) {
        minLat = math.min(minLat, p.latitude);
        maxLat = math.max(maxLat, p.latitude);
        minLon = math.min(minLon, p.longitude);
        maxLon = math.max(maxLon, p.longitude);
      }
      return (minLat: minLat, maxLat: maxLat, minLon: minLon, maxLon: maxLon);
    }

    const pad = 0.001; // ~100 m
    final boxes = [for (final l in lines) box(l)];
    for (var i = 0; i < lines.length; i++) {
      for (var j = i + 1; j < lines.length; j++) {
        final a = boxes[i], b = boxes[j];
        if (a.maxLat + pad < b.minLat || b.maxLat + pad < a.minLat) continue;
        if (a.maxLon + pad < b.minLon || b.maxLon + pad < a.minLon) continue;

        // Walk leg i every ~40 m; a "run" is a stretch of samples within reach of leg j.
        final line = lines[i];
        var walked = 0.0;
        ({double along, LatLng point})? runStart, runEnd;
        void close() {
          final s = runStart, e = runEnd;
          runStart = runEnd = null;
          if (s == null || e == null || e.along - s.along < 60) return; // a crossing, not a shared road
          for (final at in [s, e]) {
            addCutOn(i, at);
            final onJ = _nearestOnLines([lines[j]], at.point);
            addCutOn(j, (along: onJ.along, point: onJ.point));
          }
        }

        void sample(LatLng p, double along) {
          if (p.latitude < b.minLat - pad || p.latitude > b.maxLat + pad) return close();
          final near = _nearestOnLines([lines[j]], p).distance <= _sharedRoadMeters;
          if (near) {
            final here = (along: along, point: p);
            runStart ??= here;
            runEnd = here;
          } else {
            close();
          }
        }

        sample(line.first, 0);
        for (var k = 1; k < line.length; k++) {
          final seg = _meters(line[k - 1], line[k]);
          final steps = math.max(1, (seg / 40).ceil());
          for (var s = 1; s <= steps; s++) {
            final t = s / steps;
            sample(
              LatLng(line[k - 1].latitude + (line[k].latitude - line[k - 1].latitude) * t,
                  line[k - 1].longitude + (line[k].longitude - line[k - 1].longitude) * t),
              walked + seg * t,
            );
          }
          walked += seg;
        }
        close();
      }
    }
  }

  int _newNode(LatLng p) {
    _nodes.add(p);
    _adj.add([]);
    return _nodes.length - 1;
  }

  /// The existing node within [_joinMeters] of [p], or a new one.
  int _nodeAt(LatLng p) {
    for (var i = 0; i < _nodes.length; i++) {
      if (_meters(_nodes[i], p) <= _joinMeters) return i;
    }
    return _newNode(p);
  }

  LatLng? _nearestNode(LatLng p) {
    LatLng? best;
    var bestD = double.infinity;
    for (final n in _nodes) {
      final d = _meters(n, p);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  /// [props] are the kit leg's properties; the edge takes its fare and time from them, prorated by
  /// the part of the leg this edge covers (a main-road leg is cut into several edges).
  _Edge _addEdge(int a, int b, NetworkLegKind kind, String? legId, String mode, List<LatLng> points,
      bool needsReview, {String? junction, Map<String, dynamic>? props}) {
    final meters = _length(points);
    final legMeters = (props?['distanceMeters'] as num?)?.toDouble() ?? 0;
    final share = legMeters > 0 ? math.min(1.0, meters / legMeters) : 1.0;
    final fareText = '${props?['fare'] ?? ''}';
    final negotiable = props != null && RegExp('negotiable', caseSensitive: false).hasMatch(fareText);
    final fare = negotiable ? 0.0 : (_firstNumber(fareText) ?? 0.0) * share;
    final minutes = _middleOfRange('${props?['travelTimeMin'] ?? ''}') * share;
    final named = kind == NetworkLegKind.spur || kind == NetworkLegKind.trail;
    final fromName = named ? (props?['from'] as String?) : null;
    final toName = named ? (props?['to'] as String?) : null;
    final forward = _Edge(b, kind, legId, mode, points, meters, needsReview, junction, fare, negotiable,
        minutes, fromName, toName);
    _adj[a].add(forward);
    _adj[b].add(_Edge(a, kind, legId, mode, points.reversed.toList(), meters, needsReview, junction,
        fare, negotiable, minutes, toName, fromName));
    return forward;
  }

  static double? _firstNumber(String text) {
    final m = RegExp(r'\d+(?:\.\d+)?').firstMatch(text);
    return m == null ? null : double.parse(m.group(0)!);
  }

  /// "9–17" → 13, "1" → 1, "<1" → 0.5, "40 (estimate)" → 40, "" → 0.
  static double _middleOfRange(String text) {
    if (text.trim().startsWith('<')) return 0.5;
    final nums = [for (final m in RegExp(r'\d+(?:\.\d+)?').allMatches(text)) double.parse(m.group(0)!)];
    if (nums.isEmpty) return 0;
    return nums.length >= 2 ? (nums[0] + nums[1]) / 2 : nums[0];
  }

  // ── searching ─────────────────────────────────────────────────────────────

  /// Shortest road distances from [starts] (node → distance already travelled), stopping early
  /// once [stopAt] is settled.
  ({List<double> dist, List<_Edge?> prev, List<int> prevNode}) _dijkstra(Map<int, double> starts,
      {int? stopAt}) {
    final dist = List<double>.filled(_nodes.length, double.infinity);
    final prev = List<_Edge?>.filled(_nodes.length, null);
    final prevNode = List<int>.filled(_nodes.length, -1);
    final done = List<bool>.filled(_nodes.length, false);
    starts.forEach((node, d) => dist[node] = d);
    // A few hundred nodes: a linear scan is simpler than a heap and plenty fast.
    while (true) {
      var u = -1;
      for (var i = 0; i < _nodes.length; i++) {
        if (!done[i] && dist[i] != double.infinity && (u == -1 || dist[i] < dist[u])) u = i;
      }
      if (u == -1 || u == stopAt) break;
      done[u] = true;
      for (final e in _adj[u]) {
        final d = dist[u] + e.meters;
        if (d < dist[e.to]) {
          dist[e.to] = d;
          prev[e.to] = e;
          prevNode[e.to] = u;
        }
      }
    }
    return (dist: dist, prev: prev, prevNode: prevNode);
  }

  NetworkPath? _shortest(int from, int to) {
    final (:dist, :prev, :prevNode) = _dijkstra({from: 0}, stopAt: to);
    if (!dist[to].isFinite) return null;
    return _segmentsFrom(prev, prevNode, from, to);
  }

  /// [lead] (the walk to the road and the first piece of it) followed by [rest]; a lead-in road
  /// piece and the road that continues it become one stretch.
  static NetworkPath _join(List<NetworkSegment> lead, NetworkPath? rest) {
    final segments = [...lead];
    for (final s in rest?.segments ?? const <NetworkSegment>[]) {
      final last = segments.isEmpty ? null : segments.last;
      if (last != null && last.kind == NetworkLegKind.mainRoad && s.kind == NetworkLegKind.mainRoad) {
        segments[segments.length - 1] = NetworkSegment(
          kind: NetworkLegKind.mainRoad,
          legIds: s.legIds,
          mode: s.mode,
          points: [...last.points, ...s.points.skip(1)],
          distanceMeters: last.distanceMeters + s.distanceMeters,
          fare: last.fare + s.fare,
          fareNegotiable: last.fareNegotiable || s.fareNegotiable,
          minutes: last.minutes + s.minutes,
        );
      } else {
        segments.add(s);
      }
    }
    return NetworkPath(segments: segments, junctionName: rest?.junctionName);
  }

  NetworkPath _segmentsFrom(List<_Edge?> prev, List<int> prevNode, int from, int to) {
    final edges = <_Edge>[];
    for (var n = to; n != from; n = prevNode[n]) {
      edges.add(prev[n]!);
    }
    final ordered = edges.reversed.toList();

    // Consecutive pieces of the same kind (the main road across several legs) become one stretch;
    // the junction is the node where the main road is left for a spur.
    final segments = <NetworkSegment>[];
    String? junction;
    for (var i = 0; i < ordered.length; i++) {
      final e = ordered[i];
      if (e.kind == NetworkLegKind.spur) junction ??= e.junction;
      final last = segments.isEmpty ? null : segments.last;
      if (last != null && last.kind == e.kind && last.mode == e.mode && e.kind != NetworkLegKind.spur) {
        segments[segments.length - 1] = NetworkSegment(
          kind: last.kind,
          legIds: [...last.legIds, if (e.legId != null && !last.legIds.contains(e.legId)) e.legId!],
          mode: last.mode,
          points: [...last.points, ...e.points.skip(1)],
          distanceMeters: last.distanceMeters + e.meters,
          needsReview: last.needsReview || e.needsReview,
          fare: last.fare + e.fare,
          fareNegotiable: last.fareNegotiable || e.fareNegotiable,
          minutes: last.minutes + e.minutes,
          fromName: last.fromName,
          toName: e.toName,
        );
      } else {
        segments.add(NetworkSegment(
          kind: e.kind,
          legIds: [if (e.legId != null) e.legId!],
          mode: e.mode,
          points: e.points,
          distanceMeters: e.meters,
          needsReview: e.needsReview,
          fare: e.fare,
          fareNegotiable: e.fareNegotiable,
          minutes: e.minutes,
          fromName: e.fromName,
          toName: e.toName,
        ));
      }
    }
    return NetworkPath(segments: segments, junctionName: junction);
  }

  // ── geometry ──────────────────────────────────────────────────────────────

  static String _key(String name) => name.trim().toLowerCase();

  static LatLng _point(Map<String, dynamic> feature) {
    final c = feature['geometry']['coordinates'] as List;
    return LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble());
  }

  static List<LatLng> _line(Map<String, dynamic> feature) => [
        for (final c in feature['geometry']['coordinates'] as List)
          LatLng(((c as List)[1] as num).toDouble(), (c[0] as num).toDouble()),
      ];

  static double _meters(LatLng a, LatLng b) {
    const r = 6371000.0;
    double rad(double d) => d * math.pi / 180;
    final dLat = rad(b.latitude - a.latitude);
    final dLng = rad(b.longitude - a.longitude);
    final h = math.pow(math.sin(dLat / 2), 2) +
        math.cos(rad(a.latitude)) * math.cos(rad(b.latitude)) * math.pow(math.sin(dLng / 2), 2);
    return 2 * r * math.asin(math.sqrt(h));
  }

  static double _length(List<LatLng> line) {
    var sum = 0.0;
    for (var i = 1; i < line.length; i++) {
      sum += _meters(line[i - 1], line[i]);
    }
    return sum;
  }

  /// The closest spot to [p] on any of [lines]: which line, how far along it, and how far off it.
  static ({int line, double along, LatLng point, double distance}) _nearestOnLines(
      List<List<LatLng>> lines, LatLng p) {
    var best = (line: 0, along: 0.0, point: p, distance: double.infinity);
    for (var li = 0; li < lines.length; li++) {
      final line = lines[li];
      var walked = 0.0;
      for (var i = 1; i < line.length; i++) {
        final a = line[i - 1], b = line[i];
        final t = _projectT(p, a, b);
        final q = LatLng(a.latitude + (b.latitude - a.latitude) * t,
            a.longitude + (b.longitude - a.longitude) * t);
        final d = _meters(p, q);
        final seg = _meters(a, b);
        if (d < best.distance) best = (line: li, along: walked + seg * t, point: q, distance: d);
        walked += seg;
      }
    }
    return best;
  }

  /// Where along a→b (0…1) the perpendicular from [p] lands, on a locally flat projection.
  static double _projectT(LatLng p, LatLng a, LatLng b) {
    final k = math.cos(p.latitude * math.pi / 180);
    final ax = a.longitude * k, ay = a.latitude;
    final dx = b.longitude * k - ax, dy = b.latitude - ay;
    final len2 = dx * dx + dy * dy;
    if (len2 == 0) return 0;
    final t = ((p.longitude * k - ax) * dx + (p.latitude - ay) * dy) / len2;
    return t.clamp(0.0, 1.0);
  }

  /// The part of [line] between two cuts (a before b).
  static List<LatLng> _slice(List<LatLng> line, _Cut a, _Cut b) {
    final out = <LatLng>[a.point];
    var walked = 0.0;
    for (var i = 1; i < line.length; i++) {
      walked += _meters(line[i - 1], line[i]);
      if (walked > a.along && walked < b.along) out.add(line[i]);
    }
    out.add(b.point);
    return out;
  }

  /// The part of [line] from [fromM] to [toM] metres along it.
  static List<LatLng> _sliceAlong(List<LatLng> line, double fromM, double toM) {
    LatLng at(double m) {
      var walked = 0.0;
      for (var i = 1; i < line.length; i++) {
        final seg = _meters(line[i - 1], line[i]);
        if (walked + seg >= m) {
          final t = seg == 0 ? 0.0 : (m - walked) / seg;
          final a = line[i - 1], b = line[i];
          return LatLng(a.latitude + (b.latitude - a.latitude) * t,
              a.longitude + (b.longitude - a.longitude) * t);
        }
        walked += seg;
      }
      return line.last;
    }

    final out = <LatLng>[at(fromM)];
    var walked = 0.0;
    for (var i = 1; i < line.length; i++) {
      walked += _meters(line[i - 1], line[i]);
      if (walked > fromM && walked < toM) out.add(line[i]);
    }
    out.add(at(toM));
    return out;
  }

  @visibleForTesting
  int get nodeCount => _nodes.length;
}
