// Phase 2 — real recommendation → itinerary result.
// MOCKED tests: fake API service, real repository + real result screen.
// (Live-backend checks are in live_recommendation_test.dart.)

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile_tourism_ai_app/core/network/api_exception.dart';
import 'package:mobile_tourism_ai_app/core/router/app_router.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transition_data.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/data/transport/route_option.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/result/itinerary_result_screen.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';

// Shape copied from a real POST /api/v1/recommendations/query response.
Map<String, dynamic> _routeJson({
  String id = 'r_best',
  num fare = 915,
  num minutes = 100,
  num transfers = 2,
  num score = 100,
  String? note = 'Book charter early — limited slots per day.',
}) =>
    {
      'routeId': id,
      'label': 'Recommended',
      'originName': 'Almeria',
      'destinationName': 'Sambawan Island',
      'totalFarePHP': fare,
      'totalDurationMinutes': minutes,
      'numberOfTransfers': transfers,
      'safetyStatus': 'safe',
      'recommendationScore': score,
      'scoreBreakdown': {'costScore': 100, 'timeScore': 100},
      'availabilityNote': null,
      'note': note,
      'steps': [
        {
          'sequence': 1, 'fromName': 'Almeria', 'toName': 'Kawayan',
          'transportMode': 'Multicab', 'providerName': 'Test Coop',
          'farePHP': 55, 'fareType': 'per_person', 'durationMinutes': 45,
          'fareSource': 'Biliran Tourism Office', 'departureInfo': '6:00 AM',
          'arrivalInfo': null, 'transferNote': 'Board at the terminal',
        },
        {
          'sequence': 2, 'fromName': 'Kawayan', 'toName': 'Sambawan Island',
          'transportMode': 'Boat Charter', 'providerName': null,
          'farePHP': fare - 55, 'fareType': 'per_charter', 'durationMinutes': 55,
          'fareSource': 'Biliran Tourism Office', 'departureInfo': null,
          'arrivalInfo': null, 'transferNote': null,
        },
      ],
    };

class FakeApi extends RecommendationApiService {
  FakeApi(this.handler);
  final Future<List<RouteOption>> Function(String origin, String destId) handler;
  final calls = <(String, String)>[];
  @override
  Future<List<RouteOption>> queryRecommendations({
    required String originName,
    required String destinationId,
    String preferenceProfile = 'recommended',
  }) {
    calls.add((originName, destinationId));
    return handler(originName, destinationId);
  }
}

final _dest = DestinationItem.fromJson({
  '_id': '64b000000000000000000001',
  'slug': 'sambawan-island',
  'name': 'Sambawan Island',
  'category': 'Island',
  'location': {'municipality': 'Almeria', 'province': 'Biliran Province'},
});

class FakeDestRepo extends TouristDestinationRepository {
  @override
  Future<void> fetchDestinations({String? category, String? search}) async {}
  @override
  List<DestinationItem> get destinations => [_dest];
  @override
  DestinationItem? findByName(String name) =>
      (name.toLowerCase().contains(_dest.title.toLowerCase())) ? _dest : null;
}

