// End-to-end checks of the routes the Map draws, on a real phone against the running API.
// Run with scripts/run_e2e.ps1 (flutter drive + test_driver/integration_test.dart, which saves the screenshots).
//
// Each case prints one result line the script turns into a table:
//   E2E|<case>|<mode>|<PASS|FAIL|OSRM|SKIP>|<detail>|<how the route was chosen>
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/network/api_config.dart';
import 'package:mobile_tourism_ai_app/core/preferences/user_preferences_notifier.dart';
import 'package:mobile_tourism_ai_app/core/recent_searches/recent_search_store.dart';
import 'package:mobile_tourism_ai_app/core/saved/saved_destinations_notifier.dart';
import 'package:mobile_tourism_ai_app/core/services/location_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/voice_search_service.dart';
import 'package:mobile_tourism_ai_app/core/theme/app_theme.dart';
import 'package:mobile_tourism_ai_app/core/theme/theme_notifier.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transport_mode.dart';
import 'package:mobile_tourism_ai_app/features/advisories/repositories/advisory_repository.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/map/map_preview_screen.dart';
import 'package:mobile_tourism_ai_app/features/notifications/repositories/notification_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/routes/repositories/route_repository.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import 'support/fake_location.dart';
import 'support/islands.dart';

/// A land stretch drawn as one straight line longer than this is "straight where a road path exists".
const straightLimitM = 300.0;
/// Traced lane points must appear in the drawn sea line within this distance.
const laneToleranceM = 5.0;
/// The ends of the drawn sea line may be snapped to the port pins (lane ends are up to ~300 m off, B-34).
const portEndToleranceM = 350.0;
const routeTimeout = Duration(seconds: 90);

class _Place {
  const _Place(this.id, this.name, this.position);
  final String id;
  final String name;
  final LatLng position;
}

class _Lane {
  const _Lane(this.from, this.to, this.points);
  final String from;
  final String to;
  final List<LatLng> points;
}

/// What one case expects of the drawn route.
class _Expect {
  const _Expect.land() : lanes = const [], departurePort = null;
  const _Expect.sea({required this.lanes, required this.departurePort});
  final List<_Lane> lanes; // any one of these must be followed
  final LatLng? departurePort;
  bool get sea => lanes.isNotEmpty;
}

class _Case {
  _Case(this.name, this.origin, this.destination, this.expect, {this.locationOff = false});
  final String name;
  final _Place? origin; // null = location off
  final _Place destination;
  final _Expect expect;
  final bool locationOff;
}

class _Outcome {
  _Outcome(this.status, this.detail);
  final String status; // PASS, FAIL, OSRM
  final String detail;
}

Future<Map<String, dynamic>> _data(Dio dio, String path) async {
  final r = await dio.get<dynamic>(path);
  return r.data as Map<String, dynamic>;
}

LatLng _lngLat(List<dynamic> c) => LatLng((c[1] as num).toDouble(), (c[0] as num).toDouble());

Future<bool> _osrmReachable(Dio dio) async {
  try {
    final r = await dio.get<dynamic>(
      'https://router.project-osrm.org/route/v1/driving/124.39148,11.560735;124.3615,11.6389?overview=false',
      options: Options(receiveTimeout: const Duration(seconds: 8), sendTimeout: const Duration(seconds: 8)),
    );
    return (r.data as Map)['code'] == 'Ok';
  } catch (_) {
    return false;
  }
}

/// True when [lane]'s interior points appear, in order, in [sea] (each within [laneToleranceM]).
bool _followsLane(List<LatLng> sea, List<LatLng> lane) {
  if (lane.length < 3) return false;
  var i = 0;
  for (final p in lane.sublist(1, lane.length - 1)) {
    while (i < sea.length && haversineM(sea[i], p) > laneToleranceM) {
      i++;
    }
    if (i == sea.length) return false;
    i++;
  }
  return true;
}

String _segSummary(List<DrawnRouteSegment> segs) =>
    segs.map((s) => '${s.type}${s.approximate ? '~' : ''}(${s.points.length})').join(' > ');

