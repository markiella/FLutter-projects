import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
// Only used here for the plain LatLng value type carried through `mapBuilder` (and asserted on by
// existing tests) — the actual map rendering below is MapLibre, not Google Maps.
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import 'package:maplibre_gl/maplibre_gl.dart' as maplibre;

import '../../core/network/map_camera_utils.dart';
import '../../core/network/map_style.dart';
import '../../core/services/directions_service.dart';
import '../../core/services/offline_network.dart';
import '../../core/services/route_path_builder.dart';
import '../../core/theme/app_colors.dart';
import '../../data/models/destination_model.dart';
import '../../data/transport/route_option.dart' show RouteOption;
import '../../data/transport/transport_route.dart' show TransportType;
import '../../l10n/app_localizations.dart';
import '../routes/services/route_api_service.dart';

/// What the result screen hands to the map: the tourist's selected origin, the
/// destination, and the route option they picked — all real data.
class RouteMapArgs {
  const RouteMapArgs({
    required this.destination,
    required this.originName,
    this.routeSummary,
    this.route,
  });
  final DestinationItem destination;
  final String          originName;
  final String?         routeSummary;

  /// The selected route option. When present, the map draws THIS option's own legs (road legs
  /// along the real road, boat legs along the admin-traced lane), so every alternative the tourist
  /// picks gets its own lines.
  final RouteOption?    route;
}

/// Map for the itinerary result.
///
/// Draws the SELECTED route option leg by leg when it can (see [RoutePathBuilder]); otherwise
/// shows the destination's real coordinates with a marker. The origin is never substituted with a
/// default location.
class RouteDestinationMapScreen extends StatelessWidget {
  const RouteDestinationMapScreen({super.key, this.args, this.mapBuilder});

  final RouteMapArgs? args;

  /// Injectable for tests (the real map needs a platform view).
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

    final drawsRoute = hasCoords && mapBuilder == null && (a.route?.segments.isNotEmpty ?? false);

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
                      if (!drawsRoute) ...[
                        SizedBox(height: 8.h),
                        Text(l10n.routeMapDestinationOnly(a.destination.localizedTitle(l10n.localeName)),
                            style: TextStyle(fontSize: 12.sp, height: 1.45, color: subColor)),
                      ],
                    ],
                  ),
                ),
                Expanded(
                  child: drawsRoute
                      ? _RouteLineMap(args: a)
                      : (mapBuilder ?? _destinationMap)(
                          context,
                          LatLng(a.destination.lat, a.destination.lng),
                          a.destination.localizedTitle(l10n.localeName),
                        ),
                ),
              ],
            ),
    );
  }

  static Widget _destinationMap(BuildContext context, LatLng target, String title) {
    maplibre.MapLibreMapController? controller;
    return maplibre.MapLibreMap(
      styleString: MapStyle.standard,
      initialCameraPosition: maplibre.CameraPosition(
        target: maplibre.LatLng(target.latitude, target.longitude),
        zoom: 12,
      ),
      onMapCreated: (c) => controller = c,
      onStyleLoadedCallback: () async {
        await controller?.addCircle(maplibre.CircleOptions(
          geometry: maplibre.LatLng(target.latitude, target.longitude),
          circleRadius: 8,
          circleColor: '#1E40AF',
          circleStrokeWidth: 2,
          circleStrokeColor: '#FFFFFF',
        ));
        await controller?.addSymbol(maplibre.SymbolOptions(
          geometry: maplibre.LatLng(target.latitude, target.longitude),
          textField: title,
          textOffset: const Offset(0, -2),
          textColor: '#000000',
          textHaloColor: '#FFFFFF',
          textHaloWidth: 1.5,
        ));
      },
    );
  }
}

/// Draws one route option: solid blue road legs, dashed cyan boat legs, a dot at every stop.
/// The plan is built from the option's own steps, so switching to another alternative and
/// opening the map again shows that alternative's lines, not the previous one's.
class _RouteLineMap extends StatefulWidget {
  const _RouteLineMap({required this.args});
  final RouteMapArgs args;

  @override
  State<_RouteLineMap> createState() => _RouteLineMapState();
}

