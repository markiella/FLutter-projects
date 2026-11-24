// End-to-end fare checks on a real phone against the running API (panel revision: fares per head / per trip,
// Point A to Point B computations, totals). Run with scripts/run_e2e.ps1 -Target fares.
//
// Each case prints one result line the script turns into a table:
//   E2E|<case>|<options>|<PASS|FAIL|SKIP>|<detail>|<where>
//
// The dynamic-fare case needs an admin token, which run_e2e.ps1 gets by logging in on the PC with the API's .env
// admin account and passes as --dart-define=E2E_ADMIN_TOKEN (the password never reaches the phone).
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile_tourism_ai_app/core/network/api_config.dart';
import 'package:mobile_tourism_ai_app/core/preferences/trip_options.dart';
import 'package:mobile_tourism_ai_app/core/preferences/user_preferences_notifier.dart';
import 'package:mobile_tourism_ai_app/core/recent_searches/recent_search_store.dart';
import 'package:mobile_tourism_ai_app/core/saved/saved_destinations_notifier.dart';
import 'package:mobile_tourism_ai_app/core/services/location_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/voice_search_service.dart';
import 'package:mobile_tourism_ai_app/core/theme/app_theme.dart';
import 'package:mobile_tourism_ai_app/core/theme/theme_notifier.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transition_data.dart';
import 'package:mobile_tourism_ai_app/features/advisories/repositories/advisory_repository.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/result/itinerary_result_screen.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/route_selection/route_selection_screen.dart';
import 'package:mobile_tourism_ai_app/features/map/map_preview_screen.dart';
import 'package:mobile_tourism_ai_app/features/notifications/repositories/notification_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/routes/repositories/route_repository.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import 'support/fake_location.dart';

const adminToken = String.fromEnvironment('E2E_ADMIN_TOKEN');
const waitLimit = Duration(seconds: 60);

/// Comma-separated sections to run (itinerary, mapcard, selection, farerule); empty = all.
const only = String.fromEnvironment('E2E_ONLY');
bool runs(String section) => only.isEmpty || only.split(',').contains(section);

/// The texts of [finder] and under it (offstage included: cards below the fold are built but not on screen), joined
/// by new lines. [finder] may itself be a Text.
String textsUnder(Finder finder) {
  final out = <String>[];
  final texts = find.descendant(
    of: finder,
    matching: find.byType(Text, skipOffstage: false),
    matchRoot: true,
    skipOffstage: false,
  );
  for (final e in texts.evaluate()) {
    final t = e.widget as Text;
    out.add(t.data ?? t.textSpan?.toPlainText() ?? '');
  }
  return out.join('\n');
}

/// A fare as the tourist reads it: a peso amount, "Fare not yet available", or a negotiable part — never "Free" or ₱0.
String? fareProblem(String text) {
  if (text.contains('null')) return 'shows "null"';
  if (text.contains('Free')) return 'shows "Free"';
  if (RegExp(r'₱0(\.00)?(?![\d,.])').hasMatch(text)) return 'shows ₱0';
  final ok =
      RegExp(r'₱[\d,]+\.\d\d').hasMatch(text) ||
      text.contains('Fare not yet available') ||
      text.contains('(negotiable)');
  return ok ? null : 'no peso total and no "Fare not yet available": "$text"';
}

Future<bool> pumpUntil(WidgetTester tester, bool Function() done, [Duration timeout = waitLimit]) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await tester.pump(const Duration(milliseconds: 250));
    if (done()) return true;
  }
  return false;
}

