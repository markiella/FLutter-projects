import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:lottie/lottie.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';

/// Shared loading / empty / error card for Home sections.
/// Height is content-driven so large font settings never clip.
///
/// Loading and error both play the same `map_loading` Lottie animation (there is no dedicated
/// "error" animation asset in assets/animations, and the project's own standing rule is never to
/// fabricate a missing asset) — a genuine empty-content notice ("no advisories yet", "no moments
/// yet") still uses its own plain category icon, so that meaning isn't lost under one shared
/// animation.
class SectionStateCard extends StatelessWidget {
  const SectionStateCard({
    super.key,
    this.icon,
    required this.message,
    this.onRetry,
    this.isLoading = false,
    this.isError = false,
  }) : assert(icon != null || isLoading || isError,
            'icon is required unless isLoading or isError is true');

  final IconData?     icon;
  final String        message;
  final VoidCallback? onRetry;
  final bool          isLoading;
  final bool          isError;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final l10n   = AppLocalizations.of(context)!;
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 4.h),
      child: Container(
        width:   double.infinity,
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color:        isDark ? DarkColors.card : Colors.white,
          borderRadius: BorderRadius.circular(16.r),
          border: Border.all(color: isDark ? DarkColors.border : AppColors.divider),
        ),
        child: Column(
          children: [
            if (isLoading || isError)
              SizedBox(
                width:  56.r,
                height: 56.r,
                child: Lottie.asset(AppAssets.mapLottie, fit: BoxFit.contain),
              )
            else
              Icon(icon, size: 28.sp, color: AppColors.textSecondary),
            SizedBox(height: 8.h),
            Text(
              message,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 13.sp,
                height:   1.4,
                color:    isDark ? DarkColors.text : AppColors.textSecondary,
              ),
            ),
            if (onRetry != null) ...[
              SizedBox(height: 8.h),
              TextButton.icon(
                onPressed: onRetry,
                icon:  const Icon(Icons.refresh_rounded),
                label: Text(l10n.retry),
                style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
