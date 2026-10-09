import 'package:flutter/material.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart';
import 'package:provider/provider.dart';

import 'admin/data/repositories/admin_auth_repository.dart';
import 'admin/data/repositories/advisory_repository.dart';
import 'admin/data/repositories/destination_repository.dart';
import 'admin/data/repositories/field_survey_repository.dart';
import 'admin/data/repositories/gallery_repository.dart';
import 'admin/data/repositories/provider_repository.dart';
import 'admin/data/repositories/recommendation_settings_repository.dart';
import 'admin/data/repositories/route_repository.dart';
import 'admin/data/repositories/schedule_repository.dart';
import 'admin/data/repositories/user_repository.dart';
import 'app.dart';
import 'core/network/mapbox_config.dart';
import 'core/preferences/user_preferences_notifier.dart';
import 'core/recent_searches/recent_search_store.dart';
import 'core/saved/saved_destinations_notifier.dart';
import 'core/services/voice_search_service.dart';
import 'core/theme/theme_notifier.dart';
import 'features/advisories/repositories/advisory_repository.dart';
import 'features/auth/repositories/auth_repository.dart';
import 'features/destinations/repositories/destination_repository.dart';
import 'features/notifications/repositories/notification_repository.dart';
import 'features/recommendations/repositories/recommendation_repository.dart';
import 'features/routes/repositories/route_repository.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Same public Mapbox token already used for Directions (lib/core/network/mapbox_config.dart) — now
  // also powers map tile rendering via mapbox_maps_flutter. Must be set before any MapWidget mounts.
  if (MapboxConfig.isConfigured) {
    MapboxOptions.setAccessToken(MapboxConfig.accessToken);
  }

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

        // ── Core repositories (tourist app + admin portal) ───────────────────
        ChangeNotifierProvider(create: (_) => TouristDestinationRepository()),
        ChangeNotifierProvider(create: (_) => TouristRouteRepository()),
        ChangeNotifierProvider(create: (_) => TouristAdvisoryRepository()),
        ChangeNotifierProvider(create: (_) => TouristRecommendationRepository()),
        ChangeNotifierProvider(create: (_) => DestinationRepository()),
        ChangeNotifierProvider(create: (_) => RouteRepository()),
        ChangeNotifierProvider(create: (_) => ProviderRepository()),
        ChangeNotifierProvider(create: (_) => AdvisoryRepository()),
        ChangeNotifierProvider(create: (_) => ScheduleRepository()),
        ChangeNotifierProvider(create: (_) => GalleryRepository()),

        // ── Research & Intelligence repositories ────────────────────────────
        ChangeNotifierProvider(create: (_) => FieldSurveyRepository()),
        ChangeNotifierProvider(create: (_) => RecommendationSettingsRepository()),

        // ── User management ─────────────────────────────────────────────────
        ChangeNotifierProvider(create: (_) => UserRepository()),

        // ── Authentication foundation ─────────────────────────────────────────
        ChangeNotifierProvider<AuthRepository>.value(value: AuthRepository.instance),

        // ── Admin authentication ─────────────────────────────────────────────
        ChangeNotifierProvider(create: (_) => AdminAuthRepository()),
      ],
      child: const App(),
    ),
  );
}