/// Checks a drawn route against [c]. Returns null when it passes, else the reason. [straight] is set when the only
/// problem is a straight line where a road or lane path exists (OSRM may be the cause).
({String? problem, bool straight}) _check(_Case c, List<DrawnRouteSegment>? segs) {
  if (c.locationOff) {
    final sea = segs?.where((s) => s.type == 'sea').length ?? 0;
    return (problem: sea > 0 ? 'a sea segment was drawn with location off' : null, straight: false);
  }
  if (segs == null || segs.isEmpty) return (problem: 'no route drawn', straight: false);

  final all = [for (final s in segs) ...s.points];
  final seaSegs = segs.where((s) => s.type == 'sea').toList();

  final approximate = segs.where((s) => s.approximate).toList();
  if (approximate.isNotEmpty) {
    return (problem: 'approximate (unverified) segment: ${_segSummary(approximate)}', straight: false);
  }
  for (final s in segs.where((s) => s.type != 'sea')) {
    if (s.points.length == 2 && haversineM(s.points.first, s.points.last) > straightLimitM) {
      return (
        problem: 'straight ${s.type} line of ${haversineM(s.points.first, s.points.last).round()} m where a road path exists',
        straight: true,
      );
    }
  }

  if (!c.expect.sea) {
    if (seaSegs.isNotEmpty) return (problem: 'sea segment drawn for a mainland trip', straight: false);
    final onMaripipi = all.where((p) => insideZone(p, maripipiZone)).length;
    if (onMaripipi > 0) return (problem: '$onMaripipi point(s) inside the Maripipi circle', straight: false);
    return (problem: null, straight: false);
  }

  if (segs.first.type == 'sea') return (problem: 'route starts on the water (no road to the port)', straight: false);
  if (seaSegs.isEmpty) return (problem: 'no sea segment', straight: false);
  final seaPoints = [for (final s in seaSegs) ...s.points];
  if (seaSegs.any((s) => s.points.length == 2)) {
    return (problem: 'straight sea line where a traced lane exists', straight: false);
  }
  final lane = c.expect.lanes.where((l) => _followsLane(seaPoints, l.points)).firstOrNull;
  if (lane == null) {
    return (problem: 'sea segment does not follow the traced lane(s) ${c.expect.lanes.map((l) => '${l.from} > ${l.to}').join(' / ')}', straight: false);
  }
  final startGap = haversineM(seaPoints.first, c.expect.departurePort!);
  if (startGap > portEndToleranceM) {
    return (problem: 'sea line starts ${startGap.round()} m from ${lane.from} (> $portEndToleranceM m)', straight: false);
  }
  // The arrival ports on Higatangan are inactive starting points (not public), so the arrival end is measured
  // against the traced lane's own end point.
  final endGap = haversineM(seaPoints.last, lane.points.last);
  if (endGap > portEndToleranceM) {
    return (problem: 'sea line ends ${endGap.round()} m from ${lane.to} (> $portEndToleranceM m)', straight: false);
  }
  if (haversineM(all.last, c.destination.position) > 50) {
    return (problem: 'route does not end at ${c.destination.name}', straight: false);
  }
  return (problem: null, straight: false);
}

Widget _appWith(Widget screen, Map<String, Object> notifiers) => MultiProvider(
      providers: [
        ChangeNotifierProvider<ThemeNotifier>.value(value: notifiers['theme']! as ThemeNotifier),
        ChangeNotifierProvider<UserPreferencesNotifier>.value(value: notifiers['prefs']! as UserPreferencesNotifier),
        ChangeNotifierProvider<VoiceSearchService>(create: (_) => VoiceSearchService()),
        ChangeNotifierProvider<SavedDestinationsNotifier>.value(value: notifiers['saved']! as SavedDestinationsNotifier),
        ChangeNotifierProvider<RecentSearchesStore>.value(value: notifiers['recent']! as RecentSearchesStore),
        ChangeNotifierProvider(create: (_) => TouristNotificationRepository()),
        ChangeNotifierProvider(create: (_) => TouristDestinationRepository()),
        ChangeNotifierProvider(create: (_) => TouristRouteRepository()),
        ChangeNotifierProvider(create: (_) => TouristAdvisoryRepository()),
        ChangeNotifierProvider(create: (_) => TouristRecommendationRepository()),
        ChangeNotifierProvider<AuthRepository>.value(value: AuthRepository.instance),
      ],
      child: ScreenUtilInit(
        designSize: const Size(390, 844),
        minTextAdapt: true,
        splitScreenMode: true,
        // The map uses GoRouter (context.canPop), so it is hosted in a one-route router like the real app's.
        builder: (context, _) => MaterialApp.router(
          debugShowCheckedModeBanner: false,
          theme: AppTheme.lightTheme,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          supportedLocales: UserPreferencesNotifier.supportedLocales,
          routerConfig: GoRouter(routes: [GoRoute(path: '/', builder: (_, _) => screen)]),
        ),
      ),
    );

/// Pumps frames until [done] or [timeout]; returns whether [done] became true.
Future<bool> _pumpUntil(WidgetTester tester, bool Function() done, Duration timeout) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await tester.pump(const Duration(milliseconds: 250));
    if (done()) return true;
  }
  return false;
}

