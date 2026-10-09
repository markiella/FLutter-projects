import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;

import '../../../core/router/app_router.dart';
import '../../../core/services/directions_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';

/// Navigation args bundle for [GettingToStartScreen] (passed via GoRouter `extra`).
class GettingToStartArgs {
  const GettingToStartArgs({
    required this.payload,
    required this.userLatLng,
    required this.startLatLng,
    required this.startName,
  });
  final TransitionPayload payload;
  final LatLng userLatLng;
  final LatLng startLatLng;
  final String startName;
}

/// F8 — "Getting to the starting point": the tourist isn't standing at the terminal yet, so this
/// screen offers three ways to get there (walk / sikad-sikad / motorcycle) with a real distance
/// and estimated time for each, and lets the tourist pick one. The app never picks for them —
/// one-way streets can make riding longer than walking, so only showing all three honestly lets
/// the tourist judge for themselves.
///
/// Purely informational: whichever option is picked is NOT sent to the backend and does not
/// change the F9 route result in any way — it only decides what this screen itself displays.
/// Only ever reached when the starting point was GPS-resolved (so both the tourist's live
/// position and the starting point's coordinates are known); a manually-picked starting point
/// has no live position to measure from, so that path skips straight to F9 instead.
class GettingToStartScreen extends StatefulWidget {
  const GettingToStartScreen({
    super.key,
    required this.payload,
    required this.userLatLng,
    required this.startLatLng,
    required this.startName,
  });

  final TransitionPayload payload;
  final LatLng userLatLng;
  final LatLng startLatLng;
  final String startName;

  @override
  State<GettingToStartScreen> createState() => _GettingToStartScreenState();
}

enum _FirstMileMode { walk, sikadSikad, motorcycle }

class _FirstMileOption {
  const _FirstMileOption({
    required this.mode,
    required this.distanceMeters,
    required this.durationMinutes,
    required this.isApprox,
  });
  final _FirstMileMode mode;
  final double distanceMeters;
  final int durationMinutes;
  final bool isApprox;

  String get label {
    switch (mode) {
      case _FirstMileMode.walk: return 'Walk';
      case _FirstMileMode.sikadSikad: return 'Sikad-sikad';
      case _FirstMileMode.motorcycle: return 'Motorcycle';
    }
  }

  IconData get icon {
    switch (mode) {
      case _FirstMileMode.walk: return Icons.directions_walk_rounded;
      case _FirstMileMode.sikadSikad: return Icons.pedal_bike_rounded;
      case _FirstMileMode.motorcycle: return Icons.two_wheeler_rounded;
    }
  }

  /// No fare is scored anywhere in this app — walking is free, every ride's fare is negotiated
  /// on the spot (F8: "No fare is scored").
  String get fareLabel => mode == _FirstMileMode.walk ? 'Free' : 'Fare varies';

  String get distanceLabel => distanceMeters < 1000
      ? '${distanceMeters.round()} m'
      : '${(distanceMeters / 1000).toStringAsFixed(1)} km';

  String get durationLabel => durationMinutes < 60
      ? '$durationMinutes min'
      : '${durationMinutes ~/ 60}h ${durationMinutes % 60}m';
}

class _GettingToStartScreenState extends State<GettingToStartScreen> {
  final DirectionsService _directions = DirectionsService();
  List<_FirstMileOption>? _options;
  _FirstMileMode? _selected;

  // Field-calibration placeholders (F8) — replace from real observation.
  static const _detourFactor = 1.3;
  static const _walkKmh = 5.0;
  static const _sikadKmh = 10.0;
  static const _motorcycleKmh = 30.0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final straightLineMeters = Geolocator.distanceBetween(
      widget.userLatLng.latitude, widget.userLatLng.longitude,
      widget.startLatLng.latitude, widget.startLatLng.longitude,
    );

    final walking = await _directions.getRouteSummary(
      origin: widget.userLatLng, destination: widget.startLatLng, profile: 'walking',
    );
    final driving = await _directions.getRouteSummary(
      origin: widget.userLatLng, destination: widget.startLatLng, profile: 'driving',
    );

