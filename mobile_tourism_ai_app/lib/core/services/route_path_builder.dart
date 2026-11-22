import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;

import '../../data/transport/transport_route.dart' show TransportRoute, TransportType;
import '../../features/routes/services/route_api_service.dart'
    show NearestStartingPointResult, RouteApiService, SeaLeg;
import 'directions_service.dart';
import 'offline_network.dart';

/// How a stretch of a [RoutePlan] is travelled, which sets its line colour.
/// [approach] is the straight dashed line from a tourist who is still far from Biliran's roads to
/// the nearest starting point — a direction, not a route.
enum RouteLineKind { road, walk, pakyaw, sea, approach }

/// One stretch of a [RoutePlan]: indices [start]..[end] (inclusive) into [RoutePlan.points], drawn
/// as the dashed sea line when [isSea], otherwise as the solid road line. Neighbouring segments
/// share their boundary point, so Land → Sea → Land → Sea chains draw without gaps.
/// Lines from the offline network also say whether the stretch is walked or a pakyaw ride
/// ([kind]) and whether its path is not yet verified on the ground ([unverified], drawn dashed).
class RouteSegment {
  const RouteSegment(this.start, this.end, this.isSea, {RouteLineKind? kind, this.unverified = false})
      : _kind = kind;
  final int  start;
  final int  end;
  final bool isSea;
  final RouteLineKind? _kind;
  final bool unverified;

  RouteLineKind get kind => _kind ?? (isSea ? RouteLineKind.sea : RouteLineKind.road);
}

/// A drawable route: every point in order plus which stretches are sea.
class RoutePlan {
  const RoutePlan(
    this.points,
    this.segs, {
    this.junctionName,
    this.approachTo,
    this.approachMeters = 0,
    this.boarding,
    this.boardingPlace,
    this.boardingPoint,
    this.canSwitchBoarding = false,
    this.startingPointName,
    this.departurePort,
  });
  final List<LatLng>       points;
  final List<RouteSegment> segs;

  /// Where the tourist gets off the main road for the spur (offline-network lines only).
  final String? junctionName;

  /// The starting point the dashed approach line goes to, and its length, when the tourist is
  /// still far from Biliran's roads (offline-network lines only).
  final String? approachTo;
  final double approachMeters;

  /// Where the tourist begins the trip: at a starting point, or by the roadside (see [BoardingKind]); the
  /// name of that place (null for a bare spot on the road) and its position. Offline-network lines only.
  final BoardingKind? boarding;
  final String? boardingPlace;
  final LatLng? boardingPoint;

  /// True when the tourist can choose the other way to begin; [startingPointName] is then the starting
  /// point that choice would use.
  final bool canSwitchBoarding;
  final String? startingPointName;

  /// The port the first boat leaves from, on a route that crosses the sea (null on land-only routes).
  final String? departurePort;

  bool get hasSea => segs.any((s) => s.isSea);

  /// A land trip from the bundled road network: the main road cut at the junction, then the spur
  /// (and trail) to the destination, each stretch its own segment.
  factory RoutePlan.fromNetwork(NetworkPath path, {bool canSwitchBoarding = false, String? startingPointName}) {
    final points = <LatLng>[];
    final segs = <RouteSegment>[];
    for (final s in path.segments) {
      final from = points.isEmpty ? 0 : points.length - 1;
      points.addAll(points.isEmpty ? s.points : s.points.skip(1));
      final kind = switch (s.kind) {
        NetworkLegKind.mainRoad => RouteLineKind.road,
        NetworkLegKind.spur => s.isWalking ? RouteLineKind.walk : RouteLineKind.pakyaw,
        NetworkLegKind.trail || NetworkLegKind.connector => RouteLineKind.walk,
        NetworkLegKind.approach => RouteLineKind.approach,
      };
      segs.add(RouteSegment(from, points.length - 1, false, kind: kind, unverified: s.needsReview));
    }
    return RoutePlan(points, segs,
        junctionName: path.junctionName,
        approachTo: path.approachTo,
        approachMeters: path.approachMeters,
        boarding: path.boarding,
        boardingPlace: path.boardingPlace,
        boardingPoint: path.boardingPoint,
        canSwitchBoarding: canSwitchBoarding,
        startingPointName: startingPointName);
  }

