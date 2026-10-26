import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/route_path_builder.dart';

/// The detour margin the app uses to prefer waiting by the road (see OfflineNetwork.roadsideDetourMeters).
class NetworkPathRule {
  static double get detour => OfflineNetwork.roadsideDetourMeters;
}

void main() {
  late OfflineNetwork net;

  setUpAll(() {
    net = OfflineNetwork.fromGeoJson(
      File(OfflineNetwork.pointsAsset).readAsStringSync(),
      File(OfflineNetwork.legsAsset).readAsStringSync(),
    );
  });

  test('every starting point except the off-island port is on the road network', () {
    expect(net.hasPoint('Talahid'), isTrue);
    expect(net.hasPoint('Hospital'), isTrue); // 366 m off the road → joined by a connector
    expect(net.hasPoint('Maripipi Port'), isFalse);
  });

  test('starting point → main road cut at the junction → spur → destination', () {
    final path = net.pathBetween('Bus/Van Terminal', 'Agta Beach Resort')!;
    final kinds = path.segments.map((s) => s.kind).toList();
    expect(kinds.first, NetworkLegKind.mainRoad);
    expect(kinds, contains(NetworkLegKind.spur));
    expect(path.junctionName, 'Talahid Junction 1');

    final spur = path.segments.firstWhere((s) => s.kind == NetworkLegKind.spur);
    expect(spur.legIds, ['S01']);
    expect(spur.isWalking, isTrue);
    // The main road ends where the spur begins: no gap between the two lines.
    final main = path.segments.first;
    expect(main.points.last, spur.points.first);
    // Talahid Junction 1 lies on M02, so all of M01 and only a slice of M02 are used.
    // M07 and M08 run along the first stretch of M01 in Naval town, so the slice may be named after them.
    expect(main.legIds, containsAll(['M01', 'M02']));
    expect(main.distanceMeters, lessThan(8413 + 9024));
  });

  test('main-road stretches across several legs are joined into one line', () {
    final path = net.pathBetween('Kawayan Terminal', 'Mainit Hot Spring')!;
    final main = path.segments.where((s) => s.kind == NetworkLegKind.mainRoad).toList();
    expect(main, hasLength(1));
    expect(main.single.legIds, containsAll(['M03', 'M04'])); // M08 shares M04's road near Caibiran
  });

  test('the cross-island road is used when it is shorter than going around', () {
    // Villa Vicenta Junction is on M04 near Caibiran: M08 then back along M04 beats M01→M03.
    final path = net.pathBetween('Bus/Van Terminal', 'Mainit Hot Spring')!;
    expect(path.segments.first.legIds, contains('M08'));
    expect(path.segments.first.legIds, isNot(contains('M03')));
    expect(path.junctionName, 'Villa Vicenta Junction');
  });

  test('trail legs follow the road-end spur (Mt. Camp Beben)', () {
    final path = net.pathBetween('Kawayan Terminal', 'Mt. Camp Beben')!;
    final trail = path.segments.firstWhere((s) => s.kind == NetworkLegKind.trail);
    expect(trail.legIds, ['T01']);
    expect(trail.needsReview, isTrue);
  });

  test('every land destination in the kit is reachable from the Naval terminal', () {
    final unreachable = [
      for (final d in net.destinationNames)
        if (net.pathBetween('Bus/Van Terminal', d) == null) d,
    ];
    expect(unreachable, isEmpty);
    expect(net.destinationNames.length, greaterThanOrEqualTo(20));
  });

  test('a network path becomes a map plan: road, then the spur coloured by how it is travelled', () {
    final plan = RoutePlan.fromNetwork(net.pathBetween('Bus/Van Terminal', 'Ulan-ulan Falls')!);
    expect(plan.segs.first.kind, RouteLineKind.road);
    expect(plan.segs.map((g) => g.kind), contains(RouteLineKind.pakyaw)); // S05 is 6.6 km
    expect(plan.hasSea, isFalse);
    expect(plan.junctionName, 'Jamorawon Junction 1');
    // Segments are back to back over one point list.
    for (var i = 1; i < plan.segs.length; i++) {
      expect(plan.segs[i].start, plan.segs[i - 1].end);
    }
    expect(plan.segs.last.end, plan.points.length - 1);

    final trail = RoutePlan.fromNetwork(net.pathBetween('Kawayan Terminal', 'Mt. Camp Beben')!);
    expect(trail.segs.last.kind, RouteLineKind.walk);
    expect(trail.segs.last.unverified, isTrue);
  });

  test('from a position near a starting point: the way there, then the trip from it — never a walk along the road', () {
    // About 100 m from the Talahid starting point.
    final talahid = net.startingPoints.firstWhere((p) => p.name == 'Talahid').position;
    final near = LatLng(talahid.latitude + 0.0009, talahid.longitude);
    final path = net.pathFromPosition(near, 'Agta Beach Resort')!;
    expect(path.approachTo, 'Talahid');
    expect(path.segments.first.kind, NetworkLegKind.approach);
    expect(path.segments.first.points.first, near);
    expect(path.approachMeters, inInclusiveRange(80, 130));
    expect(path.segments.skip(1).map((s) => s.kind), isNot(contains(NetworkLegKind.approach)));
    expect(path.segments.map((s) => s.kind), contains(NetworkLegKind.mainRoad));
    expect(path.junctionName, 'Talahid Junction 1');
    // The trip after the approach is the same one pathBetween gives from that starting point.
    final trip = net.pathBetween('Talahid', 'Agta Beach Resort')!;
    expect(path.distanceMeters, closeTo(trip.distanceMeters + path.approachMeters, 1));
    // A tourist already at the starting point gets no approach line.
    final there = net.pathFromPosition(talahid, 'Agta Beach Resort')!;
    expect(there.approachTo, 'Talahid');
    expect(there.approachMeters, 0);
    expect(there.segments.first.kind, isNot(NetworkLegKind.approach));
  });

  test('the starting point chosen is the nearest one that can reach the destination', () {
    final talahid = net.startingPoints.firstWhere((p) => p.name == 'Talahid').position;
    final point = net.nearestStartingPointFor(LatLng(talahid.latitude + 0.0004, talahid.longitude), 'Agta Beach Resort');
    expect(point!.name, 'Talahid');
    // Every destination keeps working from anywhere: a position out at sea still gets a starting point.
    expect(net.nearestStartingPointFor(const LatLng(12.1, 124.6), 'Agta Beach Resort'), isNotNull);
    expect(net.nearestStartingPointFor(const LatLng(11.6, 124.4), 'No Such Place'), isNull);
  });

  test('from far away (off the island): approach line to the nearest starting point, then the road', () {
    const farNorth = LatLng(12.1, 124.6);
    final path = net.pathFromPosition(farNorth, 'Agta Beach Resort')!;
    expect(path.segments.first.kind, NetworkLegKind.approach);
    expect(path.approachTo, isNotNull);
    expect(path.approachMeters, greaterThan(OfflineNetwork.maxRoadOffsetMeters));
    expect(path.segments.skip(1).first.kind, isNot(NetworkLegKind.approach));
    expect(path.junctionName, 'Talahid Junction 1');

    final plan = RoutePlan.fromNetwork(path);
    expect(plan.segs.first.kind, RouteLineKind.approach);
    expect(plan.approachTo, path.approachTo);
  });

  test('a destination with no spur snaps to the main road and ends with a short walk', () {
    final m02 = net.overviewLines.firstWhere((s) => s.legIds.contains('M02')).points;
    final onRoad = m02[m02.length ~/ 2];
    final cafe = LatLng(onRoad.latitude + 0.0009, onRoad.longitude); // about 100 m off the road
    final path = net.pathBetween('Talahid', 'Roadside Cafe', toPosition: cafe)!;
    final road = path.segments.firstWhere((s) => s.kind == NetworkLegKind.mainRoad);
    expect(road.fare, greaterThan(0));
    expect(path.segments.last.kind, NetworkLegKind.connector);
    expect(path.segments.last.points.last, cafe);
    expect(path.segments.last.distanceMeters, inInclusiveRange(60, 140));
    expect(path.segments.last.minutes, greaterThan(0)); // the walk is timed
    for (var i = 1; i < path.segments.length; i++) {
      expect(path.segments[i].points.first, path.segments[i - 1].points.last);
    }
    // Too far from any road: not reachable on foot.
    expect(net.pathBetween('Talahid', 'Far Lodge', toPosition: const LatLng(11.95, 124.9)), isNull);
    expect(net.canReachByRoad(cafe), isTrue);
    expect(net.canReachByRoad(const LatLng(11.95, 124.9)), isFalse);
  });

  test('from a position: the same snap rule at the destination end, and the same stretch of road', () {
    final m02 = net.overviewLines.firstWhere((s) => s.legIds.contains('M02')).points;
    final onRoad = m02[m02.length ~/ 2];
    final cafe = LatLng(onRoad.latitude + 0.0009, onRoad.longitude);
    final from = LatLng(m02.first.latitude, m02.first.longitude);
    final path = net.pathFromPosition(from, 'Roadside Cafe', toPosition: cafe)!;
    expect(path.approachTo, isNotNull);
    expect(path.segments.map((s) => s.kind), contains(NetworkLegKind.mainRoad));
    expect(path.segments.last.points.last, cafe);

    // Start near the destination's own stretch of road: the trip still ends at the destination.
    final near = LatLng(onRoad.latitude - 0.0004, onRoad.longitude - 0.002);
    final short = net.pathFromPosition(near, 'Roadside Cafe', toPosition: cafe)!;
    expect(short.segments.last.points.last, cafe);
    expect(short.approachTo, isNotNull);
  });

  test('the straight way to the starting point can be swapped for a road line without disturbing the trip', () {
    final talahid = net.startingPoints.firstWhere((p) => p.name == 'Talahid').position;
    final near = LatLng(talahid.latitude + 0.0009, talahid.longitude);
    final plan = RoutePlan.fromNetwork(net.pathFromPosition(near, 'Agta Beach Resort')!);
    final road = [near, LatLng(near.latitude - 0.0003, near.longitude + 0.0002), talahid];
    final swapped = plan.withApproachLine(road);

    expect(swapped.segs.first.kind, RouteLineKind.approach);
    expect(swapped.points.sublist(0, 3), road);
    expect(swapped.segs.length, plan.segs.length);
    // Every other stretch keeps its kind and covers the same points as before.
    for (var i = 1; i < plan.segs.length; i++) {
      expect(swapped.segs[i].kind, plan.segs[i].kind);
      expect(swapped.points.sublist(swapped.segs[i].start, swapped.segs[i].end + 1),
          plan.points.sublist(plan.segs[i].start, plan.segs[i].end + 1));
    }
    // A plan with no approach stretch is returned as it is.
    final trip = RoutePlan.fromNetwork(net.pathBetween('Talahid', 'Agta Beach Resort')!);
    expect(identical(trip.withApproachLine(road), trip), isTrue);
  });

  group('where the trip begins for a tourist who is not at a starting point', () {
    LatLng pin(String name) {
      final points = jsonDecode(File(OfflineNetwork.pointsAsset).readAsStringSync())['features'] as List;
      final f = points.firstWhere((f) => f['properties']['name'] == name && f['properties']['kind'] != 'destination');
      final c = f['geometry']['coordinates'] as List;
      return LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble());
    }

    test('beside the destination\'s spur, with the starting point behind: wait at your own road entry — the trip is cut to start there', () {
      final junction = pin('Talahid Junction 1');
      final user = LatLng(junction.latitude + 0.0005, junction.longitude); // about 55 m from the junction
      final trips = net.tripsFromPosition(user, 'Agta Beach Resort');

      expect(trips.recommended, BoardingKind.roadside);
      final side = trips.roadside!;
      expect(side.boarding, BoardingKind.roadside);
      // The junction is beyond the road entry toward the destination, so it is NOT the waiting spot.
      expect(side.boardingPlace, isNull);
      expect(side.boardingPoint, isNot(junction));
      // The road entry is within 40 m of the user, so there is no separate line for the way there.
      expect(side.approachMeters, lessThan(OfflineNetwork.atStartingPointMeters));
      // Only the short stretch from the entry to the junction is ridden, then the spur: no backtracking.
      final ride = side.segments.firstWhere((s) => s.kind == NetworkLegKind.mainRoad);
      expect(ride.distanceMeters, lessThan(150));
      expect(side.segments.firstWhere((s) => s.kind == NetworkLegKind.spur).legIds, ['S01']);
      expect(side.distanceMeters, lessThan(trips.viaStartingPoint!.distanceMeters - NetworkPathRule.detour));
      // The other way is still there to switch to.
      expect(trips.viaStartingPoint!.boarding, BoardingKind.startingPoint);
    });

    test('right beside a starting point, waiting by the road saves nothing: stay with the starting point', () {
      final talahid = pin('Talahid');
      final user = LatLng(talahid.latitude + 0.0003, talahid.longitude);
      final trips = net.tripsFromPosition(user, 'Ulan-ulan Falls');
      expect(trips.recommended, BoardingKind.startingPoint);
      expect(trips.viaStartingPoint!.boardingPlace, 'Talahid');
      expect(trips.roadside, isNotNull); // still offered as the switch
    });

    LatLng walkAlong(List<LatLng> line, double meters) {
      double d(LatLng a, LatLng b) {
        const k = 111320.0;
        final dx = (b.longitude - a.longitude) * k * 0.98;
        final dy = (b.latitude - a.latitude) * k;
        return math.sqrt(dx * dx + dy * dy);
      }

      var left = meters;
      for (var i = 1; i < line.length; i++) {
        final seg = d(line[i - 1], line[i]);
        if (left <= seg) {
          final t = seg == 0 ? 0.0 : left / seg;
          return LatLng(line[i - 1].latitude + (line[i].latitude - line[i - 1].latitude) * t,
              line[i - 1].longitude + (line[i].longitude - line[i - 1].longitude) * t);
        }
        left -= seg;
      }
      return line.last;
    }

    test('a known place BEHIND the road entry (away from the destination) is accepted as the waiting place', () {
      final ride = net.pathBetween('Talahid', 'Ulan-ulan Falls')!.segments.firstWhere((s) => s.kind == NetworkLegKind.mainRoad);
      final entry = walkAlong(ride.points, 100); // 100 m on from Talahid, in the direction of travel
      final user = LatLng(entry.latitude + 0.0002, entry.longitude);
      final side = net.pathFromRoadside(user, 'Ulan-ulan Falls')!;
      expect(side.boardingPlace, isNotNull); // Talahid (or another place behind the entry)
      final place = side.boardingPlace!;
      final fromPlace = net.pathBetween(place, 'Ulan-ulan Falls')!;
      final lead = fromPlace.segments.first.kind == NetworkLegKind.connector ? fromPlace.segments.first.distanceMeters : 0;
      expect(fromPlace.distanceMeters - lead, greaterThanOrEqualTo(net.roadEntryRemainingMeters(user, 'Ulan-ulan Falls')! - 10));
    });

    test('whatever the position, a chosen place is never ahead of the road entry (swept along the main road)', () {
      final destinations = ['Agta Beach Resort', 'Ulan-ulan Falls', 'Tinago Falls', 'Mainit Hot Spring'];
      var chosenPlaces = 0;
      for (final leg in ['M01', 'M02', 'M03', 'M04']) {
        final line = net.overviewLines.firstWhere((s) => s.legIds.contains(leg)).points;
        for (var meters = 40.0; meters < 4000; meters += 260) {
          final onRoad = walkAlong(line, meters);
          final user = LatLng(onRoad.latitude + 0.0002, onRoad.longitude + 0.0001);
          for (final destination in destinations) {
            final side = net.pathFromRoadside(user, destination);
            final entryLeft = net.roadEntryRemainingMeters(user, destination);
            if (side == null || entryLeft == null || side.boardingPlace == null) continue;
            chosenPlaces++;
            final fromPlace = net.pathBetween(side.boardingPlace!, destination)!;
            final lead = fromPlace.segments.first.kind == NetworkLegKind.connector ? fromPlace.segments.first.distanceMeters : 0;
            expect(fromPlace.distanceMeters - lead, greaterThanOrEqualTo(entryLeft - OfflineNetwork.roadsideAheadToleranceMeters),
                reason: '${side.boardingPlace} is ahead of the entry for a tourist near $leg at ${meters.round()} m going to $destination');
          }
        }
      }
      expect(chosenPlaces, greaterThan(0)); // the sweep did exercise the named-place case
    });

    test('a bare spot on the road when no junction or starting point is within 150 m', () {
      // A point along M01 (Naval – Almeria) that is more than 200 m from every pin.
      final pins = [
        ...net.startingPoints.map((p) => p.position),
        ...(jsonDecode(File(OfflineNetwork.pointsAsset).readAsStringSync())['features'] as List)
            .where((f) => f['properties']['kind'] == 'junction')
            .map((f) {
          final c = f['geometry']['coordinates'] as List;
          return LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble());
        }),
      ];
      double nearestPin(LatLng q) => pins
          .map((p) => (p.latitude - q.latitude).abs() * 111320 + (p.longitude - q.longitude).abs() * 109000)
          .reduce((a, b) => a < b ? a : b);
      final road = net.overviewLines.firstWhere((s) => s.legIds.contains('M01')).points;
      final spot = road.cast<LatLng?>().firstWhere((q) => nearestPin(q!) > 400, orElse: () => null);
      if (spot == null) return; // every stretch of M01 has a pin close by: nothing to check

      final side = net.pathFromRoadside(spot, 'Agta Beach Resort')!;
      expect(side.boarding, BoardingKind.roadside);
      expect(side.boardingPlace, isNull);
      expect(side.boardingPoint, isNotNull);
      expect(side.segments.map((s) => s.kind), contains(NetworkLegKind.mainRoad));
      expect(side.segments.firstWhere((s) => s.kind == NetworkLegKind.spur).legIds, ['S01']);
      // The ride starts at the boarding spot itself.
      final ride = side.segments.firstWhere((s) => s.kind == NetworkLegKind.mainRoad);
      expect(ride.points.first.latitude, closeTo(side.boardingPoint!.latitude, 0.0002));
      expect(ride.fare, greaterThan(0));
    });

    test('a destination on the same piece of road: ride between the boarding spot and the destination', () {
      final m02 = net.overviewLines.firstWhere((s) => s.legIds.contains('M02')).points;
      final onRoad = m02[m02.length ~/ 2];
      final cafe = LatLng(onRoad.latitude + 0.0009, onRoad.longitude);
      final user = LatLng(onRoad.latitude - 0.0006, onRoad.longitude - 0.0005);
      final side = net.pathFromRoadside(user, 'Roadside Cafe', toPosition: cafe)!;
      expect(side.segments.last.points.last, cafe);
      expect(side.boarding, BoardingKind.roadside);
      expect(side.segments.map((s) => s.kind), isNot(contains(NetworkLegKind.spur)));
    });

    test('the admin\'s numbers decide: a larger detour margin keeps the starting point; a smaller reach drops the roadside', () {
      final junction = pin('Talahid Junction 1');
      final user = LatLng(junction.latitude + 0.0005, junction.longitude);
      final margin = OfflineNetwork.roadsideDetourMeters;
      final reach = OfflineNetwork.maxRoadOffsetMeters;
      final place = OfflineNetwork.roadsidePlaceMeters;
      addTearDown(() {
        OfflineNetwork.roadsideDetourMeters = margin;
        OfflineNetwork.maxRoadOffsetMeters = reach;
        OfflineNetwork.roadsidePlaceMeters = place;
      });

      expect(net.tripsFromPosition(user, 'Agta Beach Resort').recommended, BoardingKind.roadside);

      OfflineNetwork.roadsideDetourMeters = 50000; // the saving would have to be 50 km: never
      expect(net.tripsFromPosition(user, 'Agta Beach Resort').recommended, BoardingKind.startingPoint);
      OfflineNetwork.roadsideDetourMeters = margin;

      // The junction is 55 m from the user, so a 10 m radius leaves a bare roadside spot instead of the junction.
      OfflineNetwork.roadsidePlaceMeters = 10;
      expect(net.tripsFromPosition(user, 'Agta Beach Resort').roadside!.boardingPlace, isNull);
      OfflineNetwork.roadsidePlaceMeters = place;

      OfflineNetwork.maxRoadOffsetMeters = 5; // the user is farther than 5 m from the road
      expect(net.tripsFromPosition(user, 'Agta Beach Resort').roadside, isNull);
    });

    test('too far from any road there is no roadside option, only the starting point', () {
      const farNorth = LatLng(12.1, 124.6);
      expect(net.pathFromRoadside(farNorth, 'Agta Beach Resort'), isNull);
      final trips = net.tripsFromPosition(farNorth, 'Agta Beach Resort');
      expect(trips.roadside, isNull);
      expect(trips.recommended, BoardingKind.startingPoint);
      expect(trips.viaStartingPoint!.approachTo, isNotNull);
    });

    test('the plan carries where to board and whether the other choice exists', () {
      final junction = pin('Talahid Junction 1');
      final user = LatLng(junction.latitude + 0.0005, junction.longitude);
      final trips = net.tripsFromPosition(user, 'Agta Beach Resort');
      final plan = RoutePlan.fromNetwork(trips.roadside!, canSwitchBoarding: true, startingPointName: trips.viaStartingPoint!.boardingPlace);
      expect(plan.boarding, BoardingKind.roadside);
      expect(plan.boardingPlace, isNull); // the junction is beyond the road entry, so the entry itself is the spot
      expect(plan.boardingPoint, trips.roadside!.boardingPoint);
      expect(plan.canSwitchBoarding, isTrue);
      expect(plan.startingPointName, trips.viaStartingPoint!.boardingPlace);
      expect(plan.withApproachLine([user, plan.boardingPoint!]).boarding, BoardingKind.roadside);
    });
  });

  test('island destinations and unknown names have no land path', () {
    expect(net.pathBetween('Bus/Van Terminal', 'Sambawan Island'), isNull);
    expect(net.pathBetween('Nowhere', 'Agta Beach Resort'), isNull);
  });

  group('no trip rides a road and then back along it', () {
    double meters(LatLng a, LatLng b) {
      final dx = (b.longitude - a.longitude) * 109000;
      final dy = (b.latitude - a.latitude) * 111320;
      return math.sqrt(dx * dx + dy * dy);
    }

    /// Metres of the trip that retrace a stretch already ridden (sampled every 25 m).
    double retraced(NetworkPath path) {
      final pts = <LatLng>[for (final s in path.segments) ...s.points];
      final r = <LatLng>[pts.first];
      var carry = 0.0;
      for (var i = 1; i < pts.length; i++) {
        final len = meters(pts[i - 1], pts[i]);
        var at = 25 - carry;
        while (at <= len) {
          final t = len == 0 ? 0.0 : at / len;
          r.add(LatLng(pts[i - 1].latitude + (pts[i].latitude - pts[i - 1].latitude) * t,
              pts[i - 1].longitude + (pts[i].longitude - pts[i - 1].longitude) * t));
          at += 25;
        }
        carry = len - (at - 25);
      }
      var count = 0;
      for (var i = 0; i < r.length; i++) {
        for (var j = 0; j < i - 8; j++) {
          if (meters(r[i], r[j]) < 12) {
            count++;
            break;
          }
        }
      }
      return count * 25.0;
    }

    test('Simbahan to Agta Beach Resort goes straight north, not out to the terminal and back', () {
      final path = net.pathBetween('Simbahan', 'Agta Beach Resort', toPosition: LatLng(11.6393, 124.3617))!;
      expect(retraced(path), lessThan(50));
      // The Bus/Van Terminal is further from Agta than Simbahan is, so Simbahan's trip is the shorter one.
      final fromTerminal = net.pathBetween('Bus/Van Terminal', 'Agta Beach Resort', toPosition: LatLng(11.6393, 124.3617))!;
      expect(path.distanceMeters, lessThan(fromTerminal.distanceMeters));
    });

    test('every starting point to every destination (Naval, Caibiran and the rest of the island)', () {
      final offenders = <String>[];
      for (final sp in net.startingPoints) {
        for (final dest in net.destinationNames) {
          final path = net.pathBetween(sp.name, dest);
          if (path == null) continue;
          final back = retraced(path);
          if (back > 150) offenders.add('${sp.name} -> $dest retraces ${back.round()} m');
        }
      }
      expect(offenders, isEmpty);
    });
  });

  test('outside Biliran: Tacloban, Ormoc, Cebu and Manila are outside; Naval, Maripipi and Higatangan are not', () {
    expect(net.isOutsideBiliran(LatLng(11.5612, 124.3946)), isFalse); // Naval
    expect(net.isOutsideBiliran(LatLng(11.7774, 124.3497)), isFalse); // Maripipi
    expect(net.isOutsideBiliran(LatLng(11.5638, 124.2756)), isFalse); // Higatangan
    expect(net.isOutsideBiliran(LatLng(11.2444, 125.0039)), isTrue); // Tacloban
    expect(net.isOutsideBiliran(LatLng(11.0064, 124.6075)), isTrue); // Ormoc
    expect(net.isOutsideBiliran(LatLng(10.3157, 123.8854)), isTrue); // Cebu
    expect(net.isOutsideBiliran(LatLng(14.5995, 120.9842)), isTrue); // Manila
  });
}
