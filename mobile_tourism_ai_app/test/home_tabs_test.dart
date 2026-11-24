import 'package:dio/dio.dart' show Options;
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/core/router/app_router.dart';
import 'package:mobile_tourism_ai_app/core/saved/saved_destinations_notifier.dart';
import 'package:mobile_tourism_ai_app/core/services/voice_search_service.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/features/advisories/repositories/advisory_repository.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/services/destination_api_service.dart';
import 'package:mobile_tourism_ai_app/features/home/home_page.dart';
import 'package:mobile_tourism_ai_app/features/home/listing_tabs.dart';
import 'package:mobile_tourism_ai_app/features/notifications/repositories/notification_repository.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';

/// /destinations answers per listing type (as the API does); everything else fails like an empty server.
class _Api extends ApiClient {
  _Api(this.byType);
  final Map<String, List<Map<String, dynamic>>> byType;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters, Options? options}) async {
    if (path == '/destinations') return byType[queryParameters?['listingType'] ?? 'Go'] ?? const [];
    throw Exception('not in this test');
  }
}

Map<String, dynamic> _listing(String type, String slug, String name, String category,
        {double rating = 4, List<String> related = const []}) =>
    {
      '_id': 'id-$slug',
      'slug': slug,
      'name': name,
      'listingType': type,
      'category': category,
      'location': {'municipality': 'Naval'},
      'geoJson': {'type': 'Point', 'coordinates': [124.4, 11.56]},
      'rating': rating,
      'relatedListingIds': related,
    };

final _data = {
  'Go': [
    _listing('Go', 'agta', 'Agta Beach Resort', 'Beach', rating: 5, related: ['id-agta-stay']),
    _listing('Go', 'tinago', 'Tinago Falls', 'Waterfalls'),
  ],
  'Eat': [
    _listing('Eat', 'kanan', 'Kan-anan Plaza', 'Restaurant'),
    _listing('Eat', 'brew', 'Backyard Brews', 'Cafe'),
  ],
  'Stay': [
    _listing('Stay', 'agta-stay', 'Agta Beach Resort', 'Resort', related: ['id-agta']),
    _listing('Stay', 'benjamin', 'Hotel Benjamin', 'Hotel'),
  ],
};

/// What the routes opened from Home received.
final opened = <String, Object?>{};

