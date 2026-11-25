// Screenshots of the main screens for the slides, taken on a real phone through the real app (its router and
// providers), against the running API. Run with scripts/run_e2e.ps1 -Target screens; the images land in
// integration_test/screenshots/<NN_name>.png (real phone screenshots, taken by the script on each SHOT: line).
//
// 15 Profile uses a demo session with no account behind it (name "Tourist Explorer", no email shown).
// 15 and 16 are taken with the phone cut off from the API (the script removes adb reverse on NET:off), so the Saved
// list comes from the copy saved on the phone.
//
// Each screen prints one line the script turns into a table:
//   E2E|<file>|<screen>|<PASS|FAIL>|<detail>|screens
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile_tourism_ai_app/app.dart';
import 'package:mobile_tourism_ai_app/core/network/api_config.dart';
import 'package:mobile_tourism_ai_app/core/preferences/trip_options.dart';
import 'package:mobile_tourism_ai_app/core/preferences/user_preferences_notifier.dart';
import 'package:mobile_tourism_ai_app/core/recent_searches/recent_search_store.dart';
import 'package:mobile_tourism_ai_app/core/router/app_router.dart';
import 'package:mobile_tourism_ai_app/core/saved/saved_destinations_notifier.dart';
import 'package:mobile_tourism_ai_app/core/services/location_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/voice_search_service.dart';
import 'package:mobile_tourism_ai_app/core/storage/secure_storage_service.dart';
import 'package:mobile_tourism_ai_app/core/theme/theme_notifier.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transition_data.dart';
import 'package:mobile_tourism_ai_app/core/transitions/transport_mode.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/features/advisories/repositories/advisory_repository.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/details/destination_details_screen.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/home/widgets/destination_card.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/first_mile/getting_to_start_screen.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/input/plan_trip_screen.dart';
import 'package:mobile_tourism_ai_app/features/itinerary/result/itinerary_result_screen.dart';
import 'package:mobile_tourism_ai_app/features/map/map_preview_screen.dart';
import 'package:mobile_tourism_ai_app/features/map/route_destination_map_screen.dart';
import 'package:mobile_tourism_ai_app/features/notifications/repositories/notification_repository.dart';
import 'package:mobile_tourism_ai_app/features/profile/profile_screen.dart';
import 'package:mobile_tourism_ai_app/features/profile/saved_destinations_screen.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/routes/repositories/route_repository.dart';
import 'package:mobile_tourism_ai_app/features/support/screens/getting_to_biliran_screen.dart';
import 'package:mobile_tourism_ai_app/widgets/pick_tiles.dart';
import 'package:provider/provider.dart';

import 'support/fake_location.dart';

const waitLimit = Duration(seconds: 60);

