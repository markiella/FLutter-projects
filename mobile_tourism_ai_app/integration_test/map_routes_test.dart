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

    // Every Flutter error during a case is recorded and fails the case (the close/reopen case checks only this).
    final errors = <String>[];
    final originalOnError = FlutterError.onError;
    FlutterError.onError = (details) {
      errors.add(details.exceptionAsString().split('\n').first);
      originalOnError?.call(details);
    };

    /// Opens a fresh map at [source]'s position (a new map for every case, as a tourist opening the Map screen).
    Future<MapRoutesTestHook?> openMap(LocationSource source, {String? waitFor, bool needsPosition = true, String? startNavigationTo}) async {
      LocationService.testSource = source;
      await tester.pumpWidget(_appWith(MapPreviewScreen(key: UniqueKey(), initialDestinationId: startNavigationTo), notifiers));
      final ok = await _pumpUntil(
        tester,
        () {
          final h = MapPreviewScreen.debugHook;
          return h != null && h.mapReady && (waitFor == null || h.selectableIds.contains(waitFor)) &&
              (!needsPosition || h.hasPosition);
        },
        const Duration(seconds: 90),
      );
      return ok ? MapPreviewScreen.debugHook : null;
    }

    Future<void> closeMap() async {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 3)); // anything still running after the map is gone shows up now
    }

    /// Selects [id] (the pin tap + "Show route") and waits for the route. [during] runs while it is still loading.
    Future<String?> selectAndWait(MapRoutesTestHook hook, String id, TransportMode mode, {Future<void> Function()? during}) async {
      try {
        final selected = hook.select(id, mode);
        if (during != null) {
          await tester.pump(const Duration(milliseconds: 300));
          await during();
        }
        await _pumpUntil(tester, () => hook.routeDrawn && !hook.drawing, routeTimeout);
        if (!await selected.timeout(const Duration(seconds: 20))) return '$id is not selectable on the map';
      } catch (e) {
        return 'selecting or drawing did not finish within ${routeTimeout.inSeconds + 20} s ($e)';
      }
      await tester.pump(const Duration(seconds: 2));
      return null;
    }

    /// Runs [body] up to twice (OSRM can be slow), records the result line and a screenshot.
    Future<void> record(String name, TransportMode? mode, Future<({_Outcome outcome, String source})> Function() body) async {
      final label = mode == null ? name : '$name-${mode.name}';
      _Outcome? outcome;
      var source = '-';
      for (var attempt = 1; attempt <= 2 && (outcome == null || outcome.status != 'PASS'); attempt++) {
        errors.clear();
        final r = await body();
        outcome = r.outcome;
        source = r.source;
        if (errors.isNotEmpty) {
          outcome = _Outcome('FAIL', '${errors.length} Flutter error(s), first: ${errors.first} · ${outcome.detail}');
        }
        if (outcome.status != 'PASS' && attempt == 1) debugPrint('E2E-RETRY|$label|${outcome.detail}');
      }
      try {
        final png = await binding.takeScreenshot(label).timeout(const Duration(seconds: 20));
        if (await _mapLooksBlack(png)) {
          debugPrint('SHOT:$label');
          await tester.pump(const Duration(seconds: 3));
        }
      } catch (_) {
        debugPrint('SHOT:$label');
        await tester.pump(const Duration(seconds: 3));
      }
      final line = 'E2E|$name|${mode?.name ?? '-'}|${outcome!.status}|${outcome.detail}|$source';
      results.add(line);
      debugPrint(line);
    }

    /// Checks the drawn route against [c]; OSRM-only failures are reported separately.
    Future<({_Outcome outcome, String source})> judge(_Case c, MapRoutesTestHook hook, {String? problem}) async {
      final source = hook.routeSource ?? '-';
      if (problem != null) return (outcome: _Outcome('FAIL', problem), source: source);
      final segs = hook.route;
      final check = _check(c, segs);
      final drawn = segs == null ? 'none' : _segSummary(segs);
      if (check.problem == null) return (outcome: _Outcome('PASS', drawn), source: source);
      if (check.straight && !await _osrmReachable(dio)) {
        return (outcome: _Outcome('OSRM', '${check.problem} (OSRM unreachable) · $drawn'), source: source);
      }
      return (outcome: _Outcome('FAIL', '${check.problem} · $drawn'), source: source);
    }

    LocationSource at(_Place p) => FakeLocationSource(p.position.latitude, p.position.longitude);
    final notReady = (outcome: _Outcome('FAIL', 'map not ready (destinations or position never loaded)'), source: '-');

    // ── 1. Every route case, on a fresh map, Personal then Commute ─────────────
    for (final mode in [TransportMode.personal, TransportMode.commute]) {
      for (final c in cases) {
        await record(c.name, mode, () async {
          final hook = await openMap(c.locationOff ? FakeLocationSource.off() : at(c.origin!),
              waitFor: c.destination.id, needsPosition: !c.locationOff);
          if (hook == null) return notReady;
          return judge(c, hook, problem: await selectAndWait(hook, c.destination.id, mode));
        });
      }
    }

    final higatanganCase = cases.firstWhere((c) => c.name == 'higatangan');
    final sambawanCase = cases.firstWhere((c) => c.name == 'sambawan');
    final agtaCase = cases.firstWhere((c) => c.name == 'agta');
    final stayCase = cases.firstWhere((c) => c.name.startsWith('stay-'));

    // ── 2. B-37: Higatangan right after another route's flythrough left the camera far away ─────────────
    for (final mode in [TransportMode.personal, TransportMode.commute]) {
      await record('after-flythrough-higatangan', mode, () async {
        final hook = await openMap(at(naval), waitFor: higatangan.id);
        if (hook == null) return notReady;
        final first = await selectAndWait(hook, stayCase.destination.id, mode);
        if (first != null) return (outcome: _Outcome('FAIL', 'first route (${stayCase.destination.name}): $first'), source: '-');
        return judge(higatanganCase, hook, problem: await selectAndWait(hook, higatangan.id, mode));
      });
    }

    // ── 3. B-37: pan the camera away while the route is still loading ─────────────
    for (final mode in [TransportMode.personal, TransportMode.commute]) {
      await record('pan-away-while-loading-agta', mode, () async {
        final hook = await openMap(at(naval), waitFor: agta.id);
        if (hook == null) return notReady;
        return judge(agtaCase, hook, problem: await selectAndWait(hook, agta.id, mode, during: hook.panAway));
      });
    }

    // ── 4. B-37: Start Navigation from Plan trip (Personal) to a destination outside the opening view ─────────────
    await record('start-navigation-sambawan', TransportMode.personal, () async {
      final hook = await openMap(at(kawayan), startNavigationTo: sambawan.id);
      if (hook == null) return notReady;
      final drawn = await _pumpUntil(tester, () => hook.routeDrawn && !hook.drawing && hook.route != null, routeTimeout);
      await tester.pump(const Duration(seconds: 3));
      if (!drawn) return judge(sambawanCase, hook, problem: 'Start Navigation drew no route');
      final judged = await judge(sambawanCase, hook);
      if (judged.outcome.status != 'PASS') return judged;
      if (!await hook.showsWholeRoute()) {
        return (outcome: _Outcome('FAIL', 'the camera does not show the whole route · ${judged.outcome.detail}'), source: judged.source);
      }
      if (!hook.cardVisible) {
        return (outcome: _Outcome('FAIL', 'route drawn but the card is not shown · ${judged.outcome.detail}'), source: judged.source);
      }
      return (outcome: _Outcome('PASS', 'camera fits the route, card shown · ${judged.outcome.detail}'), source: judged.source);
    });

    // ── 5. Back with a destination selected deselects it and removes the route (the map stays open) ─────────────
    await record('back-deselects', TransportMode.personal, () async {
      final hook = await openMap(at(naval), waitFor: agta.id);
      if (hook == null) return notReady;
      final problem = await selectAndWait(hook, agta.id, TransportMode.personal);
      if (problem != null) return (outcome: _Outcome('FAIL', problem), source: '-');
      await tester.binding.handlePopRoute();
      await tester.pump(const Duration(seconds: 1));
      if (MapPreviewScreen.debugHook == null) return (outcome: _Outcome('FAIL', 'back left the map instead of deselecting'), source: '-');
      if (hook.selectedId != null || hook.route != null) {
        return (outcome: _Outcome('FAIL', 'back did not deselect (selected: ${hook.selectedId})'), source: '-');
      }
      return (outcome: _Outcome('PASS', 'deselected, route removed, map still open'), source: '-');
    });

    // ── 6. Open the map, select, close it, reopen it: no errors (B-36) ─────────────
    await record('close-and-reopen', TransportMode.personal, () async {
      final hook = await openMap(at(naval), waitFor: agta.id);
      if (hook == null) return notReady;
      final problem = await selectAndWait(hook, agta.id, TransportMode.personal);
      if (problem != null) return (outcome: _Outcome('FAIL', problem), source: '-');
      await closeMap();
      final again = await openMap(at(naval), waitFor: agta.id);
      if (again == null) return (outcome: _Outcome('FAIL', 'the map did not open again'), source: '-');
      await tester.pump(const Duration(seconds: 3));
      return (outcome: _Outcome('PASS', 'closed and reopened'), source: '-');
    });

    await closeMap();
    LocationService.testSource = null;
    FlutterError.onError = originalOnError;

    final failed = results.where((r) => !r.contains('|PASS|')).toList();
    expect(failed, isEmpty, reason: failed.join('\n'));
  }, timeout: const Timeout(Duration(minutes: 60)));
}
