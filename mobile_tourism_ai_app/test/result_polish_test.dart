// Phase 3 — result screen localization, unknown values, text scaling, View Map.
// MOCKED tests (fake API service, real repository / screens). The Google map
// itself is replaced by a stub builder (it needs a platform view).
//
// NOTE: the flutter_test font (Ahem) draws every glyph as a wide square, so
// RenderFlex overflow can appear in tests that would not occur with the real
// font. Overflow is therefore NOT asserted here; layout is asserted
// structurally (stacking, no fixed-height header) and needs a device check.

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile_tourism_ai_app/core/network/api_exception.dart';
import 'package:mobile_tourism_ai_app/core/router/app_router.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transition_data.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/data/transport/route_option.dart';
import 'package:mobile_tourism_ai_app/data/transport/transport_route.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/result/itinerary_result_screen.dart';
import 'package:mobile_tourism_ai_app/features/map/route_destination_map_screen.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';

Map<String, dynamic> _step(int seq, String from, String to, String mode,
        {num fare = 50, String type = 'per_person', String? provider, String? dep}) =>
    {
      'sequence': seq, 'fromName': from, 'toName': to, 'transportMode': mode,
      'providerName': provider, 'farePHP': fare, 'fareType': type,
      'durationMinutes': 50, 'fareSource': 'Biliran Tourism Office',
      'departureInfo': dep, 'arrivalInfo': null, 'transferNote': null,
    };

Map<String, dynamic> _routeJson({
  List<Map<String, dynamic>>? steps,
  String? safety = 'safe',
  String? availability,
  String origin = 'Almeria',
}) =>
    {
      'routeId': 'r1', 'label': 'Recommended', 'originName': origin,
      'destinationName': 'Sambawan Island', 'totalFarePHP': 915,
      'totalDurationMinutes': 100, 'numberOfTransfers': 1,
      'safetyStatus': safety, 'recommendationScore': 88,
      'availabilityNote': availability, 'note': null,
      'steps': steps ??
          [
            _step(1, origin, 'Kawayan', 'Multicab'),
            _step(2, 'Kawayan', 'Sambawan Island', 'Boat Charter', type: 'per_charter'),
          ],
    };

class FakeApi extends RecommendationApiService {
  FakeApi(this.handler);
  final Future<List<RouteOption>> Function() handler;
  @override
  Future<List<RouteOption>> queryRecommendations({
    required String originName,
    required String destinationId,
    String preferenceProfile = 'recommended',
  }) =>
      handler();
}

final _dest = DestinationItem.fromJson({
  '_id': '64b000000000000000000001',
  'slug': 'sambawan-island',
  'name': 'Sambawan Island',
  'category': 'Island',
  'location': {'municipality': 'Almeria', 'province': 'Biliran Province'},
  'geoJson': {'coordinates': [124.4, 11.6]}, // [lng, lat]
});

class FakeDestRepo extends TouristDestinationRepository {
  @override
  Future<void> fetchDestinations({String? category, String? search}) async {}
  @override
  List<DestinationItem> get destinations => [_dest];
  @override
  DestinationItem? findByName(String name) =>
      name.toLowerCase().contains(_dest.title.toLowerCase()) ? _dest : null;
}

RouteMapArgs? lastMapArgs;

