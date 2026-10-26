/// Centralised asset path registry for BiliRoute.
///
/// To swap any image, update only this file — all references update instantly.
class AppAssets {
  // ── Lottie animations ──────────────────────────────────────────────────────
  static const String travelLottie = 'assets/animations/travel.json';
  static const String mapLottie    = 'assets/animations/map_loading.json';
  static const String welcomeLottie    = 'assets/animations/welcome.json';
  static const String thinkingLottie    = 'assets/animations/thinking.json';
  static const String planningLottie    = 'assets/animations/planning.json';
  static const String emptyLottie       = 'assets/animations/empty box 2 by partho.json';
  static const String notificationLottie = 'assets/animations/Notification01.json';
  static const String noResultLottie     = 'assets/animations/no result found.json';
  static const String serviceLottie      = 'assets/animations/Service.json';
  static const String introVideo        = 'assets/animations/biliroute_intro.mov';
  // Animated WebP (not video) — Flutter's Image widget decodes/loops it natively with real alpha
  // transparency, which video_player cannot reliably composite on mobile. See AppLogoLoop's doc
  // comment for why this isn't a .webm like the web apps use for the same asset.
  static const String logoLoop          = 'assets/animations/Biliroute_LogoLoop.webp';

  // ── Onboarding images ──────────────────────────────────────────────────────
  /// Screen 1 — Welcome: Biliran beach scene.
  /// Replace with your real photo when ready.
  static const String onboarding1 = 'assets/images/onboarding_1.jpg';

  /// Screen 2 — Challenge: Travel difficulties scene.
  /// Replace with your real photo when ready.
  static const String onboarding2 = 'assets/images/onboarding_2.jpg';

  /// Screen 3 — Solution: Sambawan Island aerial.
  /// Replace with your real photo when ready.
  static const String onboarding3 = 'assets/images/onboarding_3.jpg';
}
