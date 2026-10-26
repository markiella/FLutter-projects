import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/features/routes/models/starting_point_suggestion.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/offline_starting_point_suggester.dart';

void main() {
  late OfflineNetwork net;
  final now = DateTime(2026, 10, 25, 9);

  setUpAll(() {
    net = OfflineNetwork.fromGeoJson(
      File(OfflineNetwork.pointsAsset).readAsStringSync(),
      File(OfflineNetwork.legsAsset).readAsStringSync(),
    );
  });

  LatLng near(String name, {double dLat = 0}) {
    final p = net.startingPoints.firstWhere((s) => s.name == name).position;
    return LatLng(p.latitude + dLat, p.longitude);
  }

  test('destinations not in the bundled network are left to the existing fallback', () {
    final s = OfflineStartingPointSuggester(net).suggest(destinationName: 'Sambawan Island', position: near('Talahid'));
    expect(s, isNull);
  });

  test('right next to a starting point: it is suggested, with 4 alternatives and road-measured access options', () {
    final s = OfflineStartingPointSuggester(net).suggest(
      destinationName: 'Agta Beach Resort',
      position: near('Talahid', dLat: 0.0005),
      accuracyMeters: 10,
      fixTime: now,
      now: now,
    )!;
    expect(s.status, SuggestionStatus.ok);
    expect(s.suggested!.name, 'Talahid');
    expect(s.alternatives, hasLength(4));
    expect(s.isFar, isFalse);
    expect(s.messages, contains(OfflineStartingPointSuggester.offlineMessage));
    expect(s.suggested!.accessOptions.map((a) => a.mode), ['walking', 'sikad-sikad', 'motorcycle']);
    expect(s.suggested!.isStraightLine, isFalse);
    // Alternatives are ordered by road distance.
    final d = s.alternatives.map((a) => a.distanceM).toList();
    expect(d, orderedEquals([...d]..sort()));
    expect(s.estimateNote, isNotNull);
  });

  test('beyond T: far warning, roadside advice and the 3 safety tips', () {
    final s = OfflineStartingPointSuggester(net, parameters: {'farThresholdM': 100}).suggest(
      destinationName: 'Agta Beach Resort',
      position: near('Talahid', dLat: 0.003), // ~330 m away
      accuracyMeters: 10,
      fixTime: now,
      now: now,
    )!;
    expect(s.isFar, isTrue);
    expect(s.flags, containsAll(['FAR', 'ROADSIDE_WAITING']));
    expect(s.suggested!.roadsideTips, hasLength(3));
  });

  test('the admin\'s k and speeds are used', () {
    final s = OfflineStartingPointSuggester(net, parameters: {
      'candidateCount': 3,
      'speeds': {'walking': 6.0},
    }).suggest(destinationName: 'Agta Beach Resort', position: near('Talahid', dLat: 0.0005), fixTime: now, now: now)!;
    expect(s.alternatives, hasLength(2));
    final walk = s.suggested!.accessOptions.firstWhere((a) => a.mode == 'walking');
    expect(walk.timeMinutes, (walk.distanceM / 1000 / 6.0 * 60).round().clamp(1, 1 << 30));
  });

  test('no GPS: NO_POSITION with every reachable starting point sorted by name', () {
    final s = OfflineStartingPointSuggester(net).suggest(destinationName: 'Agta Beach Resort')!;
    expect(s.status, SuggestionStatus.noPosition);
    final names = s.availablePoints.map((p) => p.name).toList();
    expect(names.length, net.startingPoints.length);
    expect(names, orderedEquals([...names]..sort()));
    expect(s.message, contains('offline'));
  });

  test('poor accuracy or an old fix: REFRESH_LOCATION', () {
    final sug = OfflineStartingPointSuggester(net);
    expect(
      sug.suggest(destinationName: 'Agta Beach Resort', position: near('Talahid'), accuracyMeters: 80, fixTime: now, now: now)!.status,
      SuggestionStatus.refreshLocation,
    );
    expect(
      sug
          .suggest(
            destinationName: 'Agta Beach Resort',
            position: near('Talahid'),
            accuracyMeters: 5,
            fixTime: now.subtract(const Duration(seconds: 30)),
            now: now,
          )!
          .status,
      SuggestionStatus.refreshLocation,
    );
  });
}
