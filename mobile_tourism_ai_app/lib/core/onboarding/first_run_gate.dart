import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Tracks whether the intro video + onboarding carousel have already been shown once.
///
/// In debug builds this always reports "not seen yet" — the point of a splash/onboarding
/// flow is to keep tweaking it, and nobody wants to clear app data every `flutter run` just
/// to preview it again. In release builds it's a genuine once-ever flag persisted via
/// SharedPreferences, checked at startup by [AppRouter]'s initial gate.
class FirstRunGate {
  FirstRunGate._();

  static const _prefsKey = 'biliroute_has_seen_intro';

  /// True once the first-run flow (intro video + onboarding carousel) should be skipped.
  static Future<bool> hasSeenIntro() async {
    if (kDebugMode) return false;
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_prefsKey) ?? false;
  }

  /// Call once the user finishes or skips the onboarding carousel.
  static Future<void> markSeen() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefsKey, true);
  }
}