Future<bool> pumpUntil(WidgetTester tester, bool Function() done, [Duration timeout = waitLimit]) async {
  final end = DateTime.now().add(timeout);
  while (DateTime.now().isBefore(end)) {
    await tester.pump(const Duration(milliseconds: 250));
    if (done()) return true;
  }
  return false;
}

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  binding.framePolicy = LiveTestWidgetsFlutterBindingFramePolicy.fullyLive;

  testWidgets('screens for the slides', (tester) async {
    final dio = Dio(BaseOptions(baseUrl: ApiConfig.baseUrl, connectTimeout: const Duration(seconds: 10)));
    final points = (((await dio.get<dynamic>('/starting-points?limit=1000')).data as Map)['data'] as List)
        .cast<Map<String, dynamic>>();
    final terminal = (points.firstWhere((p) => p['name'] == 'Bus/Van Terminal')['geoJson'] as Map)['coordinates'] as List;
    // The tourist stands in Naval, about 450 m from the Bus/Van Terminal (so "getting to the start" has a walk).
    LocationService.testSource =
        FakeLocationSource((terminal[1] as num).toDouble() + 0.004, (terminal[0] as num).toDouble());

    OfflineNetwork.preload();
    final theme = ThemeNotifier();
    await theme.loadSavedTheme();
    await theme.setTheme(ThemeMode.light); // the slides use light mode, whatever the phone is set to
    // The trip is planned for tomorrow 08:00, when the boats run (the last Higatangan boat leaves at noon; later in
    // the day every route to it is "currently unavailable" and the map times include the overnight wait).
    final now = DateTime.now();
    final tomorrow = DateTime(now.year, now.month, now.day + 1);
    TripOptions.instance.setDepartAt(DateTime(tomorrow.year, tomorrow.month, tomorrow.day, 8));
    final prefs = UserPreferencesNotifier();
    await prefs.load();
    final saved = SavedDestinationsNotifier();
    await saved.loadSaved();
    final recent = RecentSearchesStore();
    await recent.load();

    Widget app(TouristDestinationRepository destRepo) => MultiProvider(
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
          child: const App(),
        );

    final destRepo = TouristDestinationRepository();
    await destRepo.fetchAllListings();
    final higatangan = destRepo.listingsOf('Go').firstWhere((d) => d.title == 'Higatangan Island');
    final router = AppRouter.router;

    final results = <String>[];
    var detail = '-';

    Future<void> settle([int seconds = 2]) => tester.pump(Duration(seconds: seconds));

    /// The script takes a real phone screenshot when it reads SHOT:<name>; wait while it does.
    Future<void> shot(String name) async {
      await settle(1);
      debugPrint('SHOT:$name');
      for (var i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
    }

    // -Only 12,13 (run_e2e.ps1) retakes only those screens.
    const only = String.fromEnvironment('E2E_ONLY');
    bool wanted(String file) => only.isEmpty || only.split(',').any((o) => file.startsWith(o.trim()));

    /// Closes the "needs a sea crossing" sheet the map opens for an island, so the drawn route shows.
    Future<void> closeSeaSheet() async {
      final sheet = find.textContaining('needs a sea crossing');
      if (sheet.evaluate().isEmpty) return;
      Navigator.of(tester.element(sheet)).pop();
      await settle(2);
    }

    Future<void> capture(String file, String what, Future<String?> Function() body) async {
      if (!wanted(file)) return;
      detail = '-';
      String? problem;
      try {
        problem = await body();
      } catch (e, st) {
        final at = st.toString().split('\n').where((l) => l.contains('screens_test.dart')).take(2).join(' / ');
        problem = 'threw $e at $at';
      }
      if (problem == null) await shot(file);
      final line = 'E2E|$file|$what|${problem == null ? 'PASS' : 'FAIL'}|${(problem ?? detail).replaceAll('\n', ' / ')}|screens';
      results.add(line);
      debugPrint(line);
    }

    Future<void> navTab(String label) async {
      await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text(label)));
      await settle();
    }

    Future<void> toTop(Finder within) async {
      final list = find.descendant(of: within, matching: find.byType(Scrollable)).first;
      final state = tester.state<ScrollableState>(list);
      state.position.jumpTo(state.position.minScrollExtent);
      await settle(1);
    }

    await tester.pumpWidget(app(destRepo));
    await settle();

    // ── 01 Welcome ─────────────
    await capture('01_welcome', 'Welcome', () async {
      router.go('/welcome-classic');
      await settle(3);
      return null;
    });

    // ── 02–04 Home tabs ─────────────
    router.go(AppRouter.home);
    final homeReady = await pumpUntil(tester, () => find.byType(DestinationCard).evaluate().isNotEmpty);
    for (final (file, type) in [('02_home_go', 'Go'), ('03_home_eat', 'Eat'), ('04_home_stay', 'Stay')]) {
      await capture(file, 'Home, $type tab', () async {
        if (!homeReady) return 'home showed no cards';
        await tester.tap(find.byKey(Key('home-tab-$type')));
        await settle(3);
        return null;
      });
    }

    // ── 05 Higatangan details ─────────────
    await capture('05_destination_details', 'Higatangan Island details', () async {
      router.push(AppRouter.destinationDetails, extra: higatangan);
      if (!await pumpUntil(tester, () => find.byType(DestinationDetailsScreen).evaluate().isNotEmpty)) return 'details did not open';
      await settle(4);
      return null;
    });
    if (wanted('05')) router.pop();
    await settle();

    // ── 06–07 Plan trip (Routes tab), Higatangan chosen ─────────────
    final plan = find.byType(PlanTripScreen);
    await capture('06_plan_trip_commute', 'Plan trip, Commute', () async {
      await navTab('Routes');
      final grid = find.descendant(of: plan, matching: find.byType(PickGrid<DestinationItem>));
      if (!await pumpUntil(tester, () => grid.evaluate().isNotEmpty)) return 'no destination picker';
      tester.widget<PickGrid<DestinationItem>>(grid).onSelected(higatangan);
      // Wait for the GPS starting-point suggestion.
      await pumpUntil(tester, () => find.textContaining('Checking your location').evaluate().isEmpty, const Duration(seconds: 30));
      // Travel date: tomorrow, picked in the date picker as a tourist would.
      final calendar = find.descendant(of: plan, matching: find.byIcon(Icons.calendar_today_rounded, skipOffstage: false), skipOffstage: false);
      if (calendar.evaluate().isNotEmpty) {
        await tester.ensureVisible(calendar.first);
        await settle(1);
        await tester.tap(calendar.first);
        await settle(2);
        final day = find.descendant(of: find.byType(DatePickerDialog), matching: find.text('${tomorrow.day}'));
        if (day.evaluate().isEmpty) return 'tomorrow is not in the date picker';
        await tester.tap(day.first);
        await settle(1);
        await tester.tap(find.descendant(of: find.byType(DatePickerDialog), matching: find.text('OK')));
        await settle(2);
      }
      // The fix read when the app opened is a minute old by now ("not precise or recent enough"): refresh it, as a
      // tourist would, so the nearest starting point is suggested.
      final refresh = find.descendant(of: plan, matching: find.text('Refresh location', skipOffstage: false), skipOffstage: false);
      if (refresh.evaluate().isNotEmpty) {
        await tester.ensureVisible(refresh.first);
        await settle(1);
        await tester.tap(refresh.first);
        await settle(1);
        await pumpUntil(tester, () => find.textContaining('Checking your location').evaluate().isEmpty, const Duration(seconds: 30));
      }
      if (find.textContaining('not precise or recent enough').evaluate().isNotEmpty) return 'the GPS position was not accepted';
      await settle(3);
      await toTop(plan);
      return null;
    });
    // ── 08 Getting to the starting point (GPS suggestion) ─────────────
    String? startName;
    await capture('08_starting_point', 'Getting to the starting point', () async {
      // "Find Best Route" is also the screen title; the button is the last one.
      final go = find.descendant(of: plan, matching: find.text('Find Best Route', skipOffstage: false), skipOffstage: false).last;
      await tester.ensureVisible(go);
      await settle(1);
      await tester.tap(go);
      final screen = find.byType(GettingToStartScreen);
      if (!await pumpUntil(tester, () => screen.evaluate().isNotEmpty, const Duration(seconds: 20))) {
        final suggested = find.textContaining('Suggested starting point', skipOffstage: false).evaluate().isNotEmpty;
        final elsewhere = [
          if (find.byType(ItineraryResultScreen).evaluate().isNotEmpty) 'itinerary result',
          if (find.textContaining('Confirm Route').evaluate().isNotEmpty) 'route options',
        ];
        return 'did not open (suggestion shown: $suggested; opened instead: ${elsewhere.isEmpty ? 'nothing' : elsewhere.join(', ')})';
      }
      startName = tester.widget<GettingToStartScreen>(screen).startName;
      await settle(6); // map tiles and the walking path
      detail = 'start: $startName';
      return null;
    });
    if (find.byType(GettingToStartScreen).evaluate().isNotEmpty) router.pop();
    await settle();

    // ── 07 Plan trip, Personal (after 08, so switching modes does not disturb the Commute suggestion) ─────────────
    await capture('07_plan_trip_personal', 'Plan trip, Personal', () async {
      await toTop(plan);
      await tester.tap(find.descendant(of: plan, matching: find.text('Personal Transpo')));
      await settle(2);
      return null;
    });
    if (wanted('07')) {
      await tester.tap(find.descendant(of: plan, matching: find.text('Commute')));
      await settle(2);
    }

    // ── 09 Route options ─────────────
    await capture('09_route_options', 'Route options', () async {
      router.push(
        AppRouter.routeSelection,
        extra: TransitionPayload(
          destinationName: higatangan.title,
          heroTag: 'dest_image_higatangan',
          originName: startName ?? 'Bus/Van Terminal',
        ),
      );
      final totals = find.byWidgetPredicate(
        (w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith('route-total-'),
        skipOffstage: false, // the cards sit below the destination header
      );
      if (!await pumpUntil(tester, () => totals.evaluate().isNotEmpty)) return 'no route cards';
      await settle(3);
      await Scrollable.ensureVisible(tester.element(totals.first), alignment: 0.3);
      await settle(2);
      final tags =['Recommended', 'Cheapest', 'Fastest'].where((t) => find.textContaining(t).evaluate().isNotEmpty);
      detail = '${totals.evaluate().length} routes; tags shown: ${tags.join(', ')}';
      return null;
    });

    // ── 10 Itinerary result ─────────────
    await capture('10_itinerary_result', 'Itinerary result', () async {
      // No route is selected at first ("Select a Route to Continue"): pick the first card, as a tourist would.
      final cards = find.byWidgetPredicate(
        (w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith('route-total-'),
      );
      if (cards.evaluate().isEmpty) return 'no route card to pick';
      await tester.tap(cards.first);
      await settle(1);
      final confirm = find.textContaining('Confirm Route', skipOffstage: false);
      if (!await pumpUntil(tester, () => confirm.evaluate().isNotEmpty, const Duration(seconds: 20))) {
        return 'no route is selected (no "Confirm Route" button)';
      }
      await tester.ensureVisible(confirm);
      await settle(1);
      await tester.tap(confirm);
      final result = find.byType(ItineraryResultScreen);
      if (!await pumpUntil(tester, () => result.evaluate().isNotEmpty && find.byKey(const Key('itinerary-steps'), skipOffstage: false).evaluate().isNotEmpty)) {
        return 'the itinerary did not load';
      }
      await settle(3);
      await toTop(result);
      return null;
    });

    // ── 11 Route map ─────────────
    await capture('11_route_map', 'Route map', () async {
      final viewMap = find.text('View map');
      final result = find.byType(ItineraryResultScreen);
      await tester.scrollUntilVisible(viewMap, 300, scrollable: find.descendant(of: result, matching: find.byType(Scrollable)).first);
      await tester.tap(viewMap);
      if (!await pumpUntil(tester, () => find.byType(RouteDestinationMapScreen).evaluate().isNotEmpty)) return 'map did not open';
      await settle(12); // tiles, road and sea lines
      return null;
    });
    router.go(AppRouter.home);
    await settle(2);

    // ── 12–13 Map preview of Higatangan, Personal then Commute ─────────────
    await capture('12_map_higatangan_personal', 'Map, Higatangan, Personal', () async {
      router.push(AppRouter.mapPreview, extra: higatangan.id);
      final ok = await pumpUntil(tester, () {
        final h = MapPreviewScreen.debugHook;
        return h != null && h.mapReady && h.routeDrawn && !h.drawing;
      }, const Duration(seconds: 90));
      if (!ok) return 'the Personal route was not drawn';
      // The sea-crossing sheet opens for an island; close it so the drawn route shows.
      await pumpUntil(tester, () => find.textContaining('needs a sea crossing').evaluate().isNotEmpty, const Duration(seconds: 8));
      await closeSeaSheet();
      await settle(5);
      return null;
    });
    await capture('13_map_higatangan_commute', 'Map, Higatangan, Commute', () async {
      await closeSeaSheet();
      final h = MapPreviewScreen.debugHook;
      if (h == null) return 'map not open';
      if (!await h.select(higatangan.id, TransportMode.commute)) return 'Higatangan is not on the map';
      final ok = await pumpUntil(tester, () => h.routeDrawn && !h.drawing, const Duration(seconds: 90));
      if (!ok) return 'the Commute route was not drawn';
      await settle(3);
      await closeSeaSheet();
      await settle(3);
      return null;
    });
    router.go(AppRouter.home);
    await settle(2);

    // ── 14 Getting to Biliran ─────────────
    await capture('14_getting_to_biliran', 'Getting to Biliran', () async {
      router.push(AppRouter.gettingToBiliran);
      if (!await pumpUntil(tester, () => find.byType(GettingToBiliranScreen).evaluate().isNotEmpty)) return 'did not open';
      await settle(3);
      return null;
    });
    router.go(AppRouter.home);
    await settle(2);

    // ── 16 Saved, offline: three places saved on the phone, the app reopened with no connection ─────────────
    if (!wanted('15') && !wanted('16')) {
      await tester.pumpWidget(const SizedBox.shrink());
      await settle(2);
      LocationService.testSource = null;
      final failed = results.where((r) => !r.contains('|PASS|')).toList();
      expect(failed, isEmpty, reason: failed.join('\n'));
      return;
    }
    for (final name in ['Higatangan Island', 'Sambawan Island', 'Agta Beach Resort']) {
      final d = destRepo.listingsOf('Go').where((x) => x.title == name).firstOrNull;
      if (d != null && !saved.isSaved(d.id)) await saved.toggle(d.id);
    }
    debugPrint('NET:off');
    await settle(4);
    final offlineRepo = TouristDestinationRepository();
    await offlineRepo.fetchAllListings();
    await tester.pumpWidget(const SizedBox.shrink());
    await settle(1);
    await tester.pumpWidget(app(offlineRepo));
    router.go(AppRouter.home);
    await settle(3);
    await capture('16_saved_offline', 'Saved, offline', () async {
      await navTab('Saved');
      await settle(3);
      final shown = find.descendant(of: find.byType(SavedDestinationsScreen), matching: find.text('Higatangan Island'));
      if (shown.evaluate().isEmpty) return 'Higatangan is not in the Saved list offline';
      detail = 'saved ${saved.savedIds.length}; list offline: ${offlineRepo.destinations.length} places from the saved copy';
      return null;
    });

    // ── 15 Profile: demo session, no email ─────────────
    await capture('15_profile', 'Profile (demo, no email)', () async {
      await SecureStorageService.instance.saveAccessToken('screenshot-demo-session');
      await AuthRepository.instance.initializeSession(); // offline: the local session, no email
      await navTab('Profile');
      await settle(3);
      await toTop(find.byType(ProfileScreen));
      final email = AuthRepository.instance.currentSession.email;
      if (email != null && email.isNotEmpty) return 'an email is shown';
      detail = 'name: ${AuthRepository.instance.currentSession.fullName}';
      return null;
    });
    await SecureStorageService.instance.deleteAccessToken();
    debugPrint('NET:on');

    await tester.pumpWidget(const SizedBox.shrink());
    await settle(2);
    LocationService.testSource = null;
    final failed = results.where((r) => !r.contains('|PASS|')).toList();
    expect(failed, isEmpty, reason: failed.join('\n'));
  }, timeout: const Timeout(Duration(minutes: 25)));
}
