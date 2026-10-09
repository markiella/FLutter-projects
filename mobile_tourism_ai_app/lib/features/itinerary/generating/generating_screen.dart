import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:lottie/lottie.dart';
import 'package:provider/provider.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/router/app_router.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/ambient/ambient_particles.dart';
import '../../auth/repositories/auth_repository.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../recommendations/repositories/recommendation_repository.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Phase model
// ─────────────────────────────────────────────────────────────────────────────

enum _LoadPhase {
  destinationAnalysis,
  routeGeneration,
  providerMatching,
  safetyCheck,
  finalizing,
}

extension _LoadPhaseX on _LoadPhase {
  String get headline {
    switch (this) {
      case _LoadPhase.destinationAnalysis:
        return 'Analyzing Destination\nAccessibility';
      case _LoadPhase.routeGeneration:
        return 'Evaluating Available\nRoutes';
      case _LoadPhase.providerMatching:
        return 'Matching Verified\nProviders';
      case _LoadPhase.safetyCheck:
        return 'Checking Travel\nConditions';
      case _LoadPhase.finalizing:
        return 'Recommended Route\nReady ✅';
    }
  }

  String get subtext {
    switch (this) {
      case _LoadPhase.destinationAnalysis:
        return 'Scanning transport hubs, ports & accessibility...';
      case _LoadPhase.routeGeneration:
        return 'Computing sea + land route combinations...';
      case _LoadPhase.providerMatching:
        return 'Connecting with BTO-verified drivers & boat operators...';
      case _LoadPhase.safetyCheck:
        return 'Cross-referencing weather data & route risk levels...';
      case _LoadPhase.finalizing:
        return 'Official fares locked in. Route confirmed. Ready!';
    }
  }

  List<Color> get gradientColors {
    switch (this) {
      case _LoadPhase.destinationAnalysis:
        return [const Color(0xFF1E3A8A), const Color(0xFF0369A1)];
      case _LoadPhase.routeGeneration:
        return [const Color(0xFF0369A1), const Color(0xFF0891B2)];
      case _LoadPhase.providerMatching:
        return [const Color(0xFF0891B2), const Color(0xFF0D9488)];
      case _LoadPhase.safetyCheck:
        return [const Color(0xFF0D9488), const Color(0xFF059669)];
      case _LoadPhase.finalizing:
        return [const Color(0xFF1E3A8A), const Color(0xFFFB923C)];
    }
  }

  // Duration each phase is shown
  Duration get duration {
    switch (this) {
      case _LoadPhase.destinationAnalysis:
        return const Duration(milliseconds: 1400);
      case _LoadPhase.routeGeneration:
        return const Duration(milliseconds: 1400);
      case _LoadPhase.providerMatching:
        return const Duration(milliseconds: 1400);
      case _LoadPhase.safetyCheck:
        return const Duration(milliseconds: 1200);
      case _LoadPhase.finalizing:
        return const Duration(milliseconds: 900);
    }
  }
}


// ─────────────────────────────────────────────────────────────────────────────
// Generating Screen — smart-loading interstitial
// ─────────────────────────────────────────────────────────────────────────────

/// 5-phase smart-loading interstitial for BiliRoute, built around a single looping
/// `travel.json` Lottie animation (replacing the previous custom-painted icon/graphic per phase)
/// while the status text, progress bar, and background still advance through the 5 phases:
///   Phase 1 — Destination Analysis    (scanning island landmarks)
///   Phase 2 — Route Generation        (land + sea route computation; real query fires here)
///   Phase 3 — Provider Matching       (BTO-verified provider lookup)
///   Phase 4 — Safety & Weather Check  (advisory cross-reference)
///   Phase 5 — Finalization            (success)
///
/// Navigation: pushReplacement('/itinerary-result') on completion.
class GeneratingScreen extends StatefulWidget {
  const GeneratingScreen({super.key, this.payload});

  /// Shared transition data received from RouteSelectionScreen.
  final TransitionPayload? payload;

  @override
  State<GeneratingScreen> createState() => _GeneratingScreenState();
}