  /// The same plan with its first stretch, the straight "way to the starting point" line, replaced by [line]
  /// (a road route from the same place to the same place). Unchanged when there is no such stretch.
  RoutePlan withApproachLine(List<LatLng> line) {
    if (segs.isEmpty || segs.first.kind != RouteLineKind.approach || line.length < 2) return this;
    final first = segs.first;
    final shift = (line.length - 1) - first.end;
    return RoutePlan(
      [...line, ...points.sublist(first.end + 1)],
      [
        RouteSegment(0, line.length - 1, false, kind: RouteLineKind.approach),
        for (final g in segs.skip(1))
          RouteSegment(g.start + shift, g.end + shift, g.isSea, kind: g.kind, unverified: g.unverified),
      ],
      junctionName: junctionName,
      approachTo: approachTo,
      approachMeters: approachMeters,
      boarding: boarding,
      boardingPlace: boardingPlace,
      boardingPoint: boardingPoint,
      canSwitchBoarding: canSwitchBoarding,
      startingPointName: startingPointName,
      departurePort: departurePort,
    );
  }

  /// Each sea stretch as its own line (for the dashed layer).
  List<List<LatLng>> get seaLines => [
        for (final g in segs)
          if (g.isSea) points.sublist(g.start, g.end + 1),
      ];
}

/// Turns a Route's admin-authored steps into a drawable [RoutePlan], leg by leg in step order:
///  • a step with an admin-traced path ("Trace on map") is drawn exactly as traced — this is how
///    sea lanes are drawn, since no routing engine covers open water;
///  • any other land step follows the real road between its two stations (OSRM);
///  • any other sea step follows a lane traced in the admin on another route between the same two
///    places when there is one, else a straight line (no lane has been traced for it yet).
/// Station names are matched (case-insensitively) to Starting Points, or to the destination itself.
class RoutePathBuilder {
  RoutePathBuilder({required this.directions, required this.startingPoints});

  final DirectionsService directions;
  final List<NearestStartingPointResult> startingPoints;

  static const _seaModes = {TransportType.boat, TransportType.boatCharter, TransportType.ferry};

  /// A destination pin farther than this from where the boat lands is reached by road from the landing port.
  static const _landingGapM = 300.0;

  static double _meters(LatLng a, LatLng b) {
    const r = 6371000.0;
    final dLat = (b.latitude - a.latitude) * math.pi / 180;
    final dLon = (b.longitude - a.longitude) * math.pi / 180;
    final h = math.pow(math.sin(dLat / 2), 2) +
        math.cos(a.latitude * math.pi / 180) * math.cos(b.latitude * math.pi / 180) * math.pow(math.sin(dLon / 2), 2);
    return 2 * r * math.asin(math.sqrt(h));
  }

