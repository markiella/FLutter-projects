// Home tabs on a real phone against the running API: Where to go / eat / stay each list their own places, an Eat or
// Stay item opens the same details and "Plan trip" flow, linked listings show "Also listed under", and one place
// listed three times (Mondelo's Nature Park) is one map pin with Go / Eat / Stay chips.
// Run with scripts/run_e2e.ps1 -Target home.
//
// Each case prints one result line the script turns into a table:
//   E2E|<case>|<detail key>|<PASS|FAIL>|<detail>|<where>
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile_tourism_ai_app/core/network/api_config.dart';
import 'package:mobile_tourism_ai_app/core/preferences/user_preferences_notifier.dart';
import 'package:mobile_tourism_ai_app/core/recent_searches/recent_search_store.dart';
import 'package:mobile_tourism_ai_app/core/router/app_router.dart';
import 'package:mobile_tourism_ai_app/core/saved/saved_destinations_notifier.dart';
import 'package:mobile_tourism_ai_app/core/services/location_service.dart';
import 'package:mobile_tourism_ai_app/core/services/offline_network.dart';
import 'package:mobile_tourism_ai_app/core/services/voice_search_service.dart';
import 'package:mobile_tourism_ai_app/core/theme/app_theme.dart';
import 'package:mobile_tourism_ai_app/core/theme/theme_notifier.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/features/advisories/repositories/advisory_repository.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/details/destination_details_screen.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/home/home_page.dart';
import 'package:mobile_tourism_ai_app/features/home/widgets/destination_card.dart';
import 'package:mobile_tourism_ai_app/features/map/map_preview_screen.dart';
import 'package:mobile_tourism_ai_app/features/notifications/repositories/notification_repository.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/repositories/recommendation_repository.dart';
import 'package:mobile_tourism_ai_app/features/routes/repositories/route_repository.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';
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

  testWidgets('home tabs on device', (tester) async {
    final dio = Dio(BaseOptions(baseUrl: ApiConfig.baseUrl, connectTimeout: const Duration(seconds: 10)));
    final points = (((await dio.get<dynamic>('/starting-points?limit=1000')).data as Map)['data'] as List)
        .cast<Map<String, dynamic>>();
    final terminal = (points.firstWhere((p) => p['name'] == 'Bus/Van Terminal')['geoJson'] as Map)['coordinates'] as List;

    OfflineNetwork.preload();
    final theme = ThemeNotifier()..loadSavedTheme();
    final prefs = UserPreferencesNotifier()..load();
    final saved = SavedDestinationsNotifier()..loadSaved();
    final recent = RecentSearchesStore()..load();
    final destRepo = TouristDestinationRepository();
    await destRepo.fetchAllListings();
    if (defaultTargetPlatform == TargetPlatform.android) await binding.convertFlutterSurfaceToImage();

    /// What "Plan trip" (Public Transportation) received.
    Object? planned;

    Widget app(Widget home) => MultiProvider(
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
              routerConfig: GoRouter(routes: [
                GoRoute(path: '/', builder: (_, _) => home),
                GoRoute(
                  path: AppRouter.destinationDetails,
                  builder: (_, s) => DestinationDetailsScreen(item: s.extra! as DestinationItem),
                ),
                GoRoute(path: AppRouter.planTrip, builder: (_, s) {
                  planned = s.extra;
                  return const Scaffold(body: Text('plan trip'));
                }),
                for (final path in [AppRouter.destinations, AppRouter.categories, AppRouter.mapPreview])
                  GoRoute(path: path, builder: (_, _) => Scaffold(body: Text('opened $path'))),
              ]),
            ),
          ),
        );

    final results = <String>[];
    final errors = <String>[];
    final originalOnError = FlutterError.onError;
    FlutterError.onError = (details) {
      final text = details.exceptionAsString();
      if (!text.contains('overflowed')) errors.add(text.split('\n').first);
      originalOnError?.call(details);
    };
    var lastDetail = '-';

    Future<void> shot(String name) async {
      try {
        await binding.takeScreenshot(name).timeout(const Duration(seconds: 20));
      } catch (_) {
        debugPrint('SHOT:$name');
        await tester.pump(const Duration(seconds: 3));
      }
    }

    Future<void> run(String name, String what, Future<String?> Function() body) async {
      errors.clear();
      lastDetail = '-';
      String? problem;
      try {
        problem = await body();
      } catch (e, st) {
        final at = st.toString().split('\n').where((l) => l.contains('home_test.dart')).take(2).join(' / ');
        problem = 'threw $e at $at';
      }
      if (errors.isNotEmpty) {
        problem = '${errors.length} Flutter error(s), first: ${errors.first}${problem == null ? '' : ' · $problem'}';
      }
      final line = 'E2E|$name|$what|${problem == null ? 'PASS' : 'FAIL'}|${(problem ?? lastDetail).replaceAll('\n', ' / ')}|home';
      results.add(line);
      debugPrint(line);
    }

    Future<void> openHome() async {
      await tester.pumpWidget(app(HomePage(key: UniqueKey())));
      await pumpUntil(tester, () => find.byType(DestinationCard).evaluate().isNotEmpty);
    }

    Future<void> tab(String type) async {
      await tester.tap(find.byKey(Key('home-tab-$type')));
      await tester.pump(const Duration(seconds: 1));
    }

    String titleText() => (tester.widget<Text>(find.byKey(const Key('home-list-title'))).data ?? '');

    // Opens the first card of the current list, checks the details, then "Plan trip" by public transport.
    Future<String?> openFirstAndPlan(String type) async {
      final cards = find.byType(DestinationCard);
      if (!await pumpUntil(tester, () => cards.evaluate().isNotEmpty)) return 'no ${type.toLowerCase()} cards';
      final card = tester.widget<DestinationCard>(cards.first);
      final expected = destRepo.listingsOf(type).firstWhere((d) => d.id == card.destinationId, orElse: () => throw 'card not in the $type list');
      await tester.ensureVisible(cards.first);
      await tester.tap(cards.first);
      final details = find.byType(DestinationDetailsScreen);
      if (!await pumpUntil(tester, () => details.evaluate().isNotEmpty, const Duration(seconds: 15))) return 'details did not open';
      await tester.pump(const Duration(seconds: 2));
      final shown = tester.widget<DestinationDetailsScreen>(details).item;
      if (shown.id != expected.id || shown.listingType != type) return 'details show ${shown.listingType}:${shown.id}, want $type:${expected.id}';
      if (find.text('Verified Providers', skipOffstage: false).evaluate().isNotEmpty) return 'the built-in provider list is shown';
      await shot('home-$type-details');
      planned = null;
      final go = find.byKey(const Key('details-find-route'));
      await tester.tap(go);
      await tester.pump(const Duration(seconds: 1));
      await tester.tap(find.text('Public Transportation'));
      if (!await pumpUntil(tester, () => planned != null, const Duration(seconds: 10))) return '"Plan trip" did not open';
      final p = planned! as DestinationItem;
      lastDetail = '${shown.title} (${shown.category}) → Plan trip with ${p.listingType}:${p.id}';
      if (p.id != expected.id || p.listingType != type) return 'Plan trip got ${p.listingType}:${p.id}';
      return null;
    }

    // ── 1. Each tab lists its own places; an item opens details and "Plan trip" ─────────────
    for (final type in ['Eat', 'Stay']) {
      await run('home-$type', 'list, open, Plan trip', () async {
        await openHome();
        await tab(type);
        final want = type == 'Eat' ? 'Places to eat' : 'Places to stay';
        if (titleText() != want) return 'list title is "${titleText()}"';
        final names = [for (final e in find.byType(DestinationCard).evaluate()) (e.widget as DestinationCard).title];
        if (names.isEmpty) return 'no cards';
        final goIds = destRepo.listingsOf('Go').map((d) => d.id).toSet();
        final ids = [for (final e in find.byType(DestinationCard).evaluate()) (e.widget as DestinationCard).destinationId];
        if (ids.any(goIds.contains)) return 'a Go place is in the $type list';
        await shot('home-$type-list');
        final problem = await openFirstAndPlan(type);
        lastDetail = '${names.length} cards (${names.take(3).join(', ')}…) · $lastDetail';
        return problem;
      });
    }

    // ── 1b. A Stay listing with no description of its own (Agta Beach Resort) shows its main (Go) listing's,
    //        labelled "From the main listing". Opened from Home → Where to stay, as a tourist would. ─────────────
    await run('agta-stay-description', 'From the main listing', () async {
      final stay = destRepo.listingsOf('Stay').where((d) => d.title.toLowerCase().contains('agta')).firstOrNull;
      if (stay == null) return 'Agta is not in Where to stay';
      // Same lookup the details screen uses (item ids are slugs; relatedListingIds are database ids).
      final main = destRepo.relatedOf(stay).where((d) => d.listingType == 'Go').firstOrNull;
      if (main == null) return 'Agta (Stay) is not linked to a Go listing';
      if (main.description.trim().isEmpty) return 'the Go listing has no description to show';
      await openHome();
      await tab('Stay');
      final card = find.byWidgetPredicate((w) => w is DestinationCard && w.destinationId == stay.id);
      final list = find.byWidgetPredicate((w) => w is Scrollable && w.axisDirection == AxisDirection.down).first;
      try {
        await tester.scrollUntilVisible(card, 300, scrollable: list, maxScrolls: 60);
      } catch (_) {
        return 'Agta card not found in the Stay list';
      }
      await tester.tap(card);
      final details = find.byType(DestinationDetailsScreen);
      if (!await pumpUntil(tester, () => details.evaluate().isNotEmpty, const Duration(seconds: 15))) return 'details did not open';
      await tester.pump(const Duration(seconds: 2));
      final shown = tester.widget<DestinationDetailsScreen>(details).item;
      if (shown.id != stay.id || shown.listingType != 'Stay') return 'details show ${shown.listingType}:${shown.id}';
      final desc = find.byKey(const Key('details-description'), skipOffstage: false);
      final label = find.byKey(const Key('from-main-description'), skipOffstage: false);
      if (desc.evaluate().isEmpty) return 'no description on the details';
      final text = tester.widget<Text>(desc).data ?? '';
      if (text.trim().isEmpty) return 'the description is empty';
      if (text != main.description) return 'the description is not the main listing\'s';
      if (label.evaluate().isEmpty) return 'no "From the main listing" label';
      if (find.descendant(of: label, matching: find.text('From the main listing')).evaluate().isEmpty) return 'label text differs';
      // Scroll so the label and the description below it are both in the screenshot (not under the app bar).
      await Scrollable.ensureVisible(tester.element(label), alignment: 0.25);
      await tester.pump(const Duration(seconds: 1));
      await shot('agta-stay-description');
      lastDetail = '${shown.title}: "${text.substring(0, text.length.clamp(0, 50))}…" labelled From the main listing (from ${main.title})';
      return null;
    });

    // ── 2. Linked listings: "Also listed under" switches between Mondelo's Eat, Go and Stay ─────────────
    await run('mondelos-details', 'Also listed under', () async {
      final eat = destRepo.listingsOf('Eat').where((d) => d.title == "Mondelo's Nature Park").firstOrNull;
      if (eat == null) return "Mondelo's Nature Park is not in Where to eat";
      await tester.pumpWidget(app(DestinationDetailsScreen(key: UniqueKey(), item: eat)));
      final chips = find.byKey(const Key('also-listed-under'));
      if (!await pumpUntil(tester, () => chips.evaluate().isNotEmpty, const Duration(seconds: 15))) return 'no "Also listed under"';
      final hasGo = find.byKey(const Key('also-listed-Go')).evaluate().isNotEmpty;
      final hasStay = find.byKey(const Key('also-listed-Stay')).evaluate().isNotEmpty;
      if (!hasGo || !hasStay) return 'chips: Go $hasGo, Stay $hasStay';
      await shot('mondelos-details-eat');
      lastDetail = 'Eat listing shows Go and Stay chips';
      return null;
    });

    // ── 3. The map: Mondelo's is ONE pin; its card has Go / Eat / Stay chips that switch the listing ─────────────
    await run('mondelos-map', 'one pin, three chips', () async {
      LocationService.testSource = FakeLocationSource((terminal[1] as num).toDouble(), (terminal[0] as num).toDouble());
      await tester.pumpWidget(app(MapPreviewScreen(key: UniqueKey())));
      final ready = await pumpUntil(tester, () {
        final h = MapPreviewScreen.debugHook;
        return h != null && h.mapReady && h.selectableIds.contains('mondelo-s-nature-park') &&
            h.selectableIds.any((id) => id.contains('mondelo-s-nature-park-eatery'));
      }, const Duration(seconds: 90));
      final h = MapPreviewScreen.debugHook;
      if (!ready || h == null) return 'map not ready (Mondelo\'s listings not loaded)';
      final pins = h.pinsNamed("Mondelo's Nature Park");
      if (pins != 1) return "$pins pins for Mondelo's Nature Park, want 1";
      if (!await h.openCard('mondelo-s-nature-park')) return "Mondelo's is not on the map";
      await tester.pump(const Duration(seconds: 2));
      final chips = h.linkedChips;
      if (chips.join(',') != 'Go,Eat,Stay') return 'card chips: $chips';
      final eatChip = find.byKey(const Key('map-linked-Eat'), skipOffstage: false);
      if (eatChip.evaluate().isEmpty) return 'no Eat chip on the card';
      tester.widget<ChoiceChip>(eatChip).onSelected!(true);
      final switched = await pumpUntil(tester, () => h.selectedListingType == 'Eat', const Duration(seconds: 10));
      await tester.pump(const Duration(seconds: 2));
      await shot('mondelos-map-eat');
      if (!switched) return 'the Eat chip did not switch the card (selected: ${h.selectedListingType})';
      if (h.pinsNamed("Mondelo's Nature Park") != 1) return 'switching added a pin';
      lastDetail = "1 pin; chips ${chips.join(' · ')}; Eat chip switched the card";
      return null;
    });

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 2));
    LocationService.testSource = null;
    FlutterError.onError = originalOnError;
    final failed = results.where((r) => !r.contains('|PASS|')).toList();
    expect(failed, isEmpty, reason: failed.join('\n'));
  }, timeout: const Timeout(Duration(minutes: 20)));
}