Future<void> _pumpResult(
  WidgetTester tester,
  TouristRecommendationRepository repo, {
  TransitionPayload? payload,
}) async {
  final orig = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.exceptionAsString().contains('overflowed')) return; // Ahem test font is wider
    orig?.call(d);
  };
  addTearDown(() => FlutterError.onError = orig);
  tester.view.physicalSize = const Size(1170, 9000);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);

  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, _) => const Scaffold(body: Text('HOME'))),
    GoRoute(
      path: AppRouter.itineraryResult,
      builder: (_, s) => ItineraryResultScreen(payload: s.extra as TransitionPayload?),
    ),
  ]);
  await tester.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider<TouristDestinationRepository>(create: (_) => FakeDestRepo()),
      ChangeNotifierProvider<TouristRecommendationRepository>.value(value: repo),
      ChangeNotifierProvider<AuthRepository>.value(value: AuthRepository.instance),
    ],
    child: ScreenUtilInit(
      designSize: const Size(390, 844),
      builder: (_, _) => MaterialApp.router(
        routerConfig: router,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
      ),
    ),
  ));
  router.push(AppRouter.itineraryResult,
      extra: payload ??
          TransitionPayload(
              destinationName: _dest.title, heroTag: 'tag', originName: 'Almeria'));
  for (var i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUpAll(() => SharedPreferences.setMockInitialValues({}));

  group('response mapping', () {
    test('RouteOption.fromJson keeps the backend totals, steps and score', () {
      final r = RouteOption.fromJson(_routeJson());
      expect(r.totalFare, 915); // backend total, not recomputed
      expect(r.totalDurationMinutes, 100);
      expect(r.transfers, 2);
      expect(r.recommendationScore, 100);
      expect(r.originName, 'Almeria');
      expect(r.safetyStatus, 'safe');
      expect(r.note, contains('Book charter'));
      expect(r.segments, hasLength(2));
      expect(r.segments[0].origin, 'Almeria');
      expect(r.segments[0].destination, 'Kawayan');
      expect(r.segments[0].departureInfo, '6:00 AM');
      expect(r.segments[0].providerName, 'Test Coop');
      expect(r.segments[1].perPerson, isFalse);
      expect(r.routeSummary, 'Almeria → Kawayan → Sambawan Island');
    });

    test('missing optional fields stay null / derived, never invented', () {
      final r = RouteOption.fromJson({
        'routeId': 'x',
        'steps': [
          {'fromName': 'A', 'toName': 'B', 'transportMode': 'Van', 'farePHP': 10, 'durationMinutes': 5},
        ],
      });
      expect(r.recommendationScore, isNull);
      expect(r.safetyStatus, isNull);
      expect(r.numberOfTransfers, isNull);
      expect(r.transfers, 0); // derived from steps
      expect(r.totalFare, 10); // summed from steps only because backend sent none
    });
  });

  group('repository', () {
    test('success keeps backend order and remembers origin + destination', () async {
      final api = FakeApi((_, _) async => [
            RouteOption.fromJson(_routeJson(id: 'first', score: 90)),
            RouteOption.fromJson(_routeJson(id: 'second', score: 95)), // higher but returned second
          ]);
      final repo = TouristRecommendationRepository(apiService: api);
      await repo.fetchRecommendations(destination: _dest, originName: 'Almeria');
      expect(repo.status, RecommendationStatus.success);
      expect(repo.recommendedRoutes.map((r) => r.id), ['first', 'second']); // not re-ranked
      expect(api.calls, [('Almeria', _dest.backendId)]);
      expect(repo.matches(originName: 'Almeria', destinationName: _dest.title), isTrue);
      expect(repo.matches(originName: 'Naval', destinationName: _dest.title), isFalse);
    });

    test('empty answer → empty status, no static fallback', () async {
      final repo = TouristRecommendationRepository(apiService: FakeApi((_, _) async => []));
      await repo.fetchRecommendations(destination: _dest, originName: 'Almeria');
      expect(repo.status, RecommendationStatus.empty);
      expect(repo.recommendedRoutes, isEmpty);
    });

    test('API error and connectivity failure are distinguished', () async {
      final repo = TouristRecommendationRepository(
          apiService: FakeApi((_, _) async => throw const ApiException(message: 'boom', statusCode: 500, type: ApiExceptionType.serverError)));
      await repo.fetchRecommendations(destination: _dest, originName: 'Almeria');
      expect(repo.status, RecommendationStatus.error);
      expect(repo.isOffline, isFalse);
      expect(repo.recommendedRoutes, isEmpty);

      final off = TouristRecommendationRepository(
          apiService: FakeApi((_, _) async => throw ApiException.networkError()));
      await off.fetchRecommendations(destination: _dest, originName: 'Almeria');
      expect(off.status, RecommendationStatus.error);
      expect(off.isOffline, isTrue);
    });
  });

  group('result screen', () {
    testWidgets('renders the actual response and no static sample itinerary', (tester) async {
      final api = FakeApi((_, _) async => [
            RouteOption.fromJson(_routeJson()),
            RouteOption.fromJson(_routeJson(id: 'alt', fare: 700, minutes: 130, transfers: 3, score: 40)),
          ]);
      final repo = TouristRecommendationRepository(apiService: api);
      await _pumpResult(tester, repo);

      // Requested exactly once with the selected origin and destination id.
      expect(api.calls, [('Almeria', _dest.backendId)]);

      // Values that only exist in the mocked response.
      expect(find.textContaining('₱915.00'), findsWidgets);
      expect(find.text('1 h 40 min'), findsOneWidget);
      expect(find.text('Almeria'), findsWidgets);
      expect(find.textContaining('Almeria → Kawayan → Sambawan Island'), findsWidgets);
      expect(find.textContaining('6:00 AM'), findsOneWidget);
      expect(find.textContaining('Book charter early'), findsOneWidget);
      // Second ranked option, backend score. Lazily-built list items below the (taller) estimate
      // note may be off-screen in the test viewport, so look past the visible area.
      expect(find.text('Score 40', skipOffstage: false), findsOneWidget);
      expect(find.textContaining('₱700.00', skipOffstage: false), findsOneWidget); // priced from its own steps

      // The old hardcoded sample itinerary must be gone.
      for (final s in [
        'Naval Town Plaza',
        'Sambawan Port (Higatangan)',
        '~10 hrs',
        'Itinerary saved!',
        'Starting point — assemble at Naval terminal',
      ]) {
        expect(find.text(s), findsNothing, reason: s);
      }
    });

    testWidgets('empty recommendation shows an honest empty state', (tester) async {
      final repo = TouristRecommendationRepository(apiService: FakeApi((_, _) async => []));
      await _pumpResult(tester, repo);
      expect(find.textContaining('no published route from Almeria'), findsOneWidget);
      expect(find.text('Go back'), findsOneWidget);
      expect(find.text('Naval Town Plaza'), findsNothing);
    });

    testWidgets('API error shows retry; retry keeps origin and destination', (tester) async {
      var fail = true;
      final api = FakeApi((_, _) async {
        if (fail) {
          throw const ApiException(message: 'x', statusCode: 500, type: ApiExceptionType.serverError);
        }
        return [RouteOption.fromJson(_routeJson())];
      });
      final repo = TouristRecommendationRepository(apiService: api);
      await _pumpResult(tester, repo);
      expect(find.text('Retry'), findsOneWidget);
      expect(find.textContaining("Couldn't get a route recommendation"), findsOneWidget);

      fail = false;
      await tester.tap(find.text('Retry'));
      for (var i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(api.calls, [('Almeria', _dest.backendId), ('Almeria', _dest.backendId)]);
      expect(find.textContaining('₱915.00'), findsWidgets);
    });

    testWidgets('with a connecting ride, each card shows its own mode, provider and note (not the next ride\'s)',
        (tester) async {
      // The real Bliss Calumpang → Sambawan answer: the server's steps start with the connecting tricycle.
      final json = jsonDecode(File('test/fixtures/journey_sambawan.json').readAsStringSync()) as Map<String, dynamic>;
      final route = RouteOption.fromJson((json['data'] as List).first as Map<String, dynamic>);
      final repo = TouristRecommendationRepository(apiService: FakeApi((_, _) async => [route]));
      await _pumpResult(tester, repo);

      String card(int n) => [
            for (final e in find.descendant(of: find.byKey(Key('ride-step-$n')), matching: find.byType(Text)).evaluate())
              (e.widget as Text).data ?? '',
          ].join('\n');
      expect(card(1), contains('Tricycle'));
      expect(card(1), contains('where this route begins'));
      expect(card(2), contains('Multicab'));
      expect(card(2), isNot(contains('Tricycle')));
      expect(card(2), contains('Naval - Kawayan Transport Cooperative'));
      expect(card(2), isNot(contains('where this route begins')));
      expect(card(3), contains('Habal-habal'));
      expect(card(3), isNot(contains('Cooperative')));
    });

    testWidgets('connectivity failure shows the unreachable message', (tester) async {
      final repo = TouristRecommendationRepository(
          apiService: FakeApi((_, _) async => throw ApiException.networkError()));
      await _pumpResult(tester, repo);
      expect(find.textContaining("Can't reach the server"), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);
    });

    testWidgets('missing origin: no request and no itinerary', (tester) async {
      final api = FakeApi((_, _) async => [RouteOption.fromJson(_routeJson())]);
      final repo = TouristRecommendationRepository(apiService: api);
      await _pumpResult(tester, repo,
          payload: TransitionPayload(destinationName: _dest.title, heroTag: 'tag'));
      expect(api.calls, isEmpty);
      expect(find.textContaining('No starting point was selected'), findsOneWidget);
      expect(find.textContaining('₱915.00'), findsNothing);
    });

    testWidgets('unknown destination: no request, error state without retry loop', (tester) async {
      final api = FakeApi((_, _) async => [RouteOption.fromJson(_routeJson())]);
      final repo = TouristRecommendationRepository(apiService: api);
      await _pumpResult(tester, repo,
          payload: const TransitionPayload(
              destinationName: 'Nowhere Land', heroTag: 't', originName: 'Almeria'));
      expect(api.calls, isEmpty);
      expect(find.textContaining("Couldn't get a route recommendation"), findsOneWidget);
    });
  });
}