  /// [start] is where the line begins (the tourist's location, or the origin itself).
  /// [originPoint]/[originMunicipality] describe the route's own starting point.
  /// [isActive] lets the caller abort when its screen went away mid-request (returns null).
  Future<RoutePlan?> build({
    required LatLng start,
    required LatLng originPoint,
    required String originMunicipality,
    required List<TransportRoute> steps,
    required String destinationName,
    required LatLng destinationPosition,
    bool Function()? isActive,
  }) async {
    bool alive() => isActive?.call() ?? true;
    try {
      final points = <LatLng>[start];
      final segs = <RouteSegment>[];

      void addLeg(List<LatLng> leg, bool sea) {
        if (leg.isEmpty) return;
        final from = points.length - 1;
        final last = points.last;
        final dup = leg.first.latitude == last.latitude && leg.first.longitude == last.longitude;
        points.addAll(dup ? leg.skip(1) : leg);
        final to = points.length - 1;
        if (to <= from) return;
        if (segs.isNotEmpty && segs.last.isSea == sea) {
          segs[segs.length - 1] = RouteSegment(segs.last.start, to, sea);
        } else {
          segs.add(RouteSegment(from, to, sea));
        }
      }

      Future<List<LatLng>> road(LatLng a, LatLng b) async {
        final r = await directions.getDrivingRoute(origin: a, destination: b);
        return r != null && r.length > 1 ? r : [a, b];
      }

      // Start → the route's own starting point (skipped when they're the same place).
      if (start.latitude != originPoint.latitude || start.longitude != originPoint.longitude) {
        addLeg(await road(start, originPoint), false);
        if (!alive()) return null;
      }

      var cursorMunicipality = originMunicipality;
      var seaStarted = false;
      String? departurePort;
      for (final step in steps) {
        final isSea = _seaModes.contains(step.type);
        final customPts = (step.customPolylineCoordinates?.length ?? 0) >= 2
            ? step.customPolylineCoordinates!.map((c) => LatLng(c[1], c[0])).toList()
            : null;

        // Land→sea handoff: the road chain may end at the municipality's generic anchor rather than
        // the actual port the boat leaves from. Only for the first sea step without a traced path
        // (a traced path already starts wherever the admin drew it from).
        if (isSea && !seaStarted && customPts == null) {
          final port = _portForMunicipality(cursorMunicipality);
          final cursor = points.last;
          if (port != null && (port.latitude != cursor.latitude || port.longitude != cursor.longitude)) {
            addLeg(await road(cursor, port), false);
            if (!alive()) return null;
          }
        }

        // No lane traced on this route's own step: one traced in the admin on another route
        // between the same two places (e.g. an older route over the same crossing), if any.
        final sharedLane = isSea && customPts == null ? await _tracedLane(step.origin, step.destination) : null;
        // A port with no pin of its own (the island-side ports) is placed by where its lane ends.
        final to = _resolvePosition(step.destination, destinationName, destinationPosition) ??
            (isSea ? (customPts ?? sharedLane)?.last : null);
        if (to == null) continue;
        if (isSea) {
          seaStarted = true;
          departurePort ??= step.origin;
          addLeg(customPts ?? sharedLane ?? [points.last, to], true);
        } else {
          addLeg(customPts ?? await road(points.last, to), false);
          if (!alive()) return null;
          final matched = _byName(step.destination);
          if (matched != null) cursorMunicipality = matched.municipality;
        }
      }

      if (segs.isEmpty) return null;
      // Always end exactly at the destination's own marker, even if the last resolved step
      // (usually a port) sits a short distance from it.
      // After a boat leg the pin can be on another part of the island (Libertad port, pin at Mabini): the rest is a
      // road, never more sea. A pin within a short walk of the pier is simply joined to it.
      if (segs.last.isSea && _meters(points.last, destinationPosition) > _landingGapM) {
        addLeg(await road(points.last, destinationPosition), false);
      } else {
        addLeg([points.last, destinationPosition], segs.last.isSea);
      }
      return RoutePlan(points, segs, departurePort: departurePort);
    } catch (e, st) {
      debugPrint('[RoutePathBuilder] build failed: $e\n$st');
      return null;
    }
  }

