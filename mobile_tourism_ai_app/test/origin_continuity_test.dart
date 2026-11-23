// Phase 1 — selected origin continuity.
// Home suggestion → RouteSelection → Generating → recommendation request.
// Origin is never defaulted to 'Naval'.

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile_tourism_ai_app/core/router/app_router.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transition_data.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/data/transport/route_option.dart';
import 'package:mobile_tourism_ai_app/data/transport/transport_route.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/home/widgets/ai_recommendations_section.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/generating/generating_screen.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/route_selection/route_selection_screen.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';
import 'package:mobile_tourism_ai_app/features/routes/repositories/route_repository.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/route_api_service.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';

// ── Fakes ────────────────────────────────────────────────────────────────────

final _dest = DestinationItem.fromJson({
  '_id': '64b000000000000000000001',
  'slug': 'sambawan-island',
  'name': 'Sambawan Island',
  'category': 'Island',
  'location': {'municipality': 'Almeria', 'province': 'Biliran Province'},
});

final _route = RouteOption(
  id: 'r1',
  label: RouteLabel.recommended,
  description: '',
  tags: const [],
  segments: const [
    TransportRoute(
      origin: 'Almeria',
      destination: 'Sambawan',
      type: TransportType.multicab,
      officialFare: 50,
      durationMinutes: 30,
    ),
  ],
);

class FakeDestRepo extends TouristDestinationRepository {
  @override
  Future<void> fetchDestinations({String? category, String? search}) async {}
  @override
  List<DestinationItem> get destinations => [_dest];
  @override
  bool get isLoading => false;
  @override
  bool get isUsingFallback => false;
  @override
  DestinationItem? findByName(String name) =>
      name.toLowerCase().contains(_dest.title.toLowerCase()) ? _dest : null;
}

class FakeRouteRepo extends TouristRouteRepository {
  final fetchedOrigins = <String?>[];
  bool failing = false;
  @override
  Future<List<RouteOption>> fetchRoutesForDestination({
    required DestinationItem destination,
    String? originName,
  }) async {
    fetchedOrigins.add(originName);
    return [_route];
  }

  @override
  List<RouteOption> get routeOptions => (failing || fetchedOrigins.isEmpty) ? [] : [_route];
  @override
  bool get isLoading => false;
  @override
  bool get isUsingFallback => failing;
  @override
  String? get errorMessage => failing ? 'offline' : null;
}

class FakeRecRepo extends TouristRecommendationRepository {
  final origins = <String>[];
  @override
  Future<List<RouteOption>> fetchRecommendations({
    required DestinationItem destination,
    required String originName,
    String preferenceProfile = 'recommended',
  }) async {
    origins.add(originName);
    return [];
  }
}

class FakeRecApi extends RecommendationApiService {
  final origins = <String>[];
  @override
  Future<List<RouteOption>> queryRecommendations({
    required String originName,
    required String destinationId,
    String preferenceProfile = 'recommended',
  }) async {
    origins.add(originName);
    return [_route];
  }
}

class FakeRouteApi extends RouteApiService {
  @override
  Future<List<String>> getAvailableOrigins() async => ['Almeria', 'Naval'];
  @override
  Future<List<NearestStartingPointResult>> getAllActiveStartingPointsWithCoords() async => [];
}

// ── Harness ──────────────────────────────────────────────────────────────────

class Harness {
  Harness({required this.home}) {
    router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => Scaffold(body: SingleChildScrollView(child: home))),
        GoRoute(
          path: AppRouter.routeSelection,
          builder: (_, s) {
            final p = s.extra as TransitionPayload;
            return RouteSelectionScreen(
                destination: p.destinationName, payload: p, routeApi: FakeRouteApi());
          },
        ),
        GoRoute(
          path: AppRouter.generating,
          builder: (_, s) => GeneratingScreen(payload: s.extra as TransitionPayload?),
        ),
        GoRoute(
          path: AppRouter.itineraryResult,
          builder: (_, s) {
            resultPayload = s.extra as TransitionPayload?;
            return const Scaffold(body: Text('RESULT'));
          },
        ),
      ],
    );
  }

  final Widget home;
  late final GoRouter router;
  TransitionPayload? resultPayload;
  final routeRepo = FakeRouteRepo();
  final recRepo   = FakeRecRepo();

  Widget build() => MultiProvider(
        providers: [
          ChangeNotifierProvider<TouristDestinationRepository>(create: (_) => FakeDestRepo()),
          ChangeNotifierProvider<TouristRouteRepository>.value(value: routeRepo),
          ChangeNotifierProvider<TouristRecommendationRepository>.value(value: recRepo),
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
      );
}

/// The test font (Ahem) is much wider than the real font, so pre-existing
/// RenderFlex overflow warnings appear in tests only; ignore just those.
void _ignoreOverflow() {
  final orig = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.exceptionAsString().contains('overflowed')) return;
    orig?.call(d);
  };
  addTearDown(() => FlutterError.onError = orig);
}

