import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'app.dart';
import 'core/preferences/user_preferences_notifier.dart';
import 'core/recent_searches/recent_search_store.dart';
import 'core/saved/saved_destinations_notifier.dart';
import 'core/services/offline_network.dart';
import 'core/services/voice_search_service.dart';
import 'core/theme/theme_notifier.dart';
import 'features/advisories/repositories/advisory_repository.dart';
import 'features/auth/repositories/auth_repository.dart';
import 'features/destinations/repositories/destination_repository.dart';
import 'features/notifications/repositories/notification_repository.dart';
import 'features/recommendations/repositories/recommendation_repository.dart';
import 'features/routes/repositories/route_repository.dart';
import 'features/routes/services/route_api_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  OfflineNetwork.preload();
  // Fire and forget: refresh the saved road network and parameters when the server is reachable.
  RouteApiService().syncNetwork();

  // Load persisted theme before the first frame
  final themeNotifier = ThemeNotifier();
  await themeNotifier.loadSavedTheme();

  // Load persisted saved destinations
  final savedNotifier = SavedDestinationsNotifier();
  await savedNotifier.loadSaved();

  // Load persisted user preferences (font size + language)
  final prefsNotifier = UserPreferencesNotifier();
  await prefsNotifier.load();

  // Load persisted recent searches (F17 — device-local, never on the backend)
  final recentSearchesStore = RecentSearchesStore();
  await recentSearchesStore.load();

  runApp(
    MultiProvider(
      providers: [
        // ── Theme ────────────────────────────────────────────────────────────
        ChangeNotifierProvider<ThemeNotifier>.value(value: themeNotifier),

        // ── Accessibility & Language preferences ──────────────────────────────
        ChangeNotifierProvider<UserPreferencesNotifier>.value(value: prefsNotifier),

        // ── Voice Search ──────────────────────────────────────────────────────
        ChangeNotifierProvider<VoiceSearchService>(create: (_) => VoiceSearchService()),

        // ── Saved Destinations ────────────────────────────────────────────────
        ChangeNotifierProvider<SavedDestinationsNotifier>.value(value: savedNotifier),

        // ── Recent Searches (F17) ───────────────────────────────────────────────
        ChangeNotifierProvider<RecentSearchesStore>.value(value: recentSearchesStore),

        // ── Notifications (F14) ──────────────────────────────────────────────────
        ChangeNotifierProvider(create: (_) => TouristNotificationRepository()),

        // ── Core repositories (the admin lives in the separate biliroute-admin-web app) ──
        ChangeNotifierProvider(create: (_) => TouristDestinationRepository()),
        ChangeNotifierProvider(create: (_) => TouristRouteRepository()),
        ChangeNotifierProvider(create: (_) => TouristAdvisoryRepository()),
        ChangeNotifierProvider(create: (_) => TouristRecommendationRepository()),

        // ── Authentication foundation ─────────────────────────────────────────
        ChangeNotifierProvider<AuthRepository>.value(value: AuthRepository.instance),
      ],
      child: const App(),
    ),
  );
}