  /// Personal transport to a destination across the sea: drive on the real streets to the port the first boat leaves
  /// from, then follow each boat leg's traced lane (a straight line only for a crossing nobody has traced), landing on
  /// the destination. [crossing] is the destination's own sea-crossing legs (from → to station names), so it needs no
  /// published route from the tourist's nearest starting point. Null when a port cannot be placed on the map.
  Future<RoutePlan?> buildPersonalCrossing({
    required LatLng start,
    required List<({String from, String to})> crossing,
    required String destinationName,
    required LatLng destinationPosition,
    bool Function()? isActive,
  }) async {
    bool alive() => isActive?.call() ?? true;
    if (crossing.isEmpty) return null;
    try {
      final points = <LatLng>[start];
      final segs = <RouteSegment>[];

      void addLeg(List<LatLng> leg, bool sea) {
        if (leg.isEmpty) return;
        final from = points.length - 1;
        final last = points.last;
        final dup = leg.first.latitude == last.latitude && leg.first.longitude == last.longitude;
        points.addAll(dup ? leg.skip(1) : leg);
        final to = points.length - 1;
        if (to <= from) return;
        if (segs.isNotEmpty && segs.last.isSea == sea) {
          segs[segs.length - 1] = RouteSegment(segs.last.start, to, sea);
        } else {
          segs.add(RouteSegment(from, to, sea));
        }
      }

      Future<List<LatLng>> road(LatLng a, LatLng b) async {
        final r = await directions.getDrivingRoute(origin: a, destination: b);
        return r != null && r.length > 1 ? r : [a, b];
      }

      for (final leg in crossing) {
        // A port with no pin of its own (the island-side ports) is placed by the end of the traced lane.
        final lane = await _tracedLane(leg.from, leg.to);
        final from = _resolvePosition(leg.from, destinationName, destinationPosition) ?? (lane?.first);
        final to = _resolvePosition(leg.to, destinationName, destinationPosition) ?? lane?.last ?? destinationPosition;
        if (from == null) return null;
        // The car goes to the pier first (OSRM); between two boat legs it drives on if they meet at different places.
        final here = points.last;
        if (here.latitude != from.latitude || here.longitude != from.longitude) {
          addLeg(await road(here, from), false);
          if (!alive()) return null;
        }
        addLeg(lane ?? [points.last, to], true);
      }
      if (!segs.any((g) => g.isSea)) return null;
      if (_meters(points.last, destinationPosition) > _landingGapM) {
        addLeg(await road(points.last, destinationPosition), false);
      } else {
        addLeg([points.last, destinationPosition], true);
      }
      return RoutePlan(points, segs, departurePort: crossing.first.from);
    } catch (e, st) {
      debugPrint('[RoutePathBuilder] personal crossing failed: $e\n$st');
      return null;
    }
  }

  List<SeaLeg>? _seaLegs;

  /// The admin-traced lane for the boat leg [from] → [to] from `GET /routes/sea-legs` (saved on the
  /// device, so it works offline after one online load). Null when that crossing was never traced.
  Future<List<LatLng>?> _tracedLane(String from, String to) async {
    try {
      _seaLegs ??= await RouteApiService().getSeaLegs();
    } catch (_) {
      return null; // the straight sea line still draws
    }
    for (final leg in _seaLegs!) {
      if (leg.fromName == from && leg.toName == to) return leg.lane;
    }
    return null;
  }

  LatLng? _resolvePosition(String name, String destinationName, LatLng destinationPosition) {
    final n = name.trim().toLowerCase();
    if (n.isEmpty) return null;
    if (n == destinationName.trim().toLowerCase()) return destinationPosition;
    final p = _byName(name);
    if (p == null || p.latitude == null || p.longitude == null) return null;
    return LatLng(p.latitude!, p.longitude!);
  }

  NearestStartingPointResult? _byName(String name) {
    final n = name.trim().toLowerCase();
    if (n.isEmpty) return null;
    for (final p in startingPoints) {
      if (p.name.trim().toLowerCase() == n) return p;
    }
    return null;
  }

  LatLng? _portForMunicipality(String municipality) {
    final m = municipality.trim().toLowerCase();
    if (m.isEmpty) return null;
    for (final p in startingPoints) {
      if (p.latitude == null || p.longitude == null) continue;
      if (p.municipality.trim().toLowerCase() != m) continue;
      if ((p.type ?? '').toLowerCase().contains('port')) return LatLng(p.latitude!, p.longitude!);
    }
    return null;
  }
}
