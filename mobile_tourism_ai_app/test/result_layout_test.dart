// Phase 3 — REAL-FONT layout checks for the result screen (mocked API).
// Loads Roboto from the Flutter SDK so text metrics are realistic (the default
// test font, Ahem, is far wider), then asserts that NOTHING overflows — overflow
// errors are NOT suppressed here. Latin scripts only (ja/ko need CJK fonts).
// This is still not a device test: real phones' fonts, DPI and OS font-scale
// behaviour are unverified.

import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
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
              Text('MAP ${target.latitude},${target.longitude} $title'),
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


Future<void> _loadRoboto() async {
  final root = Platform.environment['FLUTTER_ROOT'] ?? '/c/flutter/flutter';
  final dir = '$root/bin/cache/artifacts/material_fonts';
  final loader = FontLoader('Roboto');
  for (final f in ['roboto-regular.ttf', 'roboto-medium.ttf', 'roboto-bold.ttf', 'roboto-black.ttf']) {
    final file = File('$dir/$f');
    if (file.existsSync()) loader.addFont(Future.value(ByteData.sublistView(file.readAsBytesSync())));
  }
  await loader.load();
}

const _longName = 'Barangay San Isidro Poblacion Extension Terminal Complex';

void main() {
  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await _loadRoboto();
  });

  test('control: Roboto is really loaded (Ahem would be 1em per glyph)', () {
    final tp = TextPainter(
      text: const TextSpan(text: 'Total fare', style: TextStyle(fontFamily: 'Roboto', fontSize: 20)),
      textDirection: TextDirection.ltr,
    )..layout();
    expect(tp.width, lessThan(10 * 20 * 0.8)); // Ahem would be exactly 200
  });

  testWidgets('control: an overflow IS detected by this harness', (tester) async {
    await tester.pumpWidget(const MaterialApp(
      home: Center(child: SizedBox(width: 50, child: Row(children: [SizedBox(width: 200, height: 10)]))),
    ));
    expect(tester.takeException(), isNotNull);
  });

  Future<List<RouteOption>> ok([Map<String, dynamic>? json]) async =>
      [RouteOption.fromJson(json ?? _routeJson())];

  Future<List<RouteOption>> many() => ok(_routeJson(origin: _longName, steps: [
        for (var i = 1; i <= 6; i++)
          _step(i, i == 1 ? _longName : 'Stop ${i - 1} $_longName', 'Stop $i $_longName', 'Multicab',
              dep: '6:0$i AM · long departure text'),
      ]));

  for (final width in [320.0, 360.0, 411.0]) {
    for (final scale in [1.0, 1.3, 2.0]) {
      for (final loc in ['en', 'es', 'fr', 'de']) {
        testWidgets('success: width $width, text x$scale, $loc', (tester) async {
          await _pump(tester, ok,
              locale: Locale(loc), textScale: scale, logical: Size(width, 6000));
          expect(tester.takeException(), isNull);
        });
      }
    }
  }

  for (final scale in [1.0, 2.0]) {
    testWidgets('long names + 6 steps, width 320, text x$scale', (tester) async {
      await _pump(tester, many, textScale: scale, logical: const Size(320, 9000), origin: _longName);
      expect(tester.takeException(), isNull);
    });

    testWidgets('dark + high contrast, width 320, text x$scale', (tester) async {
      await _pump(tester, ok,
          textScale: scale, logical: const Size(320, 6000),
          brightness: Brightness.dark, highContrast: true);
      expect(tester.takeException(), isNull);
    });

    testWidgets('empty / error states, width 320, text x$scale', (tester) async {
      await _pump(tester, () async => [], textScale: scale, logical: const Size(320, 3000), locale: const Locale('de'));
      expect(tester.takeException(), isNull);
      await _pump(tester, () async => throw ApiException.networkError(),
          textScale: scale, logical: const Size(320, 3000), locale: const Locale('fr'));
      expect(tester.takeException(), isNull);
    });
  }
}
