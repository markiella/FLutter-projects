import 'package:go_router/go_router.dart';

import '../../data/models/destination_model.dart';
import '../../features/auth/screens/login_screen.dart';
import '../../features/auth/screens/register_screen.dart';
import '../../features/auth/screens/email_verification_screen.dart';
import '../../features/auth/screens/forgot_password_screen.dart';
import '../../features/auth/screens/forgot_password_otp_screen.dart';
import '../../features/auth/screens/reset_password_screen.dart';
import '../../features/destinations/details/destination_details_screen.dart';
import '../../features/home/pages/category_list_page.dart';
import '../../features/home/pages/destinations_list_page.dart';
import '../../features/itinerary/edit/edit_itinerary_screen.dart';
import '../../features/itinerary/first_mile/getting_to_start_screen.dart';
import '../../features/itinerary/generating/generating_screen.dart';
import '../../features/notifications/screens/notification_inbox_screen.dart';
import '../../features/itinerary/input/plan_trip_screen.dart';
import '../../features/itinerary/result/itinerary_result_screen.dart';
import '../../features/itinerary/route_selection/route_selection_screen.dart';
import '../../features/map/map_preview_screen.dart';
import '../../features/map/route_destination_map_screen.dart';
import '../../features/onboarding/screens/onboarding_screen.dart';
import '../../features/onboarding/screens/welcome_screen.dart';
import '../../features/profile/edit_profile_screen.dart';
import '../../features/profile/saved_destinations_screen.dart';
import '../../navigation/main_navigation.dart';
import '../transitions/app_transitions.dart';
import '../transitions/transition_data.dart';
import '../transitions/transport_mode.dart';

/// Centralised navigation configuration for BiliRoute.
///
/// Route hierarchy:
///   /          → WelcomeScreen (onboarding)
///   /home      → MainNavigation (tab shell — tabs handle Plan/Map/Fare/Safety)
///   /route-selection → RouteSelectionScreen  (pushed over shell)
///   /generating      → GeneratingScreen      (pushed over shell)
///   /itinerary-result → ItineraryResultScreen (pushed over shell)
///   /edit-itinerary   → EditItineraryScreen   (pushed over shell)
///
/// All full-screen routes use [AppTransitions] for cinematic page transitions.
/// The [TransitionPayload] is passed via GoRouter `extra` to share the hero
/// image tag and destination metadata across the flow.
class AppRouter {
  AppRouter._(); // prevent instantiation

  // ── Route path constants ─────────────────────────────────────────────────
  static const String welcome            = '/';
  static const String home               = '/home';
  static const String login              = '/login';
  static const String register           = '/register';
  static const String emailVerification  = '/email-verification';
  static const String forgotPassword     = '/forgot-password';
  static const String forgotPasswordOtp  = '/forgot-password-otp';
  static const String resetPassword      = '/reset-password';
  static const String generating         = '/generating';
  static const String routeSelection     = '/route-selection';
  static const String itineraryResult    = '/itinerary-result';
  static const String editItinerary      = '/edit-itinerary';
  static const String categories         = '/categories';
  static const String destinations       = '/destinations';
  static const String destinationDetails = '/destination-details';
  static const String savedDestinations  = '/saved-destinations';
  static const String editProfile        = '/edit-profile';
  static const String routeMap           = '/route-map';
  static const String mapPreview         = '/map-preview';
  static const String planTrip           = '/plan-trip';
  static const String gettingToStart     = '/getting-to-start';
  static const String notifications      = '/notifications';

  // ── Default fallback payload (for direct navigation / deep links) ────────
  static TransitionPayload _payloadFromExtra(GoRouterState state) {
    final extra = state.extra;
    if (extra is TransitionPayload) return extra;
    // Fallback: derive from query params
    final dest = state.uri.queryParameters['destination'] ?? 'Sambawan Island';
    return TransitionPayload(
      destinationName: dest,
      heroTag:         'dest_image_${dest.toLowerCase().replaceAll(' ', '_')}',
      imageAsset:      null,
    );
  }

  /// Singleton router instance shared across the app.
  static final GoRouter router = GoRouter(
    initialLocation: welcome,
    debugLogDiagnostics: false,
    routes: [

      // ── Onboarding (3-page swipe flow) ─────────────────────────────────
      GoRoute(
        path: welcome,
        name: 'onboarding',
        pageBuilder: (context, state) => AppTransitions.fadeScale(
          state,
          const OnboardingScreen(),
        ),
      ),

      // ── Legacy single-page welcome (kept for reference) ──────────────────
      GoRoute(
        path: '/welcome-classic',
        name: 'welcome-classic',
        pageBuilder: (context, state) => AppTransitions.fadeScale(
          state,
          const WelcomeScreen(),
        ),
      ),

      // ── Auth screens ─────────────────────────────────────────────────────
      GoRoute(
        path: login,
        name: 'login',
        pageBuilder: (context, state) => AppTransitions.fadeScale(
          state,
          const LoginScreen(),
        ),
      ),

      GoRoute(
        path: register,
        name: 'register',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const RegisterScreen(),
        ),
      ),

      // ── Main shell (contains tab screens as IndexedStack) ────────────────
      GoRoute(
        path: home,
        name: 'home',
        pageBuilder: (context, state) => AppTransitions.fadeScale(
          state,
          const MainNavigation(),
          duration: const Duration(milliseconds: 560),
        ),
      ),

      // ── Route Selection (slide-up, destination image Hero active) ────────
      GoRoute(
        path: routeSelection,
        name: 'route-selection',
        pageBuilder: (context, state) {
          final payload = _payloadFromExtra(state);
          return AppTransitions.slideUp(
            state,
            RouteSelectionScreen(
              destination: payload.destinationName,
              payload:     payload,
            ),
          );
        },
      ),

      // ── Generating (collapse-in, continuing from route selection) ────────
      GoRoute(
        path:    generating,
        name:    'generating',
        pageBuilder: (context, state) {
          final payload = state.extra is TransitionPayload
              ? state.extra as TransitionPayload
              : null;
          return AppTransitions.collapseIn(
            state,
            GeneratingScreen(payload: payload),
          );
        },
      ),

      // ── Itinerary Result (cinematic dissolve reveal) ─────────────────────
      GoRoute(
        path:    itineraryResult,
        name:    'itinerary-result',
        pageBuilder: (context, state) {
          final payload = state.extra is TransitionPayload
              ? state.extra as TransitionPayload
              : null;
          return AppTransitions.dissolve(
            state,
            ItineraryResultScreen(payload: payload),
          );
        },
      ),

      GoRoute(
        path: editItinerary,
        name: 'edit-itinerary',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const EditItineraryScreen(),
        ),
      ),