    _FirstMileOption buildOption(_FirstMileMode mode, DirectionsSummary? real, double kmh) {
      if (real != null) {
        return _FirstMileOption(
          mode: mode,
          distanceMeters: real.distanceMeters,
          durationMinutes: (real.durationSeconds / 60).round().clamp(1, 1440),
          isApprox: false,
        );
      }
      // Offline/failed fetch — fall back to straight-line × detour factor and a placeholder speed.
      final approxMeters = straightLineMeters * _detourFactor;
      final minutes = (approxMeters / 1000 / kmh * 60).round().clamp(1, 1440);
      return _FirstMileOption(
        mode: mode, distanceMeters: approxMeters, durationMinutes: minutes, isApprox: true,
      );
    }

    if (!mounted) return;
    setState(() {
      _options = [
        buildOption(_FirstMileMode.walk, walking, _walkKmh),
        // Sikad-sikad follows the same roads as other vehicles (F8), so it shares driving's
        // real road distance when available — only the assumed speed differs from motorcycle.
        _FirstMileOption(
          mode: _FirstMileMode.sikadSikad,
          distanceMeters: driving?.distanceMeters ?? straightLineMeters * _detourFactor,
          durationMinutes: (((driving?.distanceMeters ?? straightLineMeters * _detourFactor) / 1000)
                  / _sikadKmh * 60)
              .round()
              .clamp(1, 1440),
          isApprox: driving == null,
        ),
        buildOption(_FirstMileMode.motorcycle, driving, _motorcycleKmh),
      ];
    });
  }

  void _continue() {
    context.push(AppRouter.generating, extra: widget.payload);
  }

  @override
  Widget build(BuildContext context) {
    final options = _options;
    return Scaffold(
      backgroundColor: AppColors.backgroundStart,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Text(
          'Getting to ${widget.startName}',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16.sp, color: AppColors.textPrimary),
        ),
      ),
      body: options == null
          ? const Center(child: CircularProgressIndicator())
          : Padding(
              padding: EdgeInsets.all(20.w),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'How are you getting there?',
                    style: TextStyle(fontSize: 18.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
                  ),
                  SizedBox(height: 4.h),
                  Text(
                    'Pick whichever is easiest — one-way streets can make riding longer than walking.',
                    style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary),
                  ),
                  SizedBox(height: 20.h),
                  for (final opt in options)
                    Padding(
                      padding: EdgeInsets.only(bottom: 12.h),
                      child: _FirstMileCard(
                        option: opt,
                        selected: _selected == opt.mode,
                        onTap: () => setState(() => _selected = opt.mode),
                      ),
                    ),
                  const Spacer(),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _selected == null ? null : _continue,
                      style: FilledButton.styleFrom(
                        padding: EdgeInsets.symmetric(vertical: 16.h),
                        backgroundColor: AppColors.primary,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
                      ),
                      child: Text('Continue', style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w700)),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}

class _FirstMileCard extends StatelessWidget {
  const _FirstMileCard({required this.option, required this.selected, required this.onTap});
  final _FirstMileOption option;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.all(14.r),
        decoration: BoxDecoration(
          color: selected ? AppColors.primary.withValues(alpha: 0.08) : Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: selected ? AppColors.primary : AppColors.divider, width: selected ? 1.5 : 1),
        ),
        child: Row(
          children: [
            Container(
              width: 40.r, height: 40.r,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.10),
                shape: BoxShape.circle,
              ),
              child: Icon(option.icon, color: AppColors.primary, size: 20.sp),
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(option.label, style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w700)),
                  SizedBox(height: 2.h),
                  Text(
                    '${option.distanceLabel} · ${option.durationLabel}${option.isApprox ? ' · approx.' : ''}',
                    style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary),
                  ),
                ],
              ),
            ),
            Text(
              option.fareLabel,
              style: TextStyle(
                fontSize: 12.sp,
                fontWeight: FontWeight.w700,
                color: option.mode == _FirstMileMode.walk ? AppColors.success : AppColors.accent,
              ),
            ),
            SizedBox(width: 8.w),
            Icon(
              selected ? Icons.radio_button_checked_rounded : Icons.radio_button_unchecked_rounded,
              color: selected ? AppColors.primary : AppColors.divider,
              size: 20.sp,
            ),
          ],
        ),
      ),
    );
  }
}