Finder keyPrefix(String prefix) => find.byWidgetPredicate(
  (w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith(prefix),
  skipOffstage: false,
);

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('fares on device', (tester) async {
    final dio = Dio(BaseOptions(baseUrl: ApiConfig.baseUrl, connectTimeout: const Duration(seconds: 10)));
    Future<List<Map<String, dynamic>>> listOf(String path) async =>
        (((await dio.get<dynamic>(path)).data as Map)['data'] as List).cast<Map<String, dynamic>>();

    final go = await listOf('/destinations?listingType=Go&limit=1000');
    final points = await listOf('/starting-points?limit=1000');
    Map<String, dynamic> destNamed(String n) => go.firstWhere((d) => d['name'] == n);
    Map<String, dynamic> pointNamed(String n) => points.firstWhere((p) => p['name'] == n);
    final terminal = pointNamed('Bus/Van Terminal');
    final kawayanTerminal = pointNamed('Kawayan Terminal');
    final terminalPos = (terminal['geoJson'] as Map)['coordinates'] as List;

    // ── App state, as main.dart builds it ─────────────────────────────────
    OfflineNetwork.preload();
    final theme = ThemeNotifier()..loadSavedTheme();
    final prefs = UserPreferencesNotifier()..load();
    final saved = SavedDestinationsNotifier()..loadSaved();
    final recent = RecentSearchesStore()..load();
    final destRepo = TouristDestinationRepository();
    await destRepo.fetchDestinations();
    if (defaultTargetPlatform == TargetPlatform.android) await binding.convertFlutterSurfaceToImage();

    Widget app(Widget screen) => MultiProvider(
      providers: [
        ChangeNotifierProvider<ThemeNotifier>.value(value: theme),
        ChangeNotifierProvider<UserPreferencesNotifier>.value(value: prefs),
        ChangeNotifierProvider<VoiceSearchService>(create: (_) => VoiceSearchService()),
        ChangeNotifierProvider<SavedDestinationsNotifier>.value(value: saved),
        ChangeNotifierProvider<RecentSearchesStore>.value(value: recent),
        ChangeNotifierProvider(create: (_) => TouristNotificationRepository()),
        ChangeNotifierProvider<TouristDestinationRepository>.value(value: destRepo),
        ChangeNotifierProvider(create: (_) => TouristRouteRepository()),
        ChangeNotifierProvider(create: (_) => TouristAdvisoryRepository()),
        ChangeNotifierProvider(create: (_) => TouristRecommendationRepository()),
        ChangeNotifierProvider<AuthRepository>.value(value: AuthRepository.instance),
      ],
      child: ScreenUtilInit(
        designSize: const Size(390, 844),
        minTextAdapt: true,
        splitScreenMode: true,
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
          routerConfig: GoRouter(
            routes: [GoRoute(path: '/', builder: (_, _) => screen)],
          ),
        ),
      ),
    );

    final results = <String>[];
    final errors = <String>[];
    final originalOnError = FlutterError.onError;
    FlutterError.onError = (details) {
      errors.add(details.exceptionAsString().split('\n').first);
      originalOnError?.call(details);
    };

    Future<void> shot(String name) async {
      try {
        await binding.takeScreenshot(name).timeout(const Duration(seconds: 20));
      } catch (_) {
        debugPrint('SHOT:$name'); // run_e2e.ps1 captures it with adb instead
        await tester.pump(const Duration(seconds: 3));
      }
    }

    void report(String name, String options, String status, String detail, String where) {
      final line = 'E2E|$name|$options|$status|${detail.replaceAll('\n', ' / ')}|$where';
      results.add(line);
      debugPrint(line);
    }

    Future<void> run(String name, String options, String where, Future<String?> Function() body) async {
      errors.clear();
      String? problem;
      try {
        problem = await body();
      } catch (e) {
        problem = 'threw $e';
      }
      if (errors.isNotEmpty) {
        problem = '${errors.length} Flutter error(s), first: ${errors.first}${problem == null ? '' : ' · $problem'}';
      }
      report(name, options, problem == null ? 'PASS' : 'FAIL', problem ?? lastDetail, where);
    }

    final today = DateTime.now();
    void setOptions(int passengers, String basis, {bool eightAm = false}) {
      final o = TripOptions.instance;
      o.passengers = passengers;
      o.basis = basis;
      o.setDepartAt(eightAm ? DateTime(today.year, today.month, today.day, 8) : null);
    }

    // ── Itinerary: open the result screen and wait for the ride cards ─────────────
    Future<String?> openItinerary(String origin, String destination) async {
      await tester.pumpWidget(
        app(
          ItineraryResultScreen(
            key: UniqueKey(),
            payload: TransitionPayload(
              destinationName: destination,
              heroTag: 't',
              originName: origin,
              useDirectRoute: true,
            ),
          ),
        ),
      );
      if (!await pumpUntil(
        tester,
        () => find.byKey(const Key('ride-step-1'), skipOffstage: false).evaluate().isNotEmpty,
      )) {
        return 'the itinerary showed no ride cards';
      }
      return null;
    }

    Future<void> screenshotsOfSteps(String name) async {
      await tester.scrollUntilVisible(
        find.byKey(const Key('ride-steps-header')),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pump(const Duration(seconds: 1));
      await shot('$name-1');
      await tester.scrollUntilVisible(
        find.byKey(const Key('ride-steps-arrive')),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pump(const Duration(seconds: 1));
      await shot('$name-2');
    }

    if (runs('itinerary')) {
      // ── 1. Bliss Calumpang → Sambawan Island: START is the chosen point, step 1 boards there (B-43) ─────────────
      setOptions(3, 'per_head', eightAm: true);
      await run('bliss-sambawan-step1', '3 per head 8:00 AM', 'itinerary', () async {
        final problem = await openItinerary('Bliss Calumpang', 'Sambawan Island');
        if (problem != null) return problem;
        final start = textsUnder(find.byKey(const Key('ride-steps-start')));
        final step1 = textsUnder(find.byKey(const Key('ride-fare-1')));
        final all = textsUnder(find.byKey(const Key('itinerary-steps')));
        lastDetail = '$step1 · total ${RegExp(r'Total: [^\n]*').firstMatch(all)?.group(0)}';
        await screenshotsOfSteps('itinerary-sambawan');
        if (!start.contains('START  Bliss Calumpang')) return 'START row is "$start"';
        if (!step1.startsWith('Bliss Calumpang → Bus/Van Terminal')) return 'step 1 is "$step1"';
        return fareProblem(all);
      });

      // ── 2. Agta: itinerary screenshots (a road ride priced as an estimate, then a walk) ─────────────
      setOptions(1, 'per_head', eightAm: true);
      await run('agta-itinerary', '1 per head 8:00 AM', 'itinerary', () async {
        final problem = await openItinerary('Bus/Van Terminal', 'Agta Beach Resort');
        if (problem != null) return problem;
        final all = textsUnder(find.byKey(const Key('itinerary-steps')));
        lastDetail = RegExp(r'Total: [^\n]*').firstMatch(all)?.group(0) ?? '-';
        await screenshotsOfSteps('itinerary-agta');
        return fareProblem(all);
      });
    }

    // ── The map card at the Bus/Van Terminal ─────────────
    MapRoutesTestHook? hook;
    Future<MapRoutesTestHook?> openMap() async {
      LocationService.testSource = FakeLocationSource(
        (terminalPos[1] as num).toDouble(),
        (terminalPos[0] as num).toDouble(),
      );
      await tester.pumpWidget(app(MapPreviewScreen(key: UniqueKey())));
      final ok = await pumpUntil(tester, () {
        final h = MapPreviewScreen.debugHook;
        return h != null && h.mapReady && h.hasPosition && h.selectableIds.isNotEmpty;
      }, const Duration(seconds: 90));
      return ok ? MapPreviewScreen.debugHook : null;
    }

    /// Scrolls the card's body until [target] is built and on screen (the body is a lazy list, as a tourist scrolls it).
    Future<void> scrollCardTo(Finder target) async {
      final body = find.descendant(
        of: find.byKey(const Key('map-card-body'), skipOffstage: false),
        matching: find.byType(Scrollable),
        skipOffstage: false,
      );
      if (body.evaluate().isEmpty) return;
      try {
        await tester.scrollUntilVisible(target, 120, scrollable: body.first, maxScrolls: 30);
      } catch (_) {
        // Not reachable by scrolling: the caller reports what it sees.
      }
    }

    /// The card's fare once it is priced for the current trip options.
    Future<String?> mapCardFare() async {
      final fare = find.byKey(const Key('map-card-fare'), skipOffstage: false);
      await tester.pump(const Duration(milliseconds: 300));
      if (fare.evaluate().isEmpty) await scrollCardTo(find.byKey(const Key('map-card-fare')));
      final ok = await pumpUntil(tester, () => fare.evaluate().isNotEmpty && !textsUnder(fare).contains('Pricing…'));
      return ok ? textsUnder(fare).split('\n').last : null;
    }

    /// Why the last [mapCardSteps] read nothing.
    var stepsWhy = '';

    /// The "See steps" sheet's text (opened and closed again).
    Future<String?> mapCardSteps() async {
      final button = find.byKey(const Key('map-card-see-steps'), skipOffstage: false);
      if (button.evaluate().isEmpty) await scrollCardTo(find.byKey(const Key('map-card-see-steps')));
      if (button.evaluate().isEmpty) {
        stepsWhy = 'no See steps button (${hook?.cardState})';
        return null;
      }
      // The button's own handler, exactly what a tap runs: the test's scrolling of the small floating card can leave
      // the button just outside the card, where a synthetic tap lands on the map instead.
      final buttons = find.descendant(
        of: button.first,
        matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
        matchRoot: true,
      );
      if (buttons.evaluate().isEmpty) {
        stepsWhy = 'See steps is not a button widget here (${button.evaluate().first.widget.runtimeType})';
        return null;
      }
      (buttons.evaluate().first.widget as ButtonStyleButton).onPressed?.call();
      await tester.pump(const Duration(milliseconds: 500));
      final sheet = find.byKey(const Key('map-card-steps'), skipOffstage: false);
      if (!await pumpUntil(tester, () => sheet.evaluate().isNotEmpty, const Duration(seconds: 10))) {
        // What a finger at the button's centre actually lands on (the first few hit targets, topmost first).
        final center = tester.getCenter(button.first);
        final size = tester.view.physicalSize / tester.view.devicePixelRatio;
        final hits = tester
            .hitTestOnBinding(center)
            .path
            .map((e) => e.target.runtimeType.toString())
            .where((t) => !t.startsWith('_') || t.contains('Render'))
            .take(6)
            .join(' < ');
        final onButton = tester
            .hitTestOnBinding(center)
            .path
            .any((e) => e.target is RenderObject && (e.target as RenderObject) == tester.renderObject(button.first));
        stepsWhy =
            'the steps sheet did not open after tapping See steps (button at '
            '${center.dx.toStringAsFixed(0)},${center.dy.toStringAsFixed(0)} of '
            '${size.width.toStringAsFixed(0)}x${size.height.toStringAsFixed(0)}; tap reaches the button: $onButton; '
            'hit: $hits; bottom sheets: ${find.byType(BottomSheet).evaluate().length})';
        return null;
      }
      stepsWhy = '';
      await tester.pump(const Duration(seconds: 1));
      final text = textsUnder(sheet);
      Navigator.of(tester.element(sheet)).pop();
      await tester.pump(const Duration(seconds: 1));
      return text;
    }

    // ── Route selection from the Bus/Van Terminal ─────────────
    Future<String?> openRouteSelection(String destination) async {
      await tester.pumpWidget(
        app(
          RouteSelectionScreen(
            key: UniqueKey(),
            destination: destination,
            payload: TransitionPayload(destinationName: destination, heroTag: 't', originName: 'Bus/Van Terminal'),
          ),
        ),
      );
      return await pumpUntil(tester, () => keyPrefix('route-total-').evaluate().isNotEmpty) ? null : 'no route cards';
    }

    /// Every card's total once the cards are priced for the current options.
    Future<List<String>?> routeTotals() async {
      await tester.pump(const Duration(milliseconds: 500));
      if (!await pumpUntil(tester, () => keyPrefix('route-total-').evaluate().isNotEmpty)) return null;
      await tester.pump(const Duration(seconds: 1));
      return [
        for (final e in keyPrefix('route-total-').evaluate())
          textsUnder(find.byWidget(e.widget, skipOffstage: false)).split('\n').first,
      ];
    }

    // ── 3. Map card and route selection: a peso total or "Fare not yet available", never Free / ₱0 ─────────────
    const combos = [(1, 'per_head'), (3, 'per_head'), (1, 'per_trip'), (3, 'per_trip')];
    if (runs('mapcard')) hook = await openMap();
    if (runs('mapcard')) {
      for (final name in ['Agta Beach Resort', 'Higatangan Island', 'Sambawan Island']) {
        final id = destNamed(name)['slug'] as String;
        for (final (pax, basis) in combos) {
          setOptions(pax, basis);
          final options = '$pax ${basis.replaceAll('_', ' ')}';
          await run('map-card-${name.split(' ').first.toLowerCase()}', options, 'map card', () async {
            final h = hook;
            if (h == null) return 'map not ready';
            if (h.selectedId != id && !await h.openCard(id)) return '$name is not on the map';
            // The title row shows the total as soon as it is priced, with no scrolling (checked before anything scrolls).
            final title = find.byKey(const Key('map-card-title-fare')); // on screen only
            await tester.pump(const Duration(milliseconds: 300));
            final titled = await pumpUntil(
              tester,
              () => title.evaluate().isNotEmpty && !textsUnder(title).contains('Pricing'),
            );
            final titleText = titled ? textsUnder(title).replaceFirst(' · ', '') : null;
            String? titleProblem;
            if (titleText == null) {
              titleProblem = 'no total in the card title (${h.cardState})';
            } else {
              final r = tester.getRect(title.first);
              final screen = tester.view.physicalSize / tester.view.devicePixelRatio;
              if (r.top < 0 || r.bottom > screen.height || r.left < 0 || r.right > screen.width) {
                titleProblem = 'the title total is outside the screen ($r)';
              }
            }
            final fare = await mapCardFare();
            lastDetail = '${fare ?? '-'} · title: ${titleText ?? '-'}';
            if (fare == null) {
              final tile = find.byKey(const Key('map-card-fare'), skipOffstage: false);
              final shown = tile.evaluate().isEmpty ? 'none' : '"${textsUnder(tile).replaceAll('\n', ' ')}"';
              return 'the card never finished pricing (${h.cardState}; fare tile: $shown)';
            }
            if (titleProblem != null) return titleProblem;
            if (titleText != fare) return 'the title shows "$titleText" but the fare tile "$fare"';
            return fareProblem(fare);
          });
        }
        if (hook != null) await shot('map-card-${name.split(' ').first.toLowerCase()}');
      }
    }
    if (runs('selection')) {
      for (final name in ['Agta Beach Resort', 'Higatangan Island', 'Sambawan Island']) {
        setOptions(1, 'per_head');
        final open = await openRouteSelection(name);
        for (final (pax, basis) in combos) {
          setOptions(pax, basis);
          await run(
            'route-selection-${name.split(' ').first.toLowerCase()}',
            '$pax ${basis.replaceAll('_', ' ')}',
            'route selection',
            () async {
              if (open != null) return open;
              final totals = await routeTotals();
              lastDetail = totals?.join(' | ') ?? '-';
              if (totals == null || totals.isEmpty) return 'no route totals';
              for (final t in totals) {
                final p = fareProblem(t);
                if (p != null) return p;
              }
              return null;
            },
          );
        }
      }
    }

    // ── 4. A FareRule added in the admin shows on the next search, and goes away when deleted ─────────────
    const multicabLine = 'Bus/Van Terminal → Kawayan Terminal · Multicab · ';
    String? lineOf(String? text) =>
        text?.split('\n').where((l) => l.startsWith(multicabLine)).firstOrNull?.substring(multicabLine.length);

    /// The Multicab ride's fare on the map card's steps and in route selection's preview (first card that has it).
    /// The peso amount in a total ("₱260.00", "≈ ₱1,040.00 + …"), or null.
    double? pesoOf(String? text) {
      final m = RegExp(r'₱([\d,]+\.\d\d)').firstMatch(text ?? '');
      return m == null ? null : double.parse(m.group(1)!.replaceAll(',', ''));
    }

    Future<({String? card, String? selection, String? total})> multicabFares() async {
      hook = await openMap();
      final id = destNamed('Sambawan Island')['slug'] as String;
      String? card;
      String? total;
      String? cardWhy;
      final h = hook;
      if (h == null) {
        cardWhy = 'map not ready';
      } else if (!await h.openCard(id)) {
        cardWhy = 'Sambawan is not on the map';
      } else if ((total = await mapCardFare()) == null) {
        cardWhy = 'the card never priced (${h.cardState})';
      } else {
        final text = await mapCardSteps();
        card = lineOf(text);
        if (card == null) cardWhy = text == null ? stepsWhy : 'no Multicab line in: ${text.replaceAll('\n', ' / ')}';
      }
      if (cardWhy != null) debugPrint('E2E-WHY|map card|$cardWhy');
      String? selection;
      if (await openRouteSelection('Sambawan Island') == null) {
        final cards = keyPrefix('route-total-').evaluate().toList();
        for (var i = 0; i < cards.length && selection == null; i++) {
          final total = find.byWidget(keyPrefix('route-total-').evaluate().elementAt(i).widget, skipOffstage: false);
          // The route card's own tap handler (the GestureDetector around the card), exactly what a tap runs.
          // Offstage included: the cards are below the fold of the route list.
          final card = find.ancestor(
            of: total,
            matching: find.byType(GestureDetector, skipOffstage: false),
            matchRoot: false,
          );
          final handlers = card
              .evaluate()
              .map((e) => e.widget)
              .whereType<GestureDetector>()
              .where((g) => g.onTap != null);
          if (handlers.isEmpty) {
            debugPrint('E2E-WHY|route selection|no tappable card around total $i');
            continue;
          }
          handlers.first.onTap!();
          await tester.pump(const Duration(seconds: 1));
          selection = lineOf(textsUnder(find.byKey(const Key('route-preview-steps'), skipOffstage: false)));
        }
      }
      return (card: card, selection: selection, total: total);
    }

    if (!runs('farerule')) {
      // skipped (E2E_ONLY)
    } else if (adminToken.isEmpty) {
      report('fare-rule-dynamic', '-', 'SKIP', 'no admin token (run through scripts/run_e2e.ps1)', '-');
    } else {
      final admin = Options(headers: {'Authorization': 'Bearer $adminToken'});
      String? ruleId;
      try {
        setOptions(1, 'per_head');
        final before = await multicabFares();
        report(
          'fare-rule-before',
          '1 per head',
          before.card != null && before.selection != null ? 'PASS' : 'FAIL',
          'card: ${before.card} · selection: ${before.selection} · card total: ${before.total}',
          'map card + route selection',
        );

        final created = await dio.post<dynamic>(
          '/admin/fare-rules',
          options: admin,
          data: {
            'from': {'kind': 'startingPoint', 'refId': terminal['_id']},
            'to': {'kind': 'startingPoint', 'refId': kawayanTerminal['_id']},
            'mode': 'Multicab',
            'farePerHead': 75,
            'source': 'e2e (deleted after the run)',
            // It duplicates the migrated Naval → Kawayan rule on purpose: the newer rule must win (B-47).
            'allowDuplicate': true,
          },
        );
        ruleId = ((created.data as Map)['data'] as Map)['_id'] as String;

        for (final (pax, want) in [(1, '₱75.00 × 1 = ₱75.00'), (3, '₱75.00 × 3 = ₱225.00')]) {
          setOptions(pax, 'per_head');
          await run('fare-rule-75', '$pax per head', 'map card + route selection', () async {
            final f = await multicabFares();
            lastDetail = 'card: ${f.card} · selection: ${f.selection} · card total: ${f.total}';
            // The card's total follows the rule too: ₱75 instead of the ₱55 before, per person.
            final base = pesoOf(before.total);
            final wantTotal = base == null ? null : (base + 20) * pax;
            final problems = [
              if (wantTotal == null || pesoOf(f.total) != wantTotal)
                'map card total "${f.total}" (want ₱${wantTotal?.toStringAsFixed(2)})',
              if (f.card != want) 'map card shows "${f.card}"',
              if (f.selection != want) 'route selection shows "${f.selection}"',
            ];
            return problems.isEmpty ? null : '${problems.join(' · ')}, want "$want"';
          });
        }

        await dio.delete<dynamic>('/admin/fare-rules/$ruleId', options: admin);
        ruleId = null;
        setOptions(1, 'per_head');
        await run('fare-rule-deleted', '1 per head', 'map card + route selection', () async {
          final f = await multicabFares();
          lastDetail = 'card: ${f.card} · selection: ${f.selection} (before: ${before.card})';
          final problems = [
            if (f.total == null || f.total != before.total) 'map card total "${f.total}" (before: "${before.total}")',
            if (f.card == null || f.card != before.card) 'map card shows "${f.card}" (before: "${before.card}")',
            if (f.selection == null || f.selection != before.selection)
              'route selection shows "${f.selection}" (before: "${before.selection}")',
          ];
          return problems.isEmpty ? null : problems.join(' · ');
        });
      } catch (e, st) {
        final at = st.toString().split('\n').where((l) => l.contains('fares_test.dart')).take(2).join(' / ');
        report('fare-rule-dynamic', '-', 'FAIL', 'stopped: $e at $at', '-');
      } finally {
        if (ruleId != null) await dio.delete<dynamic>('/admin/fare-rules/$ruleId', options: admin);
      }
    }

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 2));
    LocationService.testSource = null;
    TripOptions.instance.reset();
    FlutterError.onError = originalOnError;

    final failed = results.where((r) => !r.contains('|PASS|') && !r.contains('|SKIP|')).toList();
    expect(failed, isEmpty, reason: failed.join('\n'));
  }, timeout: const Timeout(Duration(minutes: 40)));
}

/// The value the last case recorded as its detail (set inside the case bodies).
String lastDetail = '-';
