import 'package:dio/dio.dart' show Options;
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/core/saved/saved_destinations_notifier.dart';
import 'package:mobile_tourism_ai_app/data/models/destination_model.dart';
import 'package:mobile_tourism_ai_app/features/auth/repositories/auth_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/details/destination_details_screen.dart';
import 'package:mobile_tourism_ai_app/features/destinations/details/listing_content.dart';
import 'package:mobile_tourism_ai_app/features/destinations/repositories/destination_repository.dart';
import 'package:mobile_tourism_ai_app/features/destinations/services/destination_api_service.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';

class _Api extends ApiClient {
  _Api(this.byType);
  final Map<String, List<Map<String, dynamic>>> byType;

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters, Options? options}) async {
    if (path == '/destinations') return byType[queryParameters?['listingType'] ?? 'Go'] ?? const [];
    throw Exception('not in this test');
  }
}

Map<String, dynamic> _listing(String type, String slug, {String description = '', List<String> todo = const [],
        List<String> bring = const [], List<String> safety = const [], List<String> related = const []}) =>
    {
      '_id': 'id-$slug',
      'slug': slug,
      'name': "Mondelo's Nature Park",
      'listingType': type,
      'category': type == 'Go' ? 'Highland Views' : (type == 'Eat' ? 'Restaurant' : 'Lodge'),
      'location': {'municipality': 'Kawayan'},
      'geoJson': {'type': 'Point', 'coordinates': [124.36, 11.68]},
      'description': description,
      'content': {'thingsToDo': todo, 'whatToBring': bring, 'safetyReminders': safety},
      'relatedListingIds': related,
    };

final _data = {
  'Go': [
    _listing('Go', 'mondelo', description: 'A green hilltop park with island views.', todo: ['Photo spots'],
        bring: ['Camera'], safety: ['Mind the edges'], related: ['id-mondelo-eat', 'id-mondelo-stay']),
  ],
  'Eat': [
    // Its own description; lists empty (borrowed from Go).
    _listing('Eat', 'mondelo-eat', description: 'The park restaurant.', related: ['id-mondelo', 'id-mondelo-stay']),
  ],
  'Stay': [
    // Nothing of its own except one list.
    _listing('Stay', 'mondelo-stay', bring: ['Valid ID'], related: ['id-mondelo', 'id-mondelo-eat']),
  ],
};

Future<TouristDestinationRepository> _repo() async {
  final repo = TouristDestinationRepository(apiService: DestinationApiService(apiClient: _Api(_data)));
  await repo.fetchAllListings();
  return repo;
}

Future<void> _pumpDetails(WidgetTester tester, TouristDestinationRepository repo, DestinationItem item) async {
  // The default test window (800 × 600): the About section is built, the map further down (a platform view) is not.
  // The window size is not changed: flutter_screenutil reacts to a size reset after the tree is gone.
  final orig = FlutterError.onError;
  FlutterError.onError = (d) {
    final text = d.exceptionAsString();
    if (text.contains('overflowed')) return;
    orig?.call(d);
  };
  addTearDown(() => FlutterError.onError = orig);
  // Nothing here navigates, so the screen is hosted directly (no router, nothing above it to replace it).
  final screen = DestinationDetailsScreen(item: item);
  await tester.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider<TouristDestinationRepository>.value(value: repo),
      ChangeNotifierProvider(create: (_) => SavedDestinationsNotifier()),
      ChangeNotifierProvider<AuthRepository>.value(value: AuthRepository.instance),
    ],
    child: ScreenUtilInit(
      designSize: const Size(390, 844),
      builder: (_, _) => MaterialApp(
        home: screen,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
      ),
    ),
  ));
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

String _description(WidgetTester tester) => tester.widget<Text>(find.byKey(const Key('details-description'), skipOffstage: false)).data!;

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    DestinationDetailsScreen.showMiniMap = false; // a native map view cannot exist in a widget test
  });
  tearDown(() => DestinationDetailsScreen.showMiniMap = true);

  test('resolve: an empty Eat/Stay field comes from the Go listing; own content and Go listings never borrow', () async {
    final repo = await _repo();
    final go = repo.findById('mondelo')!, eat = repo.findById('mondelo-eat')!, stay = repo.findById('mondelo-stay')!;

    final s = ListingContent.resolve(stay, repo.relatedOf(stay));
    expect(s.description, 'A green hilltop park with island views.');
    expect(s.thingsToDo, ['Photo spots']);
    expect(s.whatToBring, ['Valid ID']); // its own list stays
    expect(s.borrowed, {'description', 'thingsToDo', 'safetyReminders'});

    final e = ListingContent.resolve(eat, repo.relatedOf(eat));
    expect(e.description, 'The park restaurant.');
    expect(e.borrowed, {'thingsToDo', 'whatToBring', 'safetyReminders'});

    final g = ListingContent.resolve(go, repo.relatedOf(go));
    expect(g.borrowed, isEmpty);
  });

  test('a listing with no linked listing shows only its own (empty) content', () {
    final lone = DestinationItem.fromJson(_listing('Stay', 'lone'));
    final c = ListingContent.resolve(lone, const []);
    expect(c.description, '');
    expect(c.borrowed, isEmpty);
  });

  testWidgets('Stay details show the Go description with "From the main listing"', (tester) async {
    final repo = await _repo();
    await _pumpDetails(tester, repo, repo.findById('mondelo-stay')!);
    expect(_description(tester), 'A green hilltop park with island views.');
    expect(find.byKey(const Key('from-main-description'), skipOffstage: false), findsOneWidget);
    expect(find.text('From the main listing', skipOffstage: false), findsWidgets);
  });

  testWidgets('Eat details keep their own description: no label on it', (tester) async {
    final repo = await _repo();
    await _pumpDetails(tester, repo, repo.findById('mondelo-eat')!);
    expect(_description(tester), 'The park restaurant.');
    expect(find.byKey(const Key('from-main-description'), skipOffstage: false), findsNothing);
  });

  testWidgets('the Go listing never shows the label', (tester) async {
    final repo = await _repo();
    await _pumpDetails(tester, repo, repo.findById('mondelo')!);
    expect(_description(tester), 'A green hilltop park with island views.');
    expect(find.text('From the main listing', skipOffstage: false), findsNothing);
  });
}