class _RouteLineMapState extends State<_RouteLineMap> {
  maplibre.MapLibreMapController? _controller;
  RoutePlan? _plan;
  bool _loading = true;
  bool _styleReady = false;
  bool _drawn = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final a = widget.args;
    final dest = LatLng(a.destination.lat, a.destination.lng);
    RoutePlan? plan;
    // Land trips are drawn from the bundled road network first — the main road cut at the junction,
    // then the spur — which needs no internet. Boat trips keep the server's own legs below.
    const seaTypes = {TransportType.boat, TransportType.boatCharter, TransportType.ferry};
    final hasSea = a.route!.segments.any((s) => seaTypes.contains(s.type));
    if (!hasSea) {
      try {
        final path = (await OfflineNetwork.load()).pathBetween(
          a.originName,
          a.destination.title,
          toPosition: LatLng(a.destination.lat, a.destination.lng),
        );
        if (path != null) plan = RoutePlan.fromNetwork(path);
      } catch (_) {
        plan = null;
      }
    }
    if (plan == null) {
      try {
        final points = await RouteApiService().getAllActiveStartingPointsWithCoords();
        final originName = a.originName.trim().toLowerCase();
        NearestStartingPointResult? origin;
        for (final p in points) {
          if (p.name.trim().toLowerCase() == originName) origin = p;
        }
        if (origin != null && origin.latitude != null && origin.longitude != null) {
          final originPt = LatLng(origin.latitude!, origin.longitude!);
          plan = await RoutePathBuilder(directions: DirectionsService(), startingPoints: points).build(
            start: originPt,
            originPoint: originPt,
            originMunicipality: origin.municipality,
            steps: a.route!.segments,
            destinationName: a.destination.title,
            destinationPosition: dest,
            isActive: () => mounted,
          );
        }
      } catch (_) {
        plan = null; // shown as "couldn't draw" below, never an invented line
      }
    }
    if (!mounted) return;
    setState(() {
      _plan = plan;
      _loading = false;
    });
    _drawIfReady();
  }

  static String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

  static const _roadColor = Color(0xFF1E40AF);
  static const _walkColor = Color(0xFF16A34A);
  static const _pakyawColor = Color(0xFFEA580C);
  static const _seaColor = Color(0xFF06B6D4);
  static const _approachColor = Color(0xFF64748B);

  static Color _colorFor(RouteLineKind kind) => switch (kind) {
        RouteLineKind.road => _roadColor,
        RouteLineKind.walk => _walkColor,
        RouteLineKind.pakyaw => _pakyawColor,
        RouteLineKind.sea => _seaColor,
        RouteLineKind.approach => _approachColor,
      };

  Future<void> _drawIfReady() async {
    final map = _controller;
    final plan = _plan;
    if (!_styleReady || map == null || plan == null || _drawn) return;
    _drawn = true;
    try {
      final unverified = <List<LatLng>>[];
      for (final seg in plan.segs.where((g) => !g.isSea)) {
        final raw = plan.points.sublist(seg.start, seg.end + 1);
        final color = _colorFor(seg.kind);
        await map.addLine(maplibre.LineOptions(
            geometry: raw.map((p) => maplibre.LatLng(p.latitude, p.longitude)).toList(),
            lineColor: _hex(color),
            lineOpacity: 0.25,
            lineWidth: 12));
        if (seg.unverified) {
          unverified.add(raw); // dashed layer below instead of the solid line
          continue;
        }
        await map.addLine(maplibre.LineOptions(
            geometry: raw.map((p) => maplibre.LatLng(p.latitude, p.longitude)).toList(),
            lineColor: _hex(color),
            lineWidth: 5));
      }
      if (unverified.isNotEmpty) {
        await map.addGeoJsonSource('route-unverified', {
          'type': 'Feature',
          'properties': <String, dynamic>{},
          'geometry': {
            'type': 'MultiLineString',
            'coordinates': [
              for (final l in unverified) l.map((p) => [p.longitude, p.latitude]).toList(),
            ],
          },
        });
        await map.addLineLayer(
          'route-unverified',
          'route-unverified-line',
          maplibre.LineLayerProperties(
            lineColor: _hex(_walkColor),
            lineWidth: 4,
            lineCap: 'round',
            lineJoin: 'round',
            lineDasharray: const [2, 2],
          ),
        );
      }
      final sea = plan.seaLines;
      if (sea.isNotEmpty) {
        await map.addGeoJsonSource('route-sea', {
          'type': 'Feature',
          'properties': <String, dynamic>{},
          'geometry': {
            'type': 'MultiLineString',
            'coordinates': [
              for (final l in sea) l.map((p) => [p.longitude, p.latitude]).toList(),
            ],
          },
        });
        await map.addLineLayer(
          'route-sea',
          'route-sea-line',
          maplibre.LineLayerProperties(
            lineColor: '#06B6D4',
            lineWidth: 4,
            lineCap: 'round',
            lineJoin: 'round',
            lineDasharray: const [4, 2, 1, 2],
          ),
        );
      }
      // A dot at the start, every leg boundary (ports/terminals) and the destination.
      final stops = <int>{0, plan.points.length - 1, for (final g in plan.segs) g.end};
      for (final i in stops) {
        final p = plan.points[i];
        final last = i == plan.points.length - 1;
        await map.addCircle(maplibre.CircleOptions(
          geometry: maplibre.LatLng(p.latitude, p.longitude),
          circleRadius: last ? 8 : 5,
          circleColor: last ? '#DC2626' : '#FFFFFF',
          circleStrokeWidth: 2,
          circleStrokeColor: '#1E40AF',
        ));
      }
      await flyToBounds(
        map,
        plan.points.map((p) => maplibre.LatLng(p.latitude, p.longitude)).toList(),
        padding: 60,
      );
    } catch (_) {
      // Drawing is best-effort — the base map still shows.
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.args;
    final dest = maplibre.LatLng(a.destination.lat, a.destination.lng);
    final plan = _plan;
    return Stack(
      children: [
        maplibre.MapLibreMap(
          styleString: MapStyle.standard,
          initialCameraPosition: maplibre.CameraPosition(target: dest, zoom: 10),
          onMapCreated: (c) => _controller = c,
          onStyleLoadedCallback: () {
            _styleReady = true;
            _drawIfReady();
          },
        ),
        Positioned(
          left: 12.w,
          right: 12.w,
          bottom: 12.h,
          child: Container(
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.94),
              borderRadius: BorderRadius.circular(12.r),
            ),
            child: _loading
                ? Row(children: [
                    SizedBox(width: 14.sp, height: 14.sp, child: const CircularProgressIndicator(strokeWidth: 2)),
                    SizedBox(width: 10.w),
                    Text('Drawing this route…', style: TextStyle(fontSize: 12.sp)),
                  ])
                : plan == null
                    ? Text("Couldn't draw this route's lines (check your connection). Showing the destination only.",
                        style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary))
                    : _Legend(plan: plan),
          ),
        ),
      ],
    );
  }
}