/// Mostly-black pixels in the middle of the screenshot = the map surface was not captured.
Future<bool> _mapLooksBlack(List<int> png) async {
  try {
    final codec = await ui.instantiateImageCodec(Uint8List.fromList(png));
    final image = (await codec.getNextFrame()).image;
    final bytes = (await image.toByteData(format: ui.ImageByteFormat.rawRgba))!;
    final w = image.width, h = image.height;
    var dark = 0, total = 0;
    for (var y = h ~/ 3; y < h * 2 ~/ 3; y += 12) {
      for (var x = w ~/ 4; x < w * 3 ~/ 4; x += 12) {
        final o = (y * w + x) * 4;
        final lum = (bytes.getUint8(o) + bytes.getUint8(o + 1) + bytes.getUint8(o + 2)) / 3;
        if (lum < 12) dark++;
        total++;
      }
    }
    return total > 0 && dark / total > 0.8;
  } catch (_) {
    return true;
  }
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('map routes on device', (tester) async {
    final dio = Dio(BaseOptions(baseUrl: ApiConfig.baseUrl, connectTimeout: const Duration(seconds: 10)));

    // ── Real data from the running API ────────────────────────────────────
    Future<List<Map<String, dynamic>>> listOf(String path) async =>
        ((await _data(dio, path))['data'] as List).cast<Map<String, dynamic>>();
    _Place place(Map<String, dynamic> d) =>
        _Place(d['slug'] as String, d['name'] as String, _lngLat((d['geoJson'] as Map)['coordinates'] as List));

    final go = await listOf('/destinations?listingType=Go&limit=1000');
    final eat = await listOf('/destinations?listingType=Eat&limit=1000');
    final stay = await listOf('/destinations?listingType=Stay&limit=1000');
    final points = await listOf('/starting-points?limit=1000');
    final seaLegs = await listOf('/routes/sea-legs');

    _Place dest(List<Map<String, dynamic>> list, String name) => place(list.firstWhere((d) => d['name'] == name));
    LatLng pin(String name) => _lngLat((points.firstWhere((p) => p['name'] == name)['geoJson'] as Map)['coordinates'] as List);
    _Place mainlandListing(List<Map<String, dynamic>> list) => place(list.firstWhere((d) {
          final g = d['geoJson'] as Map?;
          return g != null && islandAt(_lngLat(g['coordinates'] as List)) == mainland;
        }));
    _Lane lane(String from, String to) {
      final l = seaLegs.firstWhere((l) => l['fromName'] == from && l['toName'] == to);
      return _Lane(from, to, [for (final c in (l['polyline'] as List)) _lngLat(c as List)]);
    }

    final naval = _Place('bus-van-terminal', 'Bus/Van Terminal', pin('Bus/Van Terminal'));
    final kawayan = _Place('kawayan-terminal', 'Kawayan Terminal', pin('Kawayan Terminal'));
    final agta = dest(go, 'Agta Beach Resort');
    final higatangan = dest(go, 'Higatangan Island');
    final sambawan = dest(go, 'Sambawan Island');
    final eatListing = mainlandListing(eat);
    final stayListing = mainlandListing(stay);

    final cases = [
      _Case('agta', naval, agta, const _Expect.land()),
      _Case('eat-${eatListing.id}', naval, eatListing, const _Expect.land()),
      _Case('stay-${stayListing.id}', naval, stayListing, const _Expect.land()),
      _Case('higatangan', naval, higatangan, _Expect.sea(
        lanes: [lane('Naval Port', 'Higatangan Port (Mabini)'), lane('Naval Port', 'Higatangan Port (Libertad)')],
        departurePort: pin('Naval Port'),
      )),
      _Case('sambawan', kawayan, sambawan, _Expect.sea(
        lanes: [lane('Kawayan Port', 'Sambawan Island')],
        departurePort: pin('Kawayan Port'),
      )),
      _Case('location-off-agta', null, agta, const _Expect.land(), locationOff: true),
    ];

    // ── App state, as main.dart builds it ─────────────────────────────────
    OfflineNetwork.preload();
    final notifiers = <String, Object>{
      'theme': ThemeNotifier()..loadSavedTheme(),
      'prefs': UserPreferencesNotifier()..load(),
      'saved': SavedDestinationsNotifier()..loadSaved(),
      'recent': RecentSearchesStore()..load(),
    };
    if (defaultTargetPlatform == TargetPlatform.android) await binding.convertFlutterSurfaceToImage();

    final results = <String>[];

    // The map is opened once for every case with a position, and the fake GPS moves between cases (like a tourist on
    // the move). Rebuilding the map per case is not possible: closing it crashes (MapLibre controller disposed twice,
    // then the pulse animation keeps running — see the report). Location off needs its own map, so it runs last.
    final gps = FakeLocationSource(naval.position.latitude, naval.position.longitude);
    Future<bool> openMap(LocationSource source, _Case first) async {
      LocationService.testSource = source;
      await tester.pumpWidget(_appWith(MapPreviewScreen(key: UniqueKey()), notifiers));
      return _pumpUntil(
        tester,
        () {
          final h = MapPreviewScreen.debugHook;
          // Waits for every pin icon too: selecting while pins are still loading crashes the screen (see the report).
          return h != null && h.mapReady && h.markersReady && h.selectableIds.contains(first.destination.id) &&
              (first.locationOff || h.hasPosition);
        },
        const Duration(seconds: 90),
      );
    }

    Future<void> runCase(_Case c, TransportMode mode, bool mapReady) async {
      final label = '${c.name}-${mode.name}';
      _Outcome? outcome;
      String source = '-';
      for (var attempt = 1; attempt <= 2 && (outcome == null || outcome.status != 'PASS'); attempt++) {
        final hook = MapPreviewScreen.debugHook;
        if (!mapReady || hook == null) {
          outcome = _Outcome('FAIL', 'map not ready (pins or position never loaded)');
          break;
        }
        if (!c.locationOff) {
          gps.moveTo(c.origin!.position.latitude, c.origin!.position.longitude);
          await _pumpUntil(tester, () => hook.hasPosition, const Duration(seconds: 10));
          await tester.pump(const Duration(seconds: 1));
        }
        bool found;
        try {
          // Bring the pin on screen first, as a tourist pans before tapping: selecting an off-screen pin closes the
          // selection before any route is drawn (see the report).
          hook.clear();
          await tester.pump(const Duration(milliseconds: 500));
          await hook.showOnScreen(c.destination.id).timeout(const Duration(seconds: 15));
          await tester.pump(const Duration(seconds: 2));
          final selected = hook.select(c.destination.id, mode);
          await _pumpUntil(tester, () => hook.routeDrawn && !hook.drawing, routeTimeout);
          found = await selected.timeout(const Duration(seconds: 20));
        } catch (e) {
          outcome = _Outcome('FAIL', 'selecting or drawing did not finish within ${routeTimeout.inSeconds + 20} s ($e)');
          if (attempt == 1) debugPrint('E2E-RETRY|$label|${outcome.detail}');
          continue;
        }
        if (!found) {
          outcome = _Outcome('FAIL', '${c.destination.name} is not selectable on the map');
          break;
        }
        await tester.pump(const Duration(seconds: 2));
        final segs = hook.route;
        source = hook.routeSource ?? '-';
        final check = _check(c, segs);
        final drawn = segs == null ? 'none' : _segSummary(segs);
        if (check.problem == null) {
          outcome = _Outcome('PASS', drawn);
        } else if (check.straight && !await _osrmReachable(dio)) {
          outcome = _Outcome('OSRM', '${check.problem} (OSRM unreachable) · $drawn');
        } else {
          outcome = _Outcome('FAIL', '${check.problem} · $drawn');
        }
        if (outcome.status != 'PASS' && attempt == 1) debugPrint('E2E-RETRY|$label|${outcome.detail}');
      }

      // Screenshot: from the Flutter surface; when the map comes out black, the run script takes a real one.
      try {
        final png = await binding.takeScreenshot(label).timeout(const Duration(seconds: 20));
        if (await _mapLooksBlack(png)) {
          debugPrint('SHOT:$label');
          await tester.pump(const Duration(seconds: 3));
        }
      } catch (e) {
        debugPrint('SHOT:$label');
        await tester.pump(const Duration(seconds: 3));
      }

      final line = 'E2E|${c.name}|${mode.name}|${outcome!.status}|${outcome.detail}|$source';
      results.add(line);
      debugPrint(line);
    }

    final withPosition = cases.where((c) => !c.locationOff).toList();
    final ready = await openMap(gps, withPosition.first);
    for (final mode in [TransportMode.personal, TransportMode.commute]) {
      for (final c in withPosition) {
        await runCase(c, mode, ready);
      }
    }
    for (final c in cases.where((c) => c.locationOff)) {
      final offReady = await openMap(FakeLocationSource.off(), c);
      for (final mode in [TransportMode.personal, TransportMode.commute]) {
        await runCase(c, mode, offReady);
      }
    }
    LocationService.testSource = null;

    final failed = results.where((r) => !r.contains('|PASS|')).toList();
    expect(failed, isEmpty, reason: failed.join('\n'));
  }, timeout: const Timeout(Duration(minutes: 45)));
}