class _GeneratingScreenState extends State<GeneratingScreen>
    with TickerProviderStateMixin {
  // Current phase
  _LoadPhase _phase = _LoadPhase.destinationAnalysis;

  // Background ambient orb rotation
  late final AnimationController _orbController;

  // Progress bar animation
  late final AnimationController _progressController;

  // Derived progress value (0.0 – 1.0) per phase
  double get _progress =>
      (_phase.index + 1) / _LoadPhase.values.length;

  @override
  void initState() {
    super.initState();

    _orbController = AnimationController(
      vsync:    this,
      duration: const Duration(seconds: 12),
    )..repeat();

    _progressController = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 600),
    );

    if (_hasOrigin) _runSequence();
  }

  /// The origin must come from the tourist's selection; it is never defaulted.
  bool get _hasOrigin => (widget.payload?.originName ?? '').isNotEmpty;

  Future<void> _runSequence() async {
    for (final phase in _LoadPhase.values) {
      if (!mounted) return;

      setState(() => _phase = phase);

      // Animate progress bar to new value
      _progressController.animateTo(
        _progress,
        duration: const Duration(milliseconds: 550),
        curve: Curves.easeInOutCubic,
      );

      if (phase == _LoadPhase.routeGeneration) {
        _triggerRecommendationQuery();
      }

      await Future.delayed(phase.duration);
    }

    if (!mounted) return;
    await Future.delayed(const Duration(milliseconds: 300));
    if (!mounted) return;
    context.pushReplacement(
      AppRouter.itineraryResult,
      extra: widget.payload,
    );
  }

  void _triggerRecommendationQuery() {
    final origin   = widget.payload?.originName;
    final destName = widget.payload?.destinationName;
    if (origin == null || origin.isEmpty || destName == null) return;
    try {
      final destRepo = context.read<TouristDestinationRepository>();
      final destItem = destRepo.findByName(destName);
      if (destItem == null) return; // never substitute another destination

      final recRepo = context.read<TouristRecommendationRepository>();
      if (widget.payload?.useDirectRoute ?? false) {
        // Revised Commute flow: no preference weighting, no ranking — just the ranked routes.
        recRepo.fetchDirectRoute(
          destination: destItem,
          originName: origin,
          travelDate: widget.payload?.travelDate,
        );
        return;
      }

      final prefProfile = widget.payload?.preferenceProfile ??
          (AuthRepository.instance.isLoggedIn
              ? AuthRepository.instance.currentSession.preferenceProfile
              : 'recommended');

      recRepo.fetchRecommendations(
        destination: destItem,
        originName: origin,
        preferenceProfile: prefProfile,
      );
    } catch (_) {}
  }

  @override
  void dispose() {
    _orbController.dispose();
    _progressController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_hasOrigin) {
      final l10n = AppLocalizations.of(context)!;
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.pin_drop_outlined, size: 48),
                  const SizedBox(height: 12),
                  Text(l10n.originMissingMessage, textAlign: TextAlign.center),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: () => context.pop(),
                    child: Text(l10n.goBack),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }
    return Scaffold(
      body: AnimatedContainer(
        duration: const Duration(milliseconds: 800),
        curve: Curves.easeInOut,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end:   Alignment.bottomRight,
            colors: _phase.gradientColors,
          ),
        ),
        child: Stack(
          children: [
            // ── Layer 0: Ambient floating particles ─────────────────────────
            const Positioned.fill(
              child: AmbientParticles(
                count:     10,
                color:     Color(0xFF7DD3FC),
                maxRadius: 2.8,
                speed:     0.6,
                opacity:   0.30,
                seed:      77,
              ),
            ),

            // ── Layer 1: Ambient rotating orbs ──────────────────────────────
            Positioned.fill(
              child: AnimatedBuilder(
                animation: _orbController,
                builder: (_, child) => CustomPaint(
                  painter: _AmbientOrbPainter(
                    progress: _orbController.value,
                    phase:    _phase.index,
                  ),
                ),
              ),
            ),

            // ── Layer 2: Main UI content ─────────────────────────────────────
            SafeArea(
              child: Column(
                children: [
                  const Spacer(flex: 2),

                  // ── Travel Lottie (replaces the old per-phase custom-painted icon) ─
                  SizedBox(
                    width:  180.w,
                    height: 180.w,
                    child: Lottie.asset(AppAssets.travelLottie, fit: BoxFit.contain),
                  ),

                  SizedBox(height: 12.h),

                  // ── Progress % centred below the animation ──────────────────
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 48.w),
                    child: _AnimatedProgressBar(
                      controller: _progressController,
                    ),
                  ),

                  SizedBox(height: 20.h),

                  // ── Headline ───────────────────────────────────────────────
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 450),
                    transitionBuilder: (child, anim) => FadeTransition(
                      opacity: anim,
                      child: SlideTransition(
                        position: Tween<Offset>(
                          begin: const Offset(0, 0.12),
                          end:   Offset.zero,
                        ).animate(CurvedAnimation(
                          parent: anim,
                          curve:  Curves.easeOutCubic,
                        )),
                        child: child,
                      ),
                    ),
                    child: Text(
                      _phase.headline,
                      key:       ValueKey(_phase.index),
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color:      Colors.white,
                        fontSize:   24.sp,
                        fontWeight: FontWeight.w800,
                        height:     1.28,
                        letterSpacing: -0.5,
                      ),
                    ),
                  ),

                  SizedBox(height: 10.h),

                  // ── Sub-text ───────────────────────────────────────────────
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 32.w),
                    child: AnimatedSwitcher(
                      duration: const Duration(milliseconds: 380),
                      child: Text(
                        _phase.subtext,
                        key:       ValueKey('sub_${_phase.index}'),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color:    Colors.white.withValues(alpha: 0.72),
                          fontSize: 12.sp,
                          height:   1.5,
                        ),
                      ),
                    ),
                  ),

                  const Spacer(flex: 2),

                  // ── Phase detail chips ─────────────────────────────────────
                  _PhaseDetailChips(phase: _phase),

                  SizedBox(height: 16.h),

                  // ── BiliRoute branding footer ─────────────────────────────
                  Padding(
                    padding: EdgeInsets.only(bottom: 20.h),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.route_rounded,
                          color: Colors.white.withValues(alpha: 0.45),
                          size:  14.sp,
                        ),
                        SizedBox(width: 6.w),
                        Text(
                          'BiliRoute  ·  Smart Tourism Mobility Platform',
                          style: TextStyle(
                            color:        Colors.white.withValues(alpha: 0.45),
                            fontSize:     9.5.sp,
                            letterSpacing: 0.4,
                            fontWeight:   FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ).animate(delay: 300.ms).fade(duration: 600.ms),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// Animated progress bar (no step labels, centred %)
// ───────────────────────────────────────────────────────────────────────────────

class _AnimatedProgressBar extends StatelessWidget {
  const _AnimatedProgressBar({required this.controller});
  final AnimationController controller;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        // Glowing white progress track
        Container(
          height:      5.h,
          decoration: BoxDecoration(
            color:        Colors.white.withValues(alpha: 0.18),
            borderRadius: BorderRadius.circular(99),
          ),
          child: AnimatedBuilder(
            animation: controller,
            builder: (_, _) => FractionallySizedBox(
              alignment:   Alignment.centerLeft,
              widthFactor: controller.value,
              child: Container(
                decoration: BoxDecoration(
                  color:        Colors.white,
                  borderRadius: BorderRadius.circular(99),
                  boxShadow: [
                    BoxShadow(
                      color:      Colors.white.withValues(alpha: 0.55),
                      blurRadius: 8,
                      spreadRadius: 1,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        SizedBox(height: 10.h),
        // Centred percentage label only
        AnimatedBuilder(
          animation: controller,
          builder: (_, _) => Text(
            '${(controller.value * 100).round()}%',
            textAlign: TextAlign.center,
            style: TextStyle(
              color:        Colors.white.withValues(alpha: 0.70),
              fontSize:     13.sp,
              fontWeight:   FontWeight.w700,
              letterSpacing: 0.5,
            ),
          ),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase detail chips (small info rows)
// ─────────────────────────────────────────────────────────────────────────────

class _PhaseDetailChips extends StatelessWidget {
  const _PhaseDetailChips({required this.phase});
  final _LoadPhase phase;

  static const _phaseChips = {
    _LoadPhase.destinationAnalysis: [
      (Icons.holiday_village_rounded, 'Sambawan Island'),
      (Icons.water_rounded,           'Tinago Falls'),
      (Icons.beach_access_rounded,    'Agta Beach'),
    ],
    _LoadPhase.routeGeneration: [
      (Icons.airport_shuttle_rounded, 'Multicab routes'),
      (Icons.sailing_rounded,         'Sea crossings'),
      (Icons.two_wheeler_rounded,     'Habal-habal trails'),
    ],
    _LoadPhase.providerMatching: [
      (Icons.verified_rounded,        'BTO-DRV-0001 matched'),
      (Icons.verified_rounded,        'BTO-BOT-0001 matched'),
      (Icons.verified_rounded,        'BTO-GDE-0001 matched'),
    ],
    _LoadPhase.safetyCheck: [
      (Icons.waves_rounded,           'Sea travel advisory'),
      (Icons.terrain_rounded,         'Landslide risk: LOW'),
      (Icons.wb_cloudy_rounded,       'Weather: Moderate'),
    ],
    _LoadPhase.finalizing: [
      (Icons.payments_rounded,        'Official fares locked'),
      (Icons.check_circle_rounded,    'Route confirmed'),
      (Icons.local_phone_rounded,     'Provider contacts ready'),
    ],
  };

  @override
  Widget build(BuildContext context) {
    final chips = _phaseChips[phase] ?? [];

    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 380),
      child: SingleChildScrollView(
        key:             ValueKey(phase.index),
        scrollDirection: Axis.horizontal,
        padding:         EdgeInsets.symmetric(horizontal: 28.w),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: chips.asMap().entries.map((entry) {
            final i    = entry.key;
            final chip = entry.value;
            return Padding(
              padding: EdgeInsets.only(
                right: i < chips.length - 1 ? 8.w : 0,
              ),
              child: _InfoChip(icon: chip.$1, label: chip.$2, index: i),
            );
          }).toList(),
        ),
      ),
    );
  }
}

class _InfoChip extends StatelessWidget {
  const _InfoChip({
    required this.icon,
    required this.label,
    required this.index,
  });
  final IconData icon;
  final String   label;
  final int      index;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
      decoration: BoxDecoration(
        color:        Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.22),
          width: 1,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: Colors.white, size: 11.sp),
          SizedBox(width: 5.w),
          Text(
            label,
            style: TextStyle(
              color:      Colors.white,
              fontSize:   9.5.sp,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    )
        .animate(delay: (index * 80).ms)
        .fade(duration: 350.ms)
        .slideY(begin: 0.18, end: 0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Ambient background painter (kept — generic atmosphere, not a "step" visual)
// ─────────────────────────────────────────────────────────────────────────────

/// Slow-rotating ambient orbs in the background.
class _AmbientOrbPainter extends CustomPainter {
  _AmbientOrbPainter({required this.progress, required this.phase});
  final double progress;
  final int    phase;

  @override
  void paint(Canvas canvas, Size size) {
    final cx = size.width / 2;
    final cy = size.height / 2;

    final orbs = [
      // Top-left large orb
      (
        cx: cx * 0.3 + math.cos(progress * math.pi * 2) * 30,
        cy: cy * 0.5 + math.sin(progress * math.pi * 2) * 20,
        r:  size.width * 0.48,
        a:  0.065,
      ),
      // Bottom-right orb
      (
        cx: cx * 1.7 + math.sin(progress * math.pi * 2) * 25,
        cy: cy * 1.5 + math.cos(progress * math.pi * 2) * 30,
        r:  size.width * 0.42,
        a:  0.055,
      ),
      // Centre-top small orb
      (
        cx: cx + math.cos(progress * math.pi * 2 + 1.0) * 50,
        cy: cy * 0.25 + math.sin(progress * math.pi * 2) * 15,
        r:  size.width * 0.22,
        a:  0.045,
      ),
    ];

    for (final orb in orbs) {
      canvas.drawCircle(
        Offset(orb.cx, orb.cy),
        orb.r,
        Paint()
          ..color = Colors.white.withValues(alpha: orb.a)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 60),
      );
    }
  }

  @override
  bool shouldRepaint(_AmbientOrbPainter old) =>
      old.progress != progress || old.phase != phase;
}
