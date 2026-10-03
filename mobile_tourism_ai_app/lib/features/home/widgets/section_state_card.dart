import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';

/// Shared loading / empty / error card for Home sections.
/// Height is content-driven so large font settings never clip.
class SectionStateCard extends StatelessWidget {
  const SectionStateCard({
    super.key,
    required this.icon,
    required this.message,
    this.onRetry,
    this.isLoading = false,
  });

  final IconData      icon;
  final String        message;
  final VoidCallback? onRetry;
  final bool          isLoading;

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
              const SizedBox(
                  width: 24, height: 24,
                  child: CircularProgressIndicator(strokeWidth: 2.5))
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
