import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:lottie/lottie.dart';
import 'package:provider/provider.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/router/app_router.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/app_logo_loop.dart';
import '../../auth/repositories/auth_repository.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../recommendations/repositories/recommendation_repository.dart';

/// Interstitial shown between "Find Best Route" and the result screen: the Sambawan photo as a
/// backdrop, with a route that draws itself from the tourist's real starting point to the real
/// destination (traveler ring riding the tip, waypoints filling in), a Lottie map badge, and a
/// single "Finding your route" caption.
///
/// The recommendation query fires immediately; the animation just runs for a fixed, short
/// duration and then navigates (`pushReplacement` to the itinerary result).
class GeneratingScreen extends StatefulWidget {
  const GeneratingScreen({super.key, this.payload});

  /// Shared transition data received from RouteSelectionScreen.
  final TransitionPayload? payload;

  @override
  State<GeneratingScreen> createState() => _GeneratingScreenState();
}

class _GeneratingScreenState extends State<GeneratingScreen>
    with TickerProviderStateMixin {
  static const _journeyDuration = Duration(milliseconds: 3800);

  late final AnimationController _journey;
  late final AnimationController _pulse;

  /// The origin must come from the tourist's selection; it is never defaulted.
  bool get _hasOrigin => (widget.payload?.originName ?? '').isNotEmpty;

  @override
  void initState() {
    super.initState();

    _journey = AnimationController(vsync: this, duration: _journeyDuration);
    _pulse   = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500))
      ..repeat();

    if (_hasOrigin) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _triggerRecommendationQuery();
        _runJourney();
      });
    }
  }

  Future<void> _runJourney() async {
    await _journey.animateTo(1.0, curve: Curves.easeInOutCubic);
    if (!mounted) return;
    await Future.delayed(const Duration(milliseconds: 700));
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
      final destItem = destRepo.findFor(id: widget.payload?.destinationId, name: destName);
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
    _journey.dispose();
    _pulse.dispose();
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

    final origin      = widget.payload?.originName ?? '';
    final destination = widget.payload?.destinationName ?? '';

    return Scaffold(
      backgroundColor: const Color(0xFF0A2A5E),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // ── Photo background (Sambawan aerial) + blue scrim for legibility ──
          Image.asset(
            'assets/images/try.jpeg',
            fit: BoxFit.cover,
            alignment: const Alignment(0, 0.15),
            errorBuilder: (_, _, _) => const ColoredBox(color: Color(0xFF0A2A5E)),
          ),
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end:   Alignment.bottomCenter,
                colors: [Color(0xCC0A2A5E), Color(0x660B3B7A), Color(0x8C0A2A5E), Color(0xE60A2A5E)],
                stops:  [0.0, 0.35, 0.65, 1.0],
              ),
            ),
          ),

          SafeArea(
            child: Column(
              children: [
                // ── Header: brand left, tagline right ─────────────────────
                Padding(
                  padding: EdgeInsets.fromLTRB(22.w, 14.h, 22.w, 0),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppLogoLoop(size: 44.r, fallbackIconColor: Colors.white),
                      SizedBox(width: 10.w),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'BiliRoute',
                            style: TextStyle(
                              color: Colors.white, fontSize: 22.sp,
                              fontWeight: FontWeight.w800, height: 1.1),
                          ),
                          Text(
                            'Biliran Tourism Assistant',
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.8),
                              fontSize: 10.5.sp, fontWeight: FontWeight.w500),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

                const Spacer(flex: 2),

                // ── Route journey with FROM / TO labels ───────────────────
                SizedBox(
                  height: 270.h,
                  width:  double.infinity,
                  child: LayoutBuilder(
                    builder: (context, c) {
                      final startPt = Offset(c.maxWidth * _JourneyPainter.startX, c.maxHeight * _JourneyPainter.startY);
                      final endPt   = Offset(c.maxWidth * _JourneyPainter.endX,   c.maxHeight * _JourneyPainter.endY);
                      return Stack(
                        children: [
                          Positioned.fill(
                            child: AnimatedBuilder(
                              animation: Listenable.merge([_journey, _pulse]),
                              builder: (_, _) => CustomPaint(
                                painter: _JourneyPainter(t: _journey.value, pulse: _pulse.value),
                              ),
                            ),
                          ),
                          Positioned(
                            left: (startPt.dx - 14.w).clamp(8.w, c.maxWidth),
                            top:  startPt.dy - 58.h,
                            width: c.maxWidth * 0.42,
                            child: _EndpointLabel(caption: 'FROM', name: origin, alignEnd: false),
                          ),
                          // Sits directly above the destination pin (pin head tops out ~34px
                          // over the route's end point).
                          Positioned(
                            right:  (c.maxWidth - endPt.dx - 12.w).clamp(8.w, c.maxWidth),
                            bottom: c.maxHeight - endPt.dy + 40.h,
                            width:  c.maxWidth * 0.42,
                            child: _EndpointLabel(caption: 'TO', name: destination, alignEnd: true),
                          ),
                        ],
                      );
                    },
                  ),
                ),

                const Spacer(flex: 2),

                // ── Compass badge: rotating ring around the map Lottie ─────
                SizedBox(
                  width: 92.r, height: 92.r,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      AnimatedBuilder(
                        animation: Listenable.merge([_journey, _pulse]),
                        builder: (_, _) => CustomPaint(
                          size: Size.square(92.r),
                          painter: _RingPainter(spin: _journey.value * 2 * math.pi * 1.5 + _pulse.value * 0.6),
                        ),
                      ),
                      Container(
                        width: 70.r, height: 70.r,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: const Color(0x66072046),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
                        ),
                        child: ClipOval(
                          child: Lottie.asset(
                            AppAssets.mapLottie,
                            fit: BoxFit.cover,
                            errorBuilder: (_, _, _) =>
                                Icon(Icons.navigation_rounded, color: const Color(0xFF67E8F9), size: 30.sp),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                SizedBox(height: 14.h),

                AnimatedBuilder(
                  animation: _journey,
                  builder: (_, _) {
                    final dots = '.' * (1 + ((_journey.value * 9).floor() % 3));
                    return Text(
                      _journey.value > 0.9 ? 'Almost there' : 'Finding your route$dots',
                      style: TextStyle(
                        color: Colors.white, fontSize: 25.sp,
                        fontWeight: FontWeight.w700, letterSpacing: -0.3),
                    );
                  },
                ),
                SizedBox(height: 8.h),
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: 48.w),
                  child: Text(
                    "We're checking the best routes, fares,\nand transport options for you.",
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.8),
                      fontSize: 12.5.sp, height: 1.5),
                  ),
                ),

                const Spacer(flex: 2),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _EndpointLabel extends StatelessWidget {
  const _EndpointLabel({required this.caption, required this.name, required this.alignEnd});
  final String caption;
  final String name;
  final bool   alignEnd;

  @override
  Widget build(BuildContext context) {
    final shadow = [Shadow(color: Colors.black.withValues(alpha: 0.5), blurRadius: 6)];
    return Column(
      crossAxisAlignment: alignEnd ? CrossAxisAlignment.end : CrossAxisAlignment.start,
      children: [
        Text(
          caption,
          style: TextStyle(
            color: Colors.white.withValues(alpha: 0.75), fontSize: 8.5.sp,
            fontWeight: FontWeight.w700, letterSpacing: 1.2, shadows: shadow),
        ),
        Text(
          name,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          textAlign: alignEnd ? TextAlign.end : TextAlign.start,
          style: TextStyle(
            color: Colors.white, fontSize: 15.sp, fontWeight: FontWeight.w700,
            height: 1.15, shadows: shadow),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Painters
// ─────────────────────────────────────────────────────────────────────────────

/// A thin glowing route that draws itself start → destination ([t] 0→1): dashed ahead of the
/// traveler, solid cyan behind it, with hollow waypoints that fill in as they're passed and a
/// ringed marker riding the tip. [pulse] (0→1, repeating) drives the breathing glow.
class _JourneyPainter extends CustomPainter {
  _JourneyPainter({required this.t, required this.pulse});
  final double t;
  final double pulse;

  // Fractions of the paint area — shared with the screen so FROM/TO labels sit by the endpoints.
  static const startX = 0.14, startY = 0.74, endX = 0.84, endY = 0.22;
  static const _waypoints = [0.25, 0.5, 0.75];
  static const _cyan = Color(0xFF67E8F9);
  static const _teal = Color(0xFF2DD4BF);

  @override
  void paint(Canvas canvas, Size size) {
    final start = Offset(size.width * startX, size.height * startY);
    final end   = Offset(size.width * endX,   size.height * endY);

    final route = Path()
      ..moveTo(start.dx, start.dy)
      ..cubicTo(
        size.width * 0.38, size.height * 0.80,
        size.width * 0.50, size.height * 0.34,
        size.width * 0.66, size.height * 0.36,
      )
      ..cubicTo(
        size.width * 0.74, size.height * 0.37,
        size.width * 0.78, size.height * 0.25,
        end.dx, end.dy,
      );
    final metric = route.computeMetrics().first;
    final total  = metric.length;
    final tip    = metric.getTangentForOffset(total * t)!.position;

    // Dashed path still ahead.
    final dash = Paint()
      ..color       = Colors.white.withValues(alpha: 0.6)
      ..style       = PaintingStyle.stroke
      ..strokeCap   = StrokeCap.round
      ..strokeWidth = 2;
    for (double d = total * t; d < total; d += 14) {
      canvas.drawPath(metric.extractPath(d, math.min(d + 7, total)), dash);
    }

    // Solid drawn path with glow.
    final drawn = metric.extractPath(0, total * t);
    canvas.drawPath(
      drawn,
      Paint()
        ..color       = _cyan.withValues(alpha: 0.5)
        ..style       = PaintingStyle.stroke
        ..strokeWidth = 8
        ..maskFilter  = const ui.MaskFilter.blur(BlurStyle.normal, 6),
    );
    canvas.drawPath(
      drawn,
      Paint()
        ..color       = _cyan
        ..style       = PaintingStyle.stroke
        ..strokeCap   = StrokeCap.round
        ..strokeWidth = 2.6,
    );

    // Hollow waypoints that fill once passed.
    for (final f in _waypoints) {
      final pos    = metric.getTangentForOffset(total * f)!.position;
      final passed = t >= f;
      canvas.drawCircle(pos, 6.5, Paint()..color = const Color(0xB3072046));
      canvas.drawCircle(
        pos,
        6.5,
        Paint()
          ..color       = passed ? _cyan : Colors.white
          ..style       = PaintingStyle.stroke
          ..strokeWidth = 1.8,
      );
      if (passed) canvas.drawCircle(pos, 2.6, Paint()..color = _cyan);
    }

    // Origin: ringed cyan marker.
    canvas.drawCircle(start, 17, Paint()..color = _cyan.withValues(alpha: 0.22));
    canvas.drawCircle(
      start,
      12,
      Paint()
        ..color       = _cyan
        ..style       = PaintingStyle.stroke
        ..strokeWidth = 2.4,
    );
    canvas.drawCircle(start, 5.5, Paint()..color = _cyan);

    // Destination pin — dim until the route nears it, then rippling teal.
    final reveal = ((t - 0.7) / 0.3).clamp(0.0, 1.0);
    final a      = 0.55 + 0.45 * reveal;
    if (reveal > 0) {
      canvas.drawCircle(
        end,
        10 + pulse * 18,
        Paint()
          ..color       = _teal.withValues(alpha: (1 - pulse) * 0.5 * reveal)
          ..style       = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
    }
    final bounce = t >= 1.0 ? math.sin(pulse * math.pi) * 3 : 0.0;
    final head   = end.translate(0, -19 - bounce);
    final tail   = Path()
      ..moveTo(head.dx - 8, head.dy + 7)
      ..lineTo(end.dx, end.dy)
      ..lineTo(head.dx + 8, head.dy + 7)
      ..close();
    final pin = Paint()..color = _teal.withValues(alpha: a);
    canvas.drawPath(tail, pin);
    canvas.drawCircle(head, 12, pin);
    canvas.drawCircle(head, 4.6, Paint()..color = Colors.white.withValues(alpha: a));

    // Traveler: the big white ring riding the tip.
    if (t < 1.0) {
      canvas.drawCircle(
        tip,
        15 + pulse * 5,
        Paint()
          ..color      = Colors.white.withValues(alpha: 0.25)
          ..maskFilter = const ui.MaskFilter.blur(BlurStyle.normal, 6),
      );
      canvas.drawCircle(tip, 9, Paint()..color = const Color(0xFF0A2A5E));
      canvas.drawCircle(
        tip,
        9,
        Paint()
          ..color       = Colors.white
          ..style       = PaintingStyle.stroke
          ..strokeWidth = 3.2,
      );
    }
  }

  @override
  bool shouldRepaint(_JourneyPainter old) => old.t != t || old.pulse != pulse;
}

/// Thin cyan ring with a bright sweeping arc, drawn around the compass badge.
class _RingPainter extends CustomPainter {
  _RingPainter({required this.spin});
  final double spin;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2 - 2;
    canvas.drawCircle(
      c,
      r,
      Paint()
        ..color       = const Color(0xFF67E8F9).withValues(alpha: 0.28)
        ..style       = PaintingStyle.stroke
        ..strokeWidth = 2,
    );
    canvas.drawArc(
      Rect.fromCircle(center: c, radius: r),
      spin,
      math.pi * 0.75,
      false,
      Paint()
        ..color       = const Color(0xFF67E8F9)
        ..style       = PaintingStyle.stroke
        ..strokeCap   = StrokeCap.round
        ..strokeWidth = 3,
    );
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.spin != spin;
}
