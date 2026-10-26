import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../core/theme/app_colors.dart';

/// A destination's image — a network URL (the destination's cover photo from the backend) or a
/// bundled asset path (offline samples). Headers used `Image.asset` for everything, so every
/// real destination photo failed to load and fell back to the blue gradient; this renders
/// whichever the path actually is, and only falls back to the gradient if it truly can't load.
class DestinationImage extends StatelessWidget {
  const DestinationImage(this.path, {super.key, this.fit = BoxFit.cover});
  final String? path;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    final fallback = Container(decoration: const BoxDecoration(gradient: AppColors.primaryGradient));
    final p = path;
    if (p == null || p.isEmpty) return fallback;
    return p.startsWith('http')
        ? Image.network(
            p,
            fit: fit,
            width: double.infinity,
            height: double.infinity,
            loadingBuilder: (_, child, progress) => progress == null ? child : fallback,
            errorBuilder: (_, _, _) => fallback,
          )
        : Image.asset(
            p,
            fit: fit,
            width: double.infinity,
            height: double.infinity,
            errorBuilder: (_, _, _) => fallback,
          );
  }
}

/// Pins a full-size header to the top of a [CustomScrollView]. Scrolling shrinks it (the top of
/// the header — status bar and back button — stays visible) and fades in a compact title bar, so
/// the header never scrolls away. The same behaviour as Home's header.
class PinnedHeaderDelegate extends SliverPersistentHeaderDelegate {
  PinnedHeaderDelegate({
    required this.maxHeight,
    required this.statusBarH,
    required this.header,
    required this.collapsedTitle,
    this.collapsedSubtitle,
  });

  final double maxHeight;
  final double statusBarH;
  final Widget header;
  final String collapsedTitle;
  final String? collapsedSubtitle;

  @override
  double get maxExtent => maxHeight;

  @override
  double get minExtent => statusBarH + 64.h;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    final range = (maxExtent - minExtent).clamp(1.0, double.infinity);
    final t = (shrinkOffset / range).clamp(0.0, 1.0);
    final collapsed = ((t - 0.55) / 0.45).clamp(0.0, 1.0);
    return Stack(
      fit: StackFit.expand,
      children: [
        ClipRect(
          child: OverflowBox(
            alignment: Alignment.topCenter,
            minHeight: maxHeight,
            maxHeight: maxHeight,
            child: header,
          ),
        ),
        // Compact title bar, fading in as the header collapses. Taps pass through to the back
        // button underneath.
        if (collapsed > 0)
        Positioned.fill(
          child: IgnorePointer(
            child: Opacity(
              opacity: collapsed,
              child: Container(
                padding: EdgeInsets.fromLTRB(70.w, statusBarH, 20.w, 0),
                alignment: Alignment.centerLeft,
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.black.withValues(alpha: 0.78), Colors.black.withValues(alpha: 0.55)],
                  ),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      collapsedTitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w800, color: Colors.white),
                    ),
                    if (collapsedSubtitle != null)
                      Text(
                        collapsedSubtitle!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11.sp, color: Colors.white.withValues(alpha: 0.85)),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  @override
  bool shouldRebuild(covariant PinnedHeaderDelegate old) => true;
}
