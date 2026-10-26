import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;

import '../core/router/app_router.dart';
import '../core/services/offline_network.dart';
import '../core/theme/app_colors.dart';

/// "You're not in Biliran yet" banner with a link to the Getting to Biliran guide. Shown only when the phone's
/// position is known and farther than the admin's outside-Biliran distance from every Biliran place
/// ([OfflineNetwork.isOutsideBiliran]); otherwise it takes no space. It never asks for location permission itself:
/// without a [position] it uses the last known fix only if permission was already given.
class GettingToBiliranBanner extends StatefulWidget {
  const GettingToBiliranBanner({super.key, this.position, this.padding});

  final LatLng? position;
  final EdgeInsetsGeometry? padding;

  /// Hidden for the rest of the session once the tourist closes it.
  static bool dismissed = false;

  @override
  State<GettingToBiliranBanner> createState() => _GettingToBiliranBannerState();
}

class _GettingToBiliranBannerState extends State<GettingToBiliranBanner> {
  bool _outside = false;

  @override
  void initState() {
    super.initState();
    _check();
  }

  @override
  void didUpdateWidget(GettingToBiliranBanner old) {
    super.didUpdateWidget(old);
    if (old.position != widget.position) _check();
  }

  Future<void> _check() async {
    if (GettingToBiliranBanner.dismissed) return;
    try {
      final pos = widget.position ?? await _lastKnown();
      if (pos == null) return;
      final net = await OfflineNetwork.load();
      if (mounted) setState(() => _outside = net.isOutsideBiliran(pos));
    } catch (_) {
      // No banner when the position or the network is not available — never guessed.
    }
  }

  static Future<LatLng?> _lastKnown() async {
    final permission = await Geolocator.checkPermission();
    if (permission != LocationPermission.always && permission != LocationPermission.whileInUse) return null;
    final p = await Geolocator.getLastKnownPosition();
    return p == null ? null : LatLng(p.latitude, p.longitude);
  }

  @override
  Widget build(BuildContext context) {
    if (!_outside || GettingToBiliranBanner.dismissed) return const SizedBox.shrink();
    return Padding(
      padding: widget.padding ?? EdgeInsets.zero,
      child: Material(
        color: AppColors.primary.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(16.r),
        child: InkWell(
          borderRadius: BorderRadius.circular(16.r),
          onTap: () => context.push(AppRouter.gettingToBiliran),
          child: Container(
            padding: EdgeInsets.fromLTRB(14.w, 12.h, 4.w, 12.h),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16.r),
              border: Border.all(color: AppColors.primary.withValues(alpha: 0.35)),
            ),
            child: Row(
              children: [
                Icon(Icons.flight_land_rounded, color: AppColors.primary, size: 24.sp),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text("You're not in Biliran yet",
                          style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
                      SizedBox(height: 2.h),
                      Text('See how to get here from Tacloban, Ormoc, Cebu or Manila.',
                          style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary)),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Hide',
                  icon: Icon(Icons.close_rounded, size: 18.sp, color: AppColors.textSecondary),
                  onPressed: () => setState(() => GettingToBiliranBanner.dismissed = true),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