/// Which line colours this route uses, plus where to leave the main road.
class _Legend extends StatelessWidget {
  const _Legend({required this.plan});
  final RoutePlan plan;

  @override
  Widget build(BuildContext context) {
    final kinds = {for (final g in plan.segs) g.kind};
    final unverified = plan.segs.any((g) => g.unverified);
    Widget item(Widget swatch, String label) => Row(mainAxisSize: MainAxisSize.min, children: [
          swatch,
          SizedBox(width: 6.w),
          Text(label, style: TextStyle(fontSize: 12.sp)),
        ]);
    Widget bar(Color c) => Container(width: 22.w, height: 4.h, color: c);
    Widget dashes(Color c) => Text('- - -',
        style: TextStyle(fontSize: 14.sp, color: c, fontWeight: FontWeight.w900));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Wrap(spacing: 16.w, runSpacing: 4.h, children: [
          if (kinds.contains(RouteLineKind.road))
            item(bar(_RouteLineMapState._roadColor), 'Bus / van / multicab'),
          if (kinds.contains(RouteLineKind.pakyaw))
            item(bar(_RouteLineMapState._pakyawColor), 'Tricycle / habal-habal'),
          if (kinds.contains(RouteLineKind.walk)) item(bar(_RouteLineMapState._walkColor), 'Walk'),
          if (kinds.contains(RouteLineKind.sea)) item(dashes(_RouteLineMapState._seaColor), 'Boat'),
          if (unverified) item(dashes(_RouteLineMapState._walkColor), 'Path not yet verified'),
        ]),
        if (plan.junctionName != null)
          Padding(
            padding: EdgeInsets.only(top: 4.h),
            child: Text('Get off the main road at ${plan.junctionName}.',
                style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w600)),
          ),
      ],
    );
  }
}
