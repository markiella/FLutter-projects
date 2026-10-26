import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:lottie/lottie.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';

/// Shared loading / empty / error card for Home sections.
/// Height is content-driven so large font settings never clip.
///
/// Animations: loading plays `map_loading`; an error or a genuine "nothing here yet" empty state
/// plays `no result found`. [lottieAsset] overrides that for a section that wants its own
/// animation (Local Services uses `Service.json`). [keepIcon] opts a prompt-style card (e.g.
/// "choose a starting point" — not really a "no results" situation) back to its plain icon.
class SectionStateCard extends StatelessWidget {
  const SectionStateCard({
    super.key,
    this.icon,
    required this.message,
    this.onRetry,
    this.isLoading = false,
    this.isError = false,
    this.lottieAsset,
    this.keepIcon = false,
  }) : assert(icon != null || isLoading || isError,
            'icon is required unless isLoading or isError is true');

  final IconData?     icon;
  final String        message;
  final VoidCallback? onRetry;
  final bool          isLoading;
  final bool          isError;
  final String?       lottieAsset;
  final bool          keepIcon;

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
            if (isLoading)
              _lottie(lottieAsset ?? AppAssets.mapLottie, 56.r, Icons.hourglass_empty_rounded)
            else if (lottieAsset != null)
              _lottie(lottieAsset!, 84.r, icon ?? Icons.info_outline_rounded)
            else if (isError || (icon != null && !keepIcon))
              _lottie(AppAssets.noResultLottie, 84.r, icon ?? Icons.search_off_rounded)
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

  /// Lottie with a plain-icon fallback so a missing/corrupt asset never leaves a blank gap.
  Widget _lottie(String asset, double size, IconData fallback) => SizedBox(
        width:  size,
        height: size,
        child: Lottie.asset(
          asset,
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) => Icon(fallback, size: 28.sp, color: AppColors.textSecondary),
        ),
      );
}
