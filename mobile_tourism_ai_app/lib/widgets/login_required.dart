import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';

import '../core/router/app_router.dart';
import '../core/theme/app_colors.dart';
import '../features/auth/repositories/auth_repository.dart';

/// Gate for anything a guest ("Continue as Guest") shouldn't be able to do — saving favourites,
/// posting/reporting reviews, editing a profile, and so on. Returns `true` immediately when the
/// tourist is logged in, so callers can simply:
///
/// ```dart
/// if (!await requireLogin(context, action: 'save destinations')) return;
/// ```
///
/// For a guest it shows a floating "Login required" card (a frosted dialog over the current
/// screen, not a navigation) and returns `false`; choosing "Log in" opens the login screen.
Future<bool> requireLogin(BuildContext context, {required String action}) async {
  if (AuthRepository.instance.isLoggedIn) return true;

  final goLogin = await showGeneralDialog<bool>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Dismiss',
    barrierColor: Colors.black.withValues(alpha: 0.35),
    transitionDuration: const Duration(milliseconds: 220),
    pageBuilder: (ctx, _, _) => _LoginRequiredCard(action: action),
    transitionBuilder: (ctx, anim, _, child) {
      final curved = CurvedAnimation(parent: anim, curve: Curves.easeOutBack);
      return FadeTransition(
        opacity: anim,
        child: ScaleTransition(scale: Tween(begin: 0.9, end: 1.0).animate(curved), child: child),
      );
    },
  );

  if (goLogin == true && context.mounted) {
    context.push(AppRouter.login);
  }
  return false;
}

class _LoginRequiredCard extends StatelessWidget {
  const _LoginRequiredCard({required this.action});
  final String action;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Material(
        type: MaterialType.transparency,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(24.r),
          child: BackdropFilter(
            filter: ui.ImageFilter.blur(sigmaX: 18, sigmaY: 18),
            child: Container(
              width: 300.w,
              padding: EdgeInsets.fromLTRB(22.w, 24.h, 22.w, 18.h),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.88),
                borderRadius: BorderRadius.circular(24.r),
                border: Border.all(color: Colors.white.withValues(alpha: 0.7)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 56.r,
                    height: 56.r,
                    decoration: BoxDecoration(
                      color: AppColors.primary.withValues(alpha: 0.12),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(Icons.lock_outline_rounded, color: AppColors.primary, size: 28.sp),
                  ),
                  SizedBox(height: 14.h),
                  Text(
                    'Login required',
                    style: TextStyle(
                      fontSize: 18.sp,
                      fontWeight: FontWeight.w800,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  SizedBox(height: 8.h),
                  Text(
                    'Please log in to $action. Your account keeps everything safe and in sync.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13.sp, height: 1.45, color: AppColors.textSecondary),
                  ),
                  SizedBox(height: 20.h),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      style: FilledButton.styleFrom(
                        backgroundColor: AppColors.primary,
                        padding: EdgeInsets.symmetric(vertical: 13.h),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
                      ),
                      child: Text('Log in',
                          style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w700)),
                    ),
                  ),
                  SizedBox(height: 4.h),
                  TextButton(
                    onPressed: () => Navigator.pop(context, false),
                    child: Text('Not now',
                        style: TextStyle(fontSize: 13.sp, color: AppColors.textSecondary)),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
