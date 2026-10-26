import 'package:flutter/material.dart';

import '../core/constants/app_assets.dart';

/// The BiliRoute brand mark — a small, looping, transparent animation (`Biliroute_LogoLoop.webp`),
/// used everywhere the app shows its own logo as a decorative badge (not the OS launcher icon, and
/// not any auth-screen branding, which keeps its own static treatment).
///
/// Deliberately an **animated WebP**, not the `.webm` video the web apps use for this same asset:
/// `video_player` does not reliably composite a video's alpha channel on mobile (confirmed — the
/// source footage keys out to transparent correctly in a browser's `<video>` tag, but renders with
/// its original opaque black backing when played as a video inside this app). Flutter's built-in
/// `Image` widget decodes and loops animated WebP natively with real alpha support, so this avoids
/// the problem entirely rather than working around it.
///
/// Falls back to [fallbackIcon] if the asset fails to load/decode on a given device, so a logo
/// spot never renders as a blank gap.
class AppLogoLoop extends StatelessWidget {
  const AppLogoLoop({
    super.key,
    required this.size,
    this.shape = BoxShape.circle,
    this.borderRadius,
    this.fallbackIcon = Icons.route_rounded,
    this.fallbackIconColor,
    this.backgroundColor,
  });

  final double size;
  final BoxShape shape;

  /// Only used when [shape] is [BoxShape.rectangle].
  final BorderRadius? borderRadius;

  final IconData fallbackIcon;
  final Color? fallbackIconColor;

  /// Shown behind the animation, and behind the fallback icon on failure. Null paints nothing —
  /// the asset itself is fully transparent outside the logo mark, so most call sites omit this.
  final Color? backgroundColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: backgroundColor,
        shape: shape,
        borderRadius: shape == BoxShape.rectangle ? (borderRadius ?? BorderRadius.circular(size * 0.27)) : null,
      ),
      clipBehavior: Clip.antiAlias,
      child: Center(
        child: Image.asset(
          AppAssets.logoLoop,
          width: size,
          height: size,
          fit: BoxFit.contain,
          errorBuilder: (_, e, s) => Icon(fallbackIcon, color: fallbackIconColor ?? Colors.white, size: size * 0.55),
        ),
      ),
    );
  }
}