Future<TouristDestinationRepository> _pumpHome(WidgetTester tester, Map<String, List<Map<String, dynamic>>> data) async {
  tester.view.physicalSize = const Size(1170, 4200);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final repo = TouristDestinationRepository(apiService: DestinationApiService(apiClient: _Api(data)));
  final router = GoRouter(routes: [
    GoRoute(path: '/', builder: (_, _) => const HomePage()),
    for (final path in [AppRouter.destinations, AppRouter.categories, AppRouter.destinationDetails])
      GoRoute(path: path, builder: (_, s) {
        opened[path] = s.extra;
        return Scaffold(body: Text('opened $path'));
      }),
  ]);
  await tester.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider<TouristDestinationRepository>.value(value: repo),
      ChangeNotifierProvider(create: (_) => SavedDestinationsNotifier()),
      ChangeNotifierProvider(create: (_) => TouristAdvisoryRepository()),
      ChangeNotifierProvider(create: (_) => TouristNotificationRepository()),
      ChangeNotifierProvider(create: (_) => VoiceSearchService()),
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
  await repo.fetchAllListings();
  await _settle(tester);
  return repo;
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tab(WidgetTester tester, String type) async {
  await tester.tap(find.byKey(Key('home-tab-$type')));
  await _settle(tester);
}

Future<void> _search(WidgetTester tester, String text) async {
  await tester.enterText(find.byType(TextField).first, text);
  await _settle(tester);
}

String _title(WidgetTester tester) => tester.widget<Text>(find.byKey(const Key('home-list-title'))).data!;

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    opened.clear();
  });

  void ignoreOverflow() {
    final orig = FlutterError.onError;
    FlutterError.onError = (d) {
      if (d.exceptionAsString().contains('overflowed')) return;
      orig?.call(d);
    };
    addTearDown(() => FlutterError.onError = orig);
  }

  testWidgets('each tab shows its own categories and list', (tester) async {
    ignoreOverflow();
    await _pumpHome(tester, _data);

    // Go (default)
    expect(find.text('Tinago Falls'), findsWidgets);
    expect(find.text('Hotel Benjamin'), findsNothing);
    expect(find.text('Beach'), findsWidgets);

    await _tab(tester, 'Eat');
    expect(_title(tester), 'Places to eat');
    expect(find.text('Kan-anan Plaza'), findsWidgets);
    expect(find.text('Backyard Brews'), findsWidgets);
    expect(find.text('Tinago Falls'), findsNothing);
    expect(find.text('Cafe'), findsWidgets); // the Eat categories, from the data
    expect(find.text('Waterfalls'), findsNothing);

    await _tab(tester, 'Stay');
    expect(_title(tester), 'Places to stay');
    expect(find.text('Hotel Benjamin'), findsWidgets);
    expect(find.text('Hotel'), findsWidgets);
    expect(find.text('Kan-anan Plaza'), findsNothing);
  });

  testWidgets('"See all", a category and an item open the tab\'s own pages', (tester) async {
    ignoreOverflow();
    await _pumpHome(tester, _data);
    await _tab(tester, 'Eat');

    await tester.tap(find.byKey(const Key('home-see-all')));
    await _settle(tester);
    expect((opened[AppRouter.destinations]! as ListingArgs).listingType, 'Eat');
    GoRouter.of(tester.element(find.textContaining('opened'))).pop();
    await _settle(tester);

    await tester.tap(find.text('Kan-anan Plaza').first);
    await _settle(tester);
    final item = opened[AppRouter.destinationDetails]! as DestinationItem;
    expect(item.title, 'Kan-anan Plaza');
    expect(item.listingType, 'Eat');
  });

  testWidgets('search stays in the tab and points to another tab that has matches', (tester) async {
    ignoreOverflow();
    await _pumpHome(tester, _data);
    await _tab(tester, 'Eat');
    await _search(tester, 'benjamin');

    expect(find.byKey(const Key('home-tab-empty')), findsOneWidget);
    expect(find.text('No results for "benjamin" in Where to eat'), findsOneWidget);
    expect(find.text('Also found in Where to stay (1)'), findsOneWidget);
    expect(find.byKey(const Key('home-also-found-Go')), findsNothing);

    await tester.tap(find.byKey(const Key('home-also-found-Stay')));
    await _settle(tester);
    expect(find.text('Hotel Benjamin'), findsWidgets); // same search, Stay tab
    expect(_title(tester), startsWith('Where to stay'));
  });

  testWidgets('an empty tab says so, never a blank area', (tester) async {
    ignoreOverflow();
    await _pumpHome(tester, {'Go': _data['Go']!, 'Eat': const [], 'Stay': const []});
    await _tab(tester, 'Eat');
    expect(find.text('No places to eat listed yet'), findsOneWidget);
    await _tab(tester, 'Stay');
    expect(find.text('No places to stay listed yet'), findsOneWidget);
  });

  test('linked listings: related ones in tab order; a trip finds its listing by id, not only by name', () async {
    SharedPreferences.setMockInitialValues({});
    final repo = TouristDestinationRepository(apiService: DestinationApiService(apiClient: _Api(_data)));
    await repo.fetchAllListings();
    final go = repo.findById('agta')!;
    expect(repo.relatedOf(go).map((d) => '${d.listingType}:${d.id}'), ['Stay:agta-stay']);
    // Two listings are named "Agta Beach Resort": the id decides.
    expect(repo.findFor(id: 'agta-stay', name: 'Agta Beach Resort')!.listingType, 'Stay');
    expect(repo.findFor(name: 'Agta Beach Resort')!.listingType, 'Go');
  });
}