      // ── MapPreviewScreen as full-screen overlay ──────────────────────────
      // `extra`, when a String, is a destination id to auto-select on load (e.g. Personal
      // Transpo jumping straight into that destination's real driving route) — null shows the
      // plain, nothing-selected map exactly as today.
      GoRoute(
        path: mapPreview,
        name: 'map-preview',
        pageBuilder: (context, state) => AppTransitions.fadeScale(
          state,
          MapPreviewScreen(initialDestinationId: state.extra as String?),
        ),
      ),

      // ── PlanTripScreen pushed standalone (not the tab) — reached from a destination's "how are
      // you traveling?" choice (`startNavigationFlow`). `extra`, when a DestinationItem, pre-fills
      // the destination and locks the mode to Commute (Personal Transpo short-circuits straight to
      // the map before ever reaching here — see `startNavigationFlow`), so this screen only needs
      // to collect starting point, date, and ranking preference.
      GoRoute(
        path: planTrip,
        name: 'plan-trip',
        pageBuilder: (context, state) {
          final dest = state.extra is DestinationItem ? state.extra as DestinationItem : null;
          return AppTransitions.slideUp(
            state,
            PlanTripScreen(
              initialDestination: dest,
              initialMode: dest != null ? TransportMode.commute : null,
            ),
          );
        },
      ),

      // ── Getting to the starting point (F8) — walk/sikad-sikad/motorcycle picker, only reached
      // when the starting point was GPS-resolved (see PlanTripScreen._onProceed).
      GoRoute(
        path: gettingToStart,
        name: 'getting-to-start',
        pageBuilder: (context, state) {
          final args = state.extra as GettingToStartArgs;
          return AppTransitions.slideUp(
            state,
            GettingToStartScreen(
              payload: args.payload,
              userLatLng: args.userLatLng,
              startLatLng: args.startLatLng,
              startName: args.startName,
            ),
          );
        },
      ),

      // ── Notifications inbox (F14) ─────────────────────────────────────────
      GoRoute(
        path: notifications,
        name: 'notifications',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const NotificationInboxScreen(),
        ),
      ),

      // ── Destination map for the itinerary result (origin/destination text, no route line)
      GoRoute(
        path: routeMap,
        name: 'route-map',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          RouteDestinationMapScreen(args: state.extra as RouteMapArgs?),
        ),
      ),

      // ── Browse pages pushed over the tab shell ──────────────────────────
      GoRoute(
        path:    categories,
        name:    'categories',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const CategoryListPage(),
        ),
      ),
      GoRoute(
        path:    destinations,
        name:    'destinations',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          DestinationsListPage(category: state.extra as String?),
        ),
      ),

      // ── Destination Details (hero slide-up from card) ────────────────────
      GoRoute(
        path:    destinationDetails,
        name:    'destination-details',
        pageBuilder: (context, state) {
          final item = state.extra as DestinationItem;
          return AppTransitions.slideUp(state, DestinationDetailsScreen(item: item));
        },
      ),

      // ── Saved Destinations ────────────────────────────────────────────────
      GoRoute(
        path:    savedDestinations,
        name:    'saved-destinations',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const SavedDestinationsScreen(),
        ),
      ),

      // ── Edit Profile ───────────────────────────────────────────────────────
      GoRoute(
        path:    editProfile,
        name:    'edit-profile',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const EditProfileScreen(),
        ),
      ),

      // ── Email Verification (after registration) ───────────────────────────
      GoRoute(
        path:    emailVerification,
        name:    'email-verification',
        pageBuilder: (context, state) {
          final email = state.extra is String
              ? state.extra as String
              : '';
          return AppTransitions.slideUp(
            state,
            EmailVerificationScreen(email: email),
          );
        },
      ),

      // ── Forgot Password — Step 1: Email entry ────────────────────────────
      GoRoute(
        path:    forgotPassword,
        name:    'forgot-password',
        pageBuilder: (context, state) => AppTransitions.slideUp(
          state,
          const ForgotPasswordScreen(),
        ),
      ),

      // ── Forgot Password — Step 2: OTP ────────────────────────────────────
      GoRoute(
        path:    forgotPasswordOtp,
        name:    'forgot-password-otp',
        pageBuilder: (context, state) {
          final email = state.extra is String
              ? state.extra as String
              : '';
          return AppTransitions.slideUp(
            state,
            ForgotPasswordOtpScreen(email: email),
          );
        },
      ),

      // ── Forgot Password — Step 3: Reset ─────────────────────────────────
      GoRoute(
        path:    resetPassword,
        name:    'reset-password',
        pageBuilder: (context, state) {
          final email = state.extra is String
              ? state.extra as String
              : '';
          return AppTransitions.slideUp(
            state,
            ResetPasswordScreen(email: email),
          );
        },
      ),
    ],
  );
}
