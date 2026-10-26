import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/router/app_router.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/fade_slide.dart';
import '../../../widgets/search/voice_search_bar.dart';
import '../../notifications/repositories/notification_repository.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Hero image data — add/remove entries here to configure the slideshow
// ─────────────────────────────────────────────────────────────────────────────

class _HeroImage {
  const _HeroImage({required this.asset, required this.label});
  final String asset;
  final String label;
}

const _heroImages = <_HeroImage>[
  _HeroImage(asset: 'assets/images/sambawan.jpg',   label: 'Sambawan Island'),
  _HeroImage(asset: 'assets/images/higatangan.jpg', label: 'Higatangan Island'),
  _HeroImage(asset: 'assets/images/ulan-ulan.jpg',  label: 'Ulan-Ulan Falls'),
  _HeroImage(asset: 'assets/images/agta.JPG',       label: 'Agta Beach'),
  _HeroImage(asset: 'assets/images/dalutan.jpg',    label: 'Dalutan Island'),
  _HeroImage(asset: 'assets/images/kasabangan.jpg', label: 'Mainit Hot Spring'),
];

// ─────────────────────────────────────────────────────────────────────────────
// CinematicHeader — Ken Burns crossfade hero image slideshow
//
// Animation architecture:
//   • _displayTimer   — fires every 5 s to trigger the next transition
//   • _fadeCtrl       — 1200 ms AnimationController for crossfade opacity
//   • _zoomCtrl       — 6200 ms AnimationController for Ken Burns scale
//     (starts with each new image, drives scale 1.00 → 1.08)
//   • _currentIndex / _nextIndex track which images are visible
//
// Pre-loading: precacheImage() is called in initState for all assets so that
// there is no flicker when the first crossfade happens.
// ─────────────────────────────────────────────────────────────────────────────

class CinematicHeader extends StatefulWidget {
  const CinematicHeader({super.key, this.onQueryChanged, this.height, this.collapse = 0});

  /// Current height while the pinned header shrinks on scroll; null = full [heroH].
  final double? height;

  /// 0 = fully expanded, 1 = fully collapsed (greeting hidden, one-line title). The header never
  /// scrolls away — it only shrinks to this compact bar, keeping the title, bell and search.
  final double collapse;

  /// Callback invoked whenever the search query changes (typed or voice).
  /// Plugs directly into the parent's existing destination filter pipeline.
  final ValueChanged<String>? onQueryChanged;

  /// Height of the hero area — same as the old AnimatedHeader.
  static double get heroH => 310.0;

  /// Height of the collapsed (pinned) bar: status bar + title/bell row + search bar.
  static double collapsedHeight(double statusBarH) => statusBarH + 12.h + 46.r + 10.h + 58.h + 12.h;

  @override
  State<CinematicHeader> createState() => _CinematicHeaderState();
}

