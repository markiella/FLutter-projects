import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../theme/app_colors.dart';

/// The app's one toast: a floating, colour-coded message with an icon, shown after something is saved,
/// removed or fails. Use this instead of building a SnackBar by hand so every action reads the same way.
///
///   AppToast.success(context, 'Review posted.');
///   AppToast.error(context, 'Could not post your review.');
class AppToast {
  AppToast._();

  static void success(BuildContext context, String message) =>
      _show(context, message, const Color(0xFF16A34A), Icons.check_circle_rounded);

  static void error(BuildContext context, String message) =>
      _show(context, message, AppColors.danger, Icons.error_rounded, duration: const Duration(seconds: 5));

  static void info(BuildContext context, String message) =>
      _show(context, message, const Color(0xFF1458D4), Icons.info_rounded);

  /// For code that only holds a [ScaffoldMessengerState] (after an await it is safer than a BuildContext).
  static void successOn(ScaffoldMessengerState messenger, String message) =>
      _showOn(messenger, message, const Color(0xFF16A34A), Icons.check_circle_rounded);

  static void errorOn(ScaffoldMessengerState messenger, String message) =>
      _showOn(messenger, message, AppColors.danger, Icons.error_rounded, duration: const Duration(seconds: 5));

  static void _show(BuildContext context, String message, Color color, IconData icon,
      {Duration duration = const Duration(seconds: 3)}) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;
    _showOn(messenger, message, color, icon, duration: duration);
  }

  static void _showOn(ScaffoldMessengerState messenger, String message, Color color, IconData icon,
      {Duration duration = const Duration(seconds: 3)}) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        behavior: SnackBarBehavior.floating,
        backgroundColor: color,
        duration: duration,
        margin: EdgeInsets.fromLTRB(16.w, 0, 16.w, 16.h),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
        content: Row(
          children: [
            Icon(icon, color: Colors.white, size: 20.sp),
            SizedBox(width: 10.w),
            Expanded(
              child: Text(
                message,
                style: TextStyle(color: Colors.white, fontSize: 13.sp, fontWeight: FontWeight.w600),
              ),
            ),
          ],
        ),
      ));
  }
}