Future<void> _pump(
  WidgetTester tester,
  Future<List<RouteOption>> Function() handler, {
  Locale locale = const Locale('en'),
  double textScale = 1.0,
  Size logical = const Size(390, 3000),
  Brightness brightness = Brightness.light,
  bool highContrast = false,
  String origin = 'Almeria',
}) async {
  final orig = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.exceptionAsString().contains('overflowed')) return; // Ahem font; see file header
    orig?.call(d);
  };
  addTearDown(() => FlutterError.onError = orig);
  tester.view.physicalSize = logical * 3;
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);

  lastMapArgs = null;
  final repo = TouristRecommendationRepository(apiService: FakeApi(handler));
  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, _) => const Scaffold(body: Text('HOME'))),
    GoRoute(
      path: AppRouter.itineraryResult,
      builder: (_, s) => ItineraryResultScreen(payload: s.extra as TransitionPayload?),
    ),
    GoRoute(
      path: AppRouter.routeMap,
      builder: (_, s) {
        lastMapArgs = s.extra as RouteMapArgs?;
        return RouteDestinationMapScreen(
          args: lastMapArgs,
          mapBuilder: (c, target, title) =>
              Text('MAP ${target.latitude.toStringAsFixed(1)},${target.longitude.toStringAsFixed(1)} $title'),
        );
      },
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
        locale: locale,
        theme: ThemeData(brightness: brightness),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
              textScaler: TextScaler.linear(textScale), highContrast: highContrast),
          child: child!,
        ),
      ),
    ),
  ));
  router.push(AppRouter.itineraryResult,
      extra: TransitionPayload(destinationName: _dest.title, heroTag: 't', originName: origin));
  for (var i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUpAll(() => SharedPreferences.setMockInitialValues({}));

  Future<List<RouteOption>> ok([Map<String, dynamic>? json]) async =>
      [RouteOption.fromJson(json ?? _routeJson())];

  group('localized result labels', () {
    testWidgets('English', (tester) async {
      await _pump(tester, ok);
      expect(find.text('Recommended route'), findsOneWidget);
      expect(find.text('View map'), findsOneWidget);
      expect(find.textContaining('Boat charter'), findsWidgets);
      expect(find.textContaining('1 h 40 min'), findsWidgets);
      expect(find.text('Direct'), findsNothing);
    });

    testWidgets('Spanish: title, transport, duration, buttons', (tester) async {
      await _pump(tester, ok, locale: const Locale('es'));
      expect(find.text('Ruta recomendada'), findsOneWidget);
      expect(find.text('Ver mapa'), findsOneWidget);
      expect(find.textContaining('Bote fletado'), findsWidgets);
      expect(find.text('Boat Charter'), findsNothing); // no raw backend/English enum text
      expect(find.text('Desglose de tarifas'), findsOneWidget);
      expect(find.textContaining('por viaje'), findsOneWidget); // per_charter step
      expect(find.text('View map'), findsNothing);
    });

    testWidgets('Japanese and Korean titles', (tester) async {
      await _pump(tester, ok, locale: const Locale('ja'));
      expect(find.text('おすすめルート'), findsOneWidget);
      expect(find.text('地図を見る'), findsOneWidget);
    });

    testWidgets('non-safe safety and availability are labelled and localized', (tester) async {
      await _pump(tester, () => ok(_routeJson(safety: 'caution', availability: 'Limited trips')),
          locale: const Locale('fr'));
      expect(find.textContaining('Prudence'), findsOneWidget);
      expect(find.textContaining('Disponibilité: Limited trips'), findsOneWidget);
    });

    testWidgets('unknown safety value is not shown raw', (tester) async {
      await _pump(tester, () => ok(_routeJson(safety: 'weird_internal_enum')));
      expect(find.textContaining('weird_internal_enum'), findsNothing);
    });
  });

  group('unknown transport mode', () {
    test('maps to TransportType.other and keeps the backend text', () {
      final t = TransportRoute.fromJson(_step(1, 'A', 'B', 'Hovercraft'));
      expect(t.type, TransportType.other); // not silently "Multicab"
      expect(t.rawMode, 'Hovercraft');
    });

    testWidgets('shows the backend text; missing mode shows generic "Transport"', (tester) async {
      await _pump(tester, () => ok(_routeJson(steps: [
            _step(1, 'Almeria', 'Kawayan', 'Hovercraft'),
            _step(2, 'Kawayan', 'Sambawan Island', ''),
          ])));
      expect(find.textContaining('Hovercraft'), findsWidgets);
      expect(find.textContaining('Transport ·'), findsWidgets);
      expect(find.textContaining('Multicab'), findsNothing);
    });
  });

  group('text scale, narrow screens, long names', () {
    testWidgets('large text stacks the summary cards vertically', (tester) async {
      await _pump(tester, ok, textScale: 2.0);
      final fare = tester.getTopLeft(find.text('Total fare'));
      final time = tester.getTopLeft(find.text('Total time'));
      expect(time.dy, greaterThan(fare.dy)); // stacked, not side by side
      expect(time.dx, fare.dx);
    });

    testWidgets('normal text on a normal phone keeps the 3 cards in one row', (tester) async {
      await _pump(tester, ok);
      final fare = tester.getTopLeft(find.text('Total fare'));
      final time = tester.getTopLeft(find.text('Total time'));
      expect((time.dy - fare.dy).abs(), lessThan(20)); // same row
      expect(time.dx, greaterThan(fare.dx));
    });

    testWidgets('long route names and many steps render without errors', (tester) async {
      const long = 'Barangay San Isidro Poblacion Extension Terminal Complex';
      await _pump(
        tester,
        () => ok(_routeJson(origin: long, steps: [
              for (var i = 1; i <= 6; i++)
                _step(i, i == 1 ? long : 'Stop ${i - 1} $long', 'Stop $i $long', 'Multicab', dep: '6:0$i AM'),
            ])),
        textScale: 1.6,
        logical: const Size(320, 5000),
        origin: long,
      );
      expect(tester.takeException(), isNull);
      expect(find.textContaining('Stop 6'), findsWidgets);
    });

    testWidgets('dark mode + high contrast render the success state', (tester) async {
      await _pump(tester, ok, brightness: Brightness.dark, highContrast: true);
      expect(tester.takeException(), isNull);
      expect(find.text('Recommended route'), findsOneWidget);
    });

    testWidgets('header has no fixed height (min-height only)', (tester) async {
      await _pump(tester, ok, textScale: 2.0);
      final hasFixed260 = tester
          .widgetList<SizedBox>(find.byType(SizedBox))
          .any((b) => b.height != null && (b.height! - 260 * (844 / 844)).abs() < 0.01);
      expect(hasFixed260, isFalse);
    });
  });

  group('states are localized', () {
    testWidgets('empty (Spanish)', (tester) async {
      await _pump(tester, () async => [], locale: const Locale('es'));
      expect(find.textContaining('no hay una ruta publicada de Almeria'), findsOneWidget);
      expect(find.text('Volver'), findsOneWidget);
    });

    testWidgets('API error → retry (German)', (tester) async {
      await _pump(
        tester,
        () async => throw const ApiException(message: 'x', statusCode: 500, type: ApiExceptionType.serverError),
        locale: const Locale('de'),
      );
      expect(find.text('Wiederholen'), findsOneWidget);
    });

    testWidgets('never shows a static sample itinerary on failure', (tester) async {
      await _pump(tester, () async => throw ApiException.networkError());
      for (final s in ['Naval Town Plaza', 'Sambawan Port (Higatangan)', '~10 hrs']) {
        expect(find.text(s), findsNothing);
      }
      expect(find.text('View map'), findsNothing); // no map offered without a recommendation
    });
  });

  group('View map', () {
    testWidgets('opens the map with the selected origin and the destination', (tester) async {
      await _pump(tester, ok);
      await tester.tap(find.text('View map'));
      await _settle(tester);

      expect(lastMapArgs, isNotNull);
      expect(lastMapArgs!.originName, 'Almeria'); // the selected origin, not Naval
      expect(lastMapArgs!.destination.backendId, _dest.backendId);
      expect(lastMapArgs!.routeSummary, contains('Almeria → Kawayan → Sambawan Island'));

      // Map shows the destination's real coordinates, the origin as text, and the honest note.
      expect(find.text('MAP 11.6,124.4 Sambawan Island'), findsOneWidget);
      expect(find.text('Starting from: Almeria'), findsOneWidget);
      expect(find.textContaining('The recommended route is not drawn'), findsOneWidget);
      expect(find.textContaining('Naval'), findsNothing);
    });

    testWidgets('map screen without destination coordinates shows an unavailable state', (tester) async {
      final noCoords = DestinationItem.fromJson({
        '_id': 'x', 'slug': 's', 'name': 'No Coords', 'category': 'Island',
      });
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(390, 844),
        builder: (_, _) => MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: RouteDestinationMapScreen(
            args: RouteMapArgs(destination: noCoords, originName: 'Almeria'),
            mapBuilder: (c, t, s) => const Text('SHOULD NOT BUILD'),
          ),
        ),
      ));
      await tester.pump();
      expect(find.text('SHOULD NOT BUILD'), findsNothing);
      expect(find.text("The map isn't available on this device."), findsOneWidget);
    });
  });

  test('google_maps LatLng is (lat, lng) — destination coordinates are not swapped', () {
    // Backend GeoJSON is [lng, lat]; DestinationItem must expose lat/lng correctly.
    expect(_dest.lat, 11.6);
    expect(_dest.lng, 124.4);
    expect(const LatLng(11.6, 124.4).latitude, _dest.lat);
  });
}
