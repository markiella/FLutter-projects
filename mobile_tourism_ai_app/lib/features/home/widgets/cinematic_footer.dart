import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/theme/app_colors.dart';
import '../../../widgets/app_logo_loop.dart';

/// Closing sign-off for the Home feed — a real Biliran photo, a short truthful line using the
/// actual loaded destination count, and two real quick actions. No invented stats, no dead links.
class CinematicFooter extends StatelessWidget {
  const CinematicFooter({
    super.key,
    this.onExploreMap,
    this.onPlanTrip,
    this.destinationCount,
  });

  final VoidCallback? onExploreMap;
  final VoidCallback? onPlanTrip;

  /// Real count from the loaded destination list — omitted (not faked) when unavailable.
  final int? destinationCount;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Container(
        width: double.infinity,
        height: 230.h,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(22.r),
          image: const DecorationImage(
            image: AssetImage(AppAssets.onboarding3),
            fit: BoxFit.cover,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            // Gradient scrim for text legibility over the photo — darkest at the bottom where
            // the text sits, fading out toward the top.
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Colors.black.withValues(alpha: 0.10),
                      Colors.black.withValues(alpha: 0.78),
                    ],
                  ),
                ),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(20.w, 18.h, 20.w, 18.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  AppLogoLoop(size: 38.r),
                  const Spacer(),
                  Text(
                    "YOU'VE REACHED THE END",
                    style: TextStyle(
                      fontSize: 10.sp,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.1,
                      color: AppColors.oceanCyan,
                    ),
                  ),
                  SizedBox(height: 4.h),
                  RichText(
                    text: TextSpan(
                      style: TextStyle(fontSize: 19.sp, fontWeight: FontWeight.w800, height: 1.25),
                      children: destinationCount != null && destinationCount! > 0
                          ? [
                              TextSpan(
                                text: '$destinationCount place${destinationCount == 1 ? '' : 's'} to explore\n',
                                style: const TextStyle(color: Colors.white),
                              ),
                              TextSpan(
                                text: 'in Biliran.',
                                style: TextStyle(color: AppColors.oceanCyan),
                              ),
                            ]
                          : const [
                              TextSpan(
                                text: "That's today's picks.",
                                style: TextStyle(color: Colors.white),
                              ),
                            ],
                    ),
                  ),
                  SizedBox(height: 6.h),
                  Text(
                    'Plan your next adventure and discover more hidden gems across the island.',
                    style: TextStyle(
                      fontSize: 11.5.sp,
                      color: Colors.white.withValues(alpha: 0.85),
                      height: 1.4,
                    ),
                  ),
                  SizedBox(height: 14.h),
                  Row(
                    children: [
                      Expanded(
                        child: _FooterButton(
                          icon: Icons.map_rounded,
                          label: 'Open Map',
                          filled: true,
                          onTap: onExploreMap,
                        ),
                      ),
                      SizedBox(width: 10.w),
                      Expanded(
                        child: _FooterButton(
                          icon: Icons.route_rounded,
                          label: 'Plan a Trip',
                          filled: false,
                          onTap: onPlanTrip,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FooterButton extends StatelessWidget {
  const _FooterButton({
    required this.icon,
    required this.label,
    required this.filled,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final bool filled;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: EdgeInsets.symmetric(vertical: 10.h),
        decoration: BoxDecoration(
          color: filled ? AppColors.primary : Colors.white.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(999),
          border: filled ? null : Border.all(color: Colors.white.withValues(alpha: 0.6)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 14.sp, color: Colors.white),
            SizedBox(width: 6.w),
            Text(
              label,
              style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700, color: Colors.white),
            ),
            SizedBox(width: 4.w),
            Icon(Icons.arrow_forward_ios_rounded, size: 10.sp, color: Colors.white.withValues(alpha: 0.8)),
          ],
        ),
      ),
    );
  }
}
