import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/features/routes/models/starting_point_suggestion.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/route_api_service.dart' show SeaLeg;

void main() {
  group('StartingPointSuggestion.fromJson', () {
    test('OK result keeps the suggested point, 4 alternatives, far warning and access options', () {
      final s = StartingPointSuggestion.fromJson({
        'status': 'OK',
        'flags': ['FAR', 'ROADSIDE_WAITING'],
        'messages': ['Rotonda is 1.2 km away; motorized access is advised.', 'You can also walk…'],
        'estimateNote': 'Travel times and fares are average estimates',
        'suggested': {
          'name': 'Rotonda',
          'municipality': 'Biliran',
          'type': 'Sub Terminal',
          'latitude': 11.467082,
          'longitude': 124.478366,
          'distanceM': 1234,
          'distanceBasis': 'road',
          'transfers': 1,
          'roadsideTips': ['Wait on a well-lit part of the road, near houses or residences.'],
          'accessOptions': [
            {'mode': 'walking', 'distanceM': 1100, 'timeMinutes': 14, 'distanceBasis': 'road'},
            {'mode': 'motorcycle', 'distanceM': 1500, 'timeMinutes': 2, 'distanceBasis': 'road'},
          ],
        },
        'alternatives': [
          {'name': 'San Roque', 'municipality': 'Biliran', 'distanceM': 1500, 'distanceBasis': 'road', 'transfers': 1},
        ],
      });

      expect(s.status, SuggestionStatus.ok);
      expect(s.isFar, isTrue);
      expect(s.suggested!.name, 'Rotonda');
      expect(s.suggested!.isStraightLine, isFalse);
      expect(s.suggested!.accessOptions.map((a) => a.mode), ['walking', 'motorcycle']);
      expect(s.alternatives.single.name, 'San Roque');
      expect(s.suggested!.toResult().distanceKm, closeTo(1.234, 1e-9));
      expect(s.suggested!.toResult().isApprox, isFalse);
    });

    test('straight-line distances (offline) are marked approximate', () {
      final s = StartingPointSuggestion.fromJson({
        'status': 'OK',
        'suggested': {'name': 'A', 'municipality': 'Naval', 'distanceM': 400, 'distanceBasis': 'straight-line', 'transfers': 0},
      });
      expect(s.suggested!.isStraightLine, isTrue);
      expect(s.suggested!.toResult().isApprox, isTrue);
    });

    test('each non-OK status parses with its message', () {
      expect(StartingPointSuggestion.fromJson({'status': 'NO_SUPPORTED_ROUTE', 'message': 'x has no supported public transport route yet.'}).status,
          SuggestionStatus.noSupportedRoute);
      expect(StartingPointSuggestion.fromJson({'status': 'REFRESH_LOCATION'}).status, SuggestionStatus.refreshLocation);

      final blocked = StartingPointSuggestion.fromJson({
        'status': 'ROUTE_BLOCKED',
        'message': 'All routes to x are currently unavailable.',
        'details': ['Naval Port → Higatangan Port: the last trip leaves at 12:00.'],
      });
      expect(blocked.status, SuggestionStatus.routeBlocked);
      expect(blocked.details.single, contains('last trip leaves at 12:00'));
      expect(blocked.suggested, isNull);

      final noGps = StartingPointSuggestion.fromJson({
        'status': 'NO_POSITION',
        'availablePoints': [
          {'name': 'Alpha', 'municipality': 'Naval', 'distanceM': 0},
          {'name': 'Zeta', 'municipality': 'Naval', 'distanceM': 0},
        ],
      });
      expect(noGps.status, SuggestionStatus.noPosition);
      expect(noGps.availablePoints.map((p) => p.name), ['Alpha', 'Zeta']);
    });

    test('skipped nearer points surface their closed-leg reasons (LEG_CLOSED)', () {
      final s = StartingPointSuggestion.fromJson({
        'status': 'OK',
        'flags': ['LEG_CLOSED'],
        'suggested': {'name': 'Open Port', 'municipality': 'X', 'distanceM': 300, 'distanceBasis': 'road', 'transfers': 1},
        'skippedPoints': [
          {'name': 'Closed Port', 'details': ['Closed Port → Sambawan Island: Advisory: Typhoon signal #2.']},
        ],
      });
      expect(s.skippedDetails.single, contains('Typhoon signal #2'));
    });
  });

  test('SeaLeg.tryParse reads both ports and the traced lane, and skips legs without positions', () {
    final leg = SeaLeg.tryParse({
      'fromName': 'Kawayan Port',
      'toName': 'Maripipi Port',
      'transportMode': 'Boat',
      'routeCount': 7,
      'from': [124.359178, 11.681867],
      'to': [124.349695, 11.777354],
      'polyline': [[124.359178, 11.681867], [124.35, 11.73], [124.349695, 11.777354]],
    })!;
    expect(leg.from.latitude, 11.681867);
    expect(leg.lane, hasLength(3));
    expect(leg.routeCount, 7);
    expect(SeaLeg.tryParse({'fromName': 'X', 'toName': 'Y', 'from': [124.0, 11.0], 'to': null}), isNull);
    expect(SeaLeg.tryParse({'from': [124.0, 11.0], 'to': [124.1, 11.1], 'polyline': null})!.lane, isNull);
  });
}
