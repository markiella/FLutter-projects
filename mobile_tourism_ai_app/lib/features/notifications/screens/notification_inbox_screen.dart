import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:lottie/lottie.dart';
import 'package:provider/provider.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/theme/app_colors.dart';
import '../models/tourist_notification.dart';
import '../repositories/notification_repository.dart';
import 'package:mobile_tourism_ai_app/core/widgets/app_toast.dart';

/// F14 — the tourist's in-app notification inbox. Tapping an item marks it read and expands its
/// full message. Deep-linking straight to the related review/destination is not implemented yet
/// (the backend has no "fetch a review's destination" lookup to resolve that from the id alone) —
/// flagged here rather than silently left out.
class NotificationInboxScreen extends StatefulWidget {
  const NotificationInboxScreen({super.key});

  @override
  State<NotificationInboxScreen> createState() => _NotificationInboxScreenState();
}

class _NotificationInboxScreenState extends State<NotificationInboxScreen> {
  @override
  void initState() {
    super.initState();
    context.read<TouristNotificationRepository>().loadInbox();
  }

  IconData _iconFor(String type) {
    switch (type) {
      case 'review_reply':
        return Icons.reply_rounded;
      case 'advisory_favorite':
        return Icons.warning_amber_rounded;
      case 'route_available':
        return Icons.alt_route_rounded;
      default:
        return Icons.notifications_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final repo = context.watch<TouristNotificationRepository>();
    return Scaffold(
      backgroundColor: AppColors.backgroundStart,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_rounded, size: 18.sp, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
        title: Text('Notifications',
            style: TextStyle(fontSize: 17.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
        centerTitle: true,
        actions: [
          if (repo.items.any((n) => n.isUnread))
            TextButton(
              onPressed: () async {
                await repo.markAllRead();
                if (context.mounted) AppToast.success(context, 'All notifications marked as read.');
              },
              child: const Text('Mark all read'),
            ),
        ],
      ),
      body: repo.isLoading
          ? const Center(child: CircularProgressIndicator())
          : repo.items.isEmpty
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SizedBox(
                        width: 180.r,
                        height: 180.r,
                        child: Lottie.asset(
                          AppAssets.notificationLottie,
                          fit: BoxFit.contain,
                          errorBuilder: (_, e, s) => Icon(
                            Icons.notifications_none_rounded,
                            size: 64.sp,
                            color: AppColors.textSecondary.withValues(alpha: 0.4),
                          ),
                        ),
                      ),
                      SizedBox(height: 8.h),
                      Text('No notifications yet.',
                          style: TextStyle(fontSize: 13.sp, color: AppColors.textSecondary)),
                    ],
                  ),
                )
              : ListView.separated(
                  padding: EdgeInsets.all(16.r),
                  itemCount: repo.items.length,
                  separatorBuilder: (_, _) => SizedBox(height: 8.h),
                  itemBuilder: (context, i) {
                    final n = repo.items[i];
                    return _NotificationTile(
                      notification: n,
                      icon: _iconFor(n.type),
                      onTap: () => repo.markRead(n),
                    );
                  },
                ),
    );
  }
}

class _NotificationTile extends StatefulWidget {
  const _NotificationTile({required this.notification, required this.icon, required this.onTap});
  final TouristNotification notification;
  final IconData icon;
  final VoidCallback onTap;

  @override
  State<_NotificationTile> createState() => _NotificationTileState();
}

class _NotificationTileState extends State<_NotificationTile> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final n = widget.notification;
    return GestureDetector(
      onTap: () {
        widget.onTap();
        setState(() => _expanded = !_expanded);
      },
      child: Container(
        padding: EdgeInsets.all(12.r),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: n.isUnread ? AppColors.primary.withValues(alpha: 0.35) : AppColors.divider),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 34.r, height: 34.r,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.10),
                shape: BoxShape.circle,
              ),
              child: Icon(widget.icon, size: 16.sp, color: AppColors.primary),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(n.title,
                            style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w700)),
                      ),
                      if (n.isUnread)
                        Container(
                          width: 7.r, height: 7.r,
                          decoration: const BoxDecoration(color: Color(0xFFEF4444), shape: BoxShape.circle),
                        ),
                    ],
                  ),
                  SizedBox(height: 3.h),
                  Text(
                    n.message,
                    maxLines: _expanded ? null : 2,
                    overflow: _expanded ? null : TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary, height: 1.4),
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