class _CinematicHeaderState extends State<CinematicHeader>
    with TickerProviderStateMixin {
  // Animation controllers
  late AnimationController _fadeCtrl;
  late AnimationController _zoomCtrl;

  // Derived animations
  late Animation<double> _fadeAnim; // 0 → 1 (incoming fades in)
  late Animation<double> _zoomAnim; // 1.00 → 1.06 — subtle Ken Burns

  // Image indices
  int _currentIndex = 0;
  int _nextIndex    = 1;

  // Display timer
  Timer? _displayTimer;

  static const _displayDuration    = Duration(seconds: 5);
  static const _fadeDuration        = Duration(milliseconds: 1200);
  static const _kenBurnsDuration    = Duration(milliseconds: 6200);

  @override
  void initState() {
    super.initState();

    _fadeCtrl = AnimationController(vsync: this, duration: _fadeDuration);
    _zoomCtrl = AnimationController(vsync: this, duration: _kenBurnsDuration);

    _fadeAnim = CurvedAnimation(parent: _fadeCtrl, curve: Curves.easeInOut);
    _zoomAnim = Tween<double>(begin: 1.00, end: 1.06)
        .animate(CurvedAnimation(parent: _zoomCtrl, curve: Curves.easeInOut));

    // Start the zoom for the first image immediately
    _zoomCtrl.forward();

    // Schedule first transition after the display duration
    _scheduleNext();

    // F14 — refresh the unread badge once when the header first mounts (Home load).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<TouristNotificationRepository>().refreshUnreadCount();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Pre-cache all hero images to prevent flicker
    for (final img in _heroImages) {
      precacheImage(AssetImage(img.asset), context);
    }
  }

  @override
  void dispose() {
    _displayTimer?.cancel();
    _fadeCtrl.dispose();
    _zoomCtrl.dispose();
    super.dispose();
  }

  void _scheduleNext() {
    _displayTimer?.cancel();
    _displayTimer = Timer(_displayDuration, _beginTransition);
  }

  Future<void> _beginTransition() async {
    if (!mounted) return;

    // Start Ken Burns on the incoming image simultaneously with the fade
    _zoomCtrl
      ..reset()
      ..forward();

    // Cross-fade: 1.0 means incoming image is fully visible
    await _fadeCtrl.forward();
    if (!mounted) return;

    // Transition complete — swap indices, reset fade, schedule next
    setState(() {
      _currentIndex = _nextIndex;
      _nextIndex    = (_nextIndex + 1) % _heroImages.length;
    });
    _fadeCtrl.reset();
  }

  @override
  Widget build(BuildContext context) {
    final heroH = CinematicHeader.heroH;
    final l10n  = AppLocalizations.of(context);
    // Home wraps this in `MediaQuery.removePadding(removeTop: true)`, so the usual SafeArea
    // inset reads as 0 here — read the real status-bar height straight from the view instead so
    // the greeting and bell sit below the Android system bar, not under it.
    final statusBarH = MediaQueryData.fromView(View.of(context)).padding.top;

    final t = widget.collapse.clamp(0.0, 1.0);
    return SizedBox(
      height: widget.height ?? heroH.h,
      // ClipRect prevents the Ken Burns scale transform from painting
      // outside the fixed hero bounds — no overlap with Travel Advisory.
      child: ClipRect(
        child: Stack(
          fit: StackFit.expand,
          children: [

            // ── Current image with Ken Burns zoom ──────────────────────────
            _KenBurnsImage(
              asset:    _heroImages[_currentIndex].asset,
              zoomAnim: _zoomAnim,
            ),

            // ── Incoming image cross-fading in ────────────────────────────
            AnimatedBuilder(
              animation: _fadeAnim,
              builder: (_, child) => Opacity(
                opacity: _fadeAnim.value,
                child:   child,
              ),
              child: _KenBurnsImage(
                asset:    _heroImages[_nextIndex].asset,
                zoomAnim: _zoomAnim,
              ),
            ),

            // ── Dark overlay: readability for text ────────────────────────
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin:  Alignment.topCenter,
                  end:    Alignment.bottomCenter,
                  colors: [
                    Color(0x33000000),
                    Colors.transparent,
                    Color(0x44000000),
                    Color(0x66000000),
                  ],
                  stops: [0.0, 0.35, 0.72, 1.0],
                ),
              ),
            ),

            // ── Greeting + heading ────────────────────────────────────────
            Positioned(
              top:   statusBarH + 12.h,
              left:  20.w,
              right: 20.w,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Greeting fades out and takes no room once the header is collapsing.
                        if (t < 0.6) ...[
                          Opacity(
                            opacity: (1 - t / 0.6).clamp(0.0, 1.0),
                            child: FadeSlide(
                              child: Row(children: [
                                Text(
                                  l10n?.homeHeroGreeting ?? 'Welcome to Biliran',
                                  style: TextStyle(
                                    fontSize:   12.5.sp,
                                    fontWeight: FontWeight.w600,
                                    color:      Colors.white,
                                  ),
                                ),
                                SizedBox(width: 4.w),
                                const Text('👋',
                                    style: TextStyle(fontSize: 13)),
                              ]),
                            ),
                          ),
                          SizedBox(height: 6.h),
                        ],
                        FadeSlide(
                          delay: 60.ms,
                          child: Text(
                            t > 0.5
                                ? (l10n?.homeHeroTitle ?? 'Travel smarter\nacross Biliran').replaceAll('\n', ' ')
                                : (l10n?.homeHeroTitle ?? 'Travel smarter\nacross Biliran'),
                            maxLines: t > 0.5 ? 1 : 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize:   (24 - 8 * t).sp,
                              fontWeight: FontWeight.w800,
                              color:      Colors.white,
                              height:     1.22,
                              shadows: const [
                                Shadow(
                                  color:  Color(0x88000000),
                                  offset: Offset(0, 2),
                                  blurRadius: 8,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  SizedBox(width: 12.w),
                  // Bell notification button (F14)
                  GestureDetector(
                    onTap: () async {
                      await context.push(AppRouter.notifications);
                      if (context.mounted) {
                        context.read<TouristNotificationRepository>().refreshUnreadCount();
                      }
                    },
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(15.r),
                      child: BackdropFilter(
                        filter: ui.ImageFilter.blur(sigmaX: 12, sigmaY: 12),
                        child: Container(
                          width:  46.r,
                          height: 46.r,
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.topLeft,
                              end:   Alignment.bottomRight,
                              colors: [
                                Colors.white.withValues(alpha: 0.34),
                                Colors.white.withValues(alpha: 0.14),
                              ],
                            ),
                            borderRadius: BorderRadius.circular(15.r),
                            border: Border.all(
                              color: Colors.white.withValues(alpha: 0.45),
                              width: 1.2,
                            ),
                          ),
                          child: Stack(
                            children: [
                              Center(
                                child: Icon(
                                  Icons.notifications_none_rounded,
                                  color: Colors.white,
                                  size:  22.sp,
                                ),
                              ),
                              if (context.watch<TouristNotificationRepository>().unreadCount > 0)
                                Positioned(
                                  top:   9.h,
                                  right: 10.w,
                                  child: Container(
                                    width:  8.r,
                                    height: 8.r,
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFEF4444),
                                      shape: BoxShape.circle,
                                      border: Border.all(color: Colors.white.withValues(alpha: 0.9), width: 1),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  )
                      .animate(delay: 200.ms)
                      .fade(duration: 400.ms)
                      .scale(begin: const Offset(0.88, 0.88)),
                ],
              ),
            ),

              // ── Search bar (floats at bottom of hero) ──────────────────────
            Positioned(
              bottom: 12.h,
              left:   16.w,
              right:  16.w,
              child: FadeSlide(
                delay: 130.ms,
                child: VoiceSearchBar(
                  hintText:       AppLocalizations.of(context)?.searchHint ??
                                  'Find routes, providers, destinations...',
                  onQueryChanged: widget.onQueryChanged ?? (_) {},
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Pinned header delegate — the header shrinks to a compact bar on scroll but never leaves
// ─────────────────────────────────────────────────────────────────────────────

class CinematicHeaderDelegate extends SliverPersistentHeaderDelegate {
  CinematicHeaderDelegate({required this.statusBarH, this.onQueryChanged});

  final double statusBarH;
  final ValueChanged<String>? onQueryChanged;

  @override
  double get maxExtent => CinematicHeader.heroH.h;

  @override
  double get minExtent => CinematicHeader.collapsedHeight(statusBarH);

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    final range = (maxExtent - minExtent).clamp(1.0, double.infinity);
    final t = (shrinkOffset / range).clamp(0.0, 1.0);
    return CinematicHeader(
      height: (maxExtent - shrinkOffset).clamp(minExtent, maxExtent),
      collapse: t,
      onQueryChanged: onQueryChanged,
    );
  }

  @override
  bool shouldRebuild(covariant CinematicHeaderDelegate old) =>
      old.statusBarH != statusBarH || old.onQueryChanged != onQueryChanged;
}

// ─────────────────────────────────────────────────────────────────────────────
// _KenBurnsImage — single image with Ken Burns zoom animation
// ─────────────────────────────────────────────────────────────────────────────

class _KenBurnsImage extends StatelessWidget {
  const _KenBurnsImage({
    required this.asset,
    required this.zoomAnim,
  });

  final String            asset;
  final Animation<double> zoomAnim;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: zoomAnim,
      builder: (_, child) => Transform.scale(
        scale: zoomAnim.value,
        child: child,
      ),
      child: Image.asset(
        asset,
        fit:          BoxFit.cover,
        width:        double.infinity,
        height:       double.infinity,
        errorBuilder: (_, e, s) => Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin:  Alignment.topLeft,
              end:    Alignment.bottomRight,
              colors: [Color(0xFF0A2E73), Color(0xFF1458D4)],
            ),
          ),
        ),
      ),
    );
  }
}