void _bigScreen(WidgetTester tester) {
  _ignoreOverflow();
  tester.view.physicalSize = const Size(1170, 3400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
}

Future<void> _pumpFor(WidgetTester tester, Duration total) async {
  for (var t = Duration.zero; t < total; t += const Duration(milliseconds: 100)) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUpAll(() => SharedPreferences.setMockInitialValues({}));

  test('TransitionPayload: origin is null by default and survives copyWith', () {
    const p = TransitionPayload(destinationName: 'X', heroTag: 't');
    expect(p.originName, isNull); // never defaults to Naval
    final q = p.copyWith(originName: 'Almeria').copyWith(destinationName: 'Y');
    expect(q.originName, 'Almeria');
    expect(q.destinationName, 'Y');
  });

  testWidgets('Home → RouteSelection: selected origin is used and passed on', (tester) async {
    _bigScreen(tester);
    final recApi = FakeRecApi();
    final h = Harness(
        home: AiRecommendationsSection(recommendationApi: recApi, routeApi: FakeRouteApi()));
    await tester.pumpWidget(h.build());
    await _pumpFor(tester, const Duration(milliseconds: 500));

    // No origin chosen yet → no recommendation request at all (no Naval default).
    expect(recApi.origins, isEmpty);

    await tester.tap(find.text('Almeria'));
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(recApi.origins, ['Almeria']);

    await tester.tap(find.text(_dest.title));
    await _pumpFor(tester, const Duration(milliseconds: 800));

    expect(h.router.state.uri.path, AppRouter.routeSelection);
    expect(h.routeRepo.fetchedOrigins, ['Almeria']); // route list fetched for that origin
  });

  testWidgets('RouteSelection → Generating → recommendation request keeps origin; back and result keep it',
      (tester) async {
    _bigScreen(tester);
    final h = Harness(home: const SizedBox());
    await tester.pumpWidget(h.build());
    h.router.push(AppRouter.routeSelection,
        extra: TransitionPayload(
            destinationName: _dest.title, heroTag: 'tag', originName: 'Almeria'));
    await _pumpFor(tester, const Duration(milliseconds: 800));
    expect(h.routeRepo.fetchedOrigins, ['Almeria']);

    await tester.tap(find.text('Recommended'));
    await _pumpFor(tester, const Duration(milliseconds: 300));
    // The selected card opens its steps, so the button is further down.
    await tester.scrollUntilVisible(find.textContaining('Confirm Route'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.textContaining('Confirm Route'));
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(h.router.state.uri.path, AppRouter.generating);

    // Recommendation request is issued during the route-generation phase.
    await _pumpFor(tester, const Duration(seconds: 4));
    expect(h.recRepo.origins, ['Almeria']);

    // Result screen receives the same payload (origin preserved).
    await _pumpFor(tester, const Duration(seconds: 6));
    expect(h.router.state.uri.path, AppRouter.itineraryResult);
    expect(h.resultPayload?.originName, 'Almeria');
  });

  testWidgets('Back from generating returns to RouteSelection with origin still selected',
      (tester) async {
    _bigScreen(tester);
    final h = Harness(home: const SizedBox());
    await tester.pumpWidget(h.build());
    h.router.push(AppRouter.routeSelection,
        extra: TransitionPayload(
            destinationName: _dest.title, heroTag: 'tag', originName: 'Almeria'));
    await _pumpFor(tester, const Duration(milliseconds: 800));
    await tester.tap(find.text('Recommended'));
    await _pumpFor(tester, const Duration(milliseconds: 300));
    // The selected card opens its steps, so the button is further down.
    await tester.scrollUntilVisible(find.textContaining('Confirm Route'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.textContaining('Confirm Route'));
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(h.router.state.uri.path, AppRouter.generating);

    h.router.pop();
    await _pumpFor(tester, const Duration(seconds: 1));
    expect(h.router.state.uri.path, AppRouter.routeSelection);
    final chip = tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Almeria'));
    expect(chip.selected, isTrue);
    await _pumpFor(tester, const Duration(seconds: 8)); // drain generating timers
  });

  testWidgets('Missing origin: RouteSelection shows picker, no fetch, no Naval default',
      (tester) async {
    _bigScreen(tester);
    final h = Harness(home: const SizedBox());
    await tester.pumpWidget(h.build());
    h.router.push(AppRouter.routeSelection,
        extra: TransitionPayload(destinationName: _dest.title, heroTag: 'tag'));
    await _pumpFor(tester, const Duration(milliseconds: 800));

    expect(h.routeRepo.fetchedOrigins, isEmpty);
    expect(find.text('Select a Route to Continue'), findsOneWidget);
    expect(find.text('Recommended'), findsNothing); // no route list without an origin
    final naval = tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Naval'));
    expect(naval.selected, isFalse);

    // Choosing an origin in the picker fetches routes for exactly that origin.
    await tester.tap(find.widgetWithText(ChoiceChip, 'Almeria'));
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(h.routeRepo.fetchedOrigins, ['Almeria']);
  });

  testWidgets('Missing origin: Generating shows a message, makes no request, can go back',
      (tester) async {
    _bigScreen(tester);
    final h = Harness(home: const SizedBox());
    await tester.pumpWidget(h.build());
    h.router.push(AppRouter.generating,
        extra: TransitionPayload(destinationName: _dest.title, heroTag: 'tag'));
    await _pumpFor(tester, const Duration(seconds: 6));

    expect(h.recRepo.origins, isEmpty);
    expect(h.router.state.uri.path, AppRouter.generating); // did not advance to result
    expect(find.text('Go back'), findsOneWidget);

    await tester.tap(find.text('Go back'));
    await _pumpFor(tester, const Duration(milliseconds: 500));
    expect(h.router.state.uri.path, '/');
  });

  testWidgets('Retry after an API failure re-requests routes for the same origin',
      (tester) async {
    _bigScreen(tester);
    final h = Harness(home: const SizedBox());
    h.routeRepo.failing = true;
    await tester.pumpWidget(h.build());
    h.router.push(AppRouter.routeSelection,
        extra: TransitionPayload(
            destinationName: _dest.title, heroTag: 'tag', originName: 'Almeria'));
    await _pumpFor(tester, const Duration(milliseconds: 800));
    expect(h.routeRepo.fetchedOrigins, ['Almeria']);

    await tester.tap(find.text('Retry'));
    await _pumpFor(tester, const Duration(milliseconds: 300));
    expect(h.routeRepo.fetchedOrigins, ['Almeria', 'Almeria']);
  });
}
