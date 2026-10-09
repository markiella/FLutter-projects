import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transport_mode.dart';
import '../../../data/models/destination_model.dart';

/// Shows the "how are you traveling?" choice right after a destination has been picked (from the
/// browse list, the map, or a destination's own details page) — the step the flow puts between
/// "see destination details" and everything that follows. Picking **Public Transportation** hands
/// the destination to [PlanTripScreen] (pushed standalone, pre-filled, skipping its own
/// destination/mode pickers) to collect starting point, date, and ranking preference before
/// requesting a route. Picking **Personal Transpo** skips all of that and jumps straight into live
/// navigation on the map — same as `PlanTripScreen`'s own Personal Transpo path.
Future<void> startNavigationFlow(BuildContext context, DestinationItem item) async {
  final mode = await showModalBottomSheet<TransportMode>(
    context: context,
    backgroundColor: Colors.transparent,
    builder: (sheetContext) => _TransportModeSheet(destinationTitle: item.title),
  );
  if (mode == null || !context.mounted) return;

  if (mode == TransportMode.personal) {
    context.push(AppRouter.mapPreview, extra: item.id);
  } else {
    context.push(AppRouter.planTrip, extra: item);
  }
}

class _TransportModeSheet extends StatelessWidget {
  const _TransportModeSheet({required this.destinationTitle});
  final String destinationTitle;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Container(
        margin: EdgeInsets.all(14.w),
        padding: EdgeInsets.all(18.r),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(22.r),
          boxShadow: [
            BoxShadow(color: Colors.black.withValues(alpha: 0.18), blurRadius: 24, offset: const Offset(0, 8)),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 36.w, height: 4.h,
                decoration: BoxDecoration(color: AppColors.divider, borderRadius: BorderRadius.circular(99)),
              ),
            ),
            SizedBox(height: 16.h),
            Text('How are you traveling?',
                style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
            SizedBox(height: 4.h),
            Text('To $destinationTitle',
                style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
            SizedBox(height: 16.h),
            _ModeOption(
              icon: Icons.commute_rounded,
              title: 'Public Transportation',
              subtitle: 'See a recommended route — starting point, date, and preference',
              color: AppColors.primary,
              onTap: () => Navigator.of(context).pop(TransportMode.commute),
            ),
            SizedBox(height: 10.h),
            _ModeOption(
              icon: Icons.directions_car_filled_rounded,
              title: 'Personal Transpo',
              subtitle: 'Drive yourself — live navigation straight there',
              color: AppColors.accent,
              onTap: () => Navigator.of(context).pop(TransportMode.personal),
            ),
          ],
        ),
      ),
    );
  }
}

class _ModeOption extends StatelessWidget {
  const _ModeOption({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.color,
    required this.onTap,
  });
  final IconData     icon;
  final String       title;
  final String       subtitle;
  final Color        color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14.r),
      child: Container(
        padding: EdgeInsets.all(14.r),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: color.withValues(alpha: 0.20)),
        ),
        child: Row(
          children: [
            Container(
              width: 40.r, height: 40.r,
              decoration: BoxDecoration(color: color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(11.r)),
              child: Icon(icon, color: color, size: 20.sp),
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
                  SizedBox(height: 2.h),
                  Text(subtitle, style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary, height: 1.3)),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: color, size: 20.sp),
          ],
        ),
      ),
    );
  }
}
