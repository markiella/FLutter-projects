import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

import '../../core/theme/app_colors.dart';
import '../../data/models/destination_model.dart';
import '../../l10n/app_localizations.dart';

/// What the result screen hands to the map: the tourist's selected origin, the
/// destination, and the recommended route's text summary — all real data.
class RouteMapArgs {
  const RouteMapArgs({
    required this.destination,
    required this.originName,
    this.routeSummary,
  });
  final DestinationItem destination;
  final String          originName;
  final String?         routeSummary;
}

/// Honest map for the itinerary result.
///
/// Shows the destination's real coordinates (from the backend) with a marker.
/// It does NOT draw the recommended route: the backend's route steps carry
/// place names but no coordinates, so any line would be invented. The origin
/// is shown as text only — never substituted with a default location.
class RouteDestinationMapScreen extends StatelessWidget {
  const RouteDestinationMapScreen({super.key, this.args, this.mapBuilder});

  final RouteMapArgs? args;

  /// Injectable for tests (the real Google map needs a platform view).
  final Widget Function(BuildContext context, LatLng target, String title)? mapBuilder;

  @override
  Widget build(BuildContext context) {
    final l10n   = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final a      = args;

    // lat/lng fall back to 0.0 when the backend sent no coordinates — not a real place.
    final hasCoords = a != null && (a.destination.lat != 0.0 || a.destination.lng != 0.0);
    final textColor = isDark ? DarkColors.text : AppColors.textPrimary;
    final subColor  = MediaQuery.highContrastOf(context)
        ? textColor
        : (isDark ? DarkColors.subtext : AppColors.textSecondary);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.routeMapTitle)),
      body: !hasCoords
          ? Center(
              child: Padding(
                padding: EdgeInsets.all(24.r),
                child: Text(l10n.routeMapUnavailable,
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 14.sp, color: subColor)),
              ),
            )
          : Column(
              children: [
                Container(
                  width: double.infinity,
                  margin: EdgeInsets.all(12.r),
                  padding: EdgeInsets.all(14.r),
                  decoration: BoxDecoration(
                    color: isDark ? DarkColors.card : Colors.white,
                    borderRadius: BorderRadius.circular(14.r),
                    border: Border.all(color: isDark ? DarkColors.border : AppColors.divider),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${l10n.routeStartingFrom}: ${a.originName}',
                          style: TextStyle(
                              fontSize: 14.sp, fontWeight: FontWeight.w800, color: textColor)),
                      SizedBox(height: 2.h),
                      Text(a.destination.localizedTitle(l10n.localeName),
                          style: TextStyle(
                              fontSize: 14.sp, fontWeight: FontWeight.w700, color: textColor)),
                      if (a.routeSummary != null && a.routeSummary!.isNotEmpty) ...[
                        SizedBox(height: 4.h),
                        Text(a.routeSummary!, style: TextStyle(fontSize: 12.sp, color: subColor)),
                      ],
                      SizedBox(height: 8.h),
                      Text(l10n.routeMapDestinationOnly(a.destination.localizedTitle(l10n.localeName)),
                          style: TextStyle(fontSize: 12.sp, height: 1.45, color: subColor)),
                    ],
                  ),
                ),
                Expanded(
                  child: (mapBuilder ?? _googleMap)(
                    context,
                    LatLng(a.destination.lat, a.destination.lng),
                    a.destination.localizedTitle(l10n.localeName),
                  ),
                ),
              ],
            ),
    );
  }

  static Widget _googleMap(BuildContext context, LatLng target, String title) => GoogleMap(
        initialCameraPosition: CameraPosition(target: target, zoom: 12),
        markers: {
          Marker(
            markerId: const MarkerId('destination'),
            position: target,
            infoWindow: InfoWindow(title: title),
          ),
        },
        myLocationButtonEnabled: false,
        zoomControlsEnabled: true,
      );
}
