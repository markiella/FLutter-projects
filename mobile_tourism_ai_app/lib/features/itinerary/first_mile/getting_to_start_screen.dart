import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:maplibre_gl/maplibre_gl.dart' as maplibre;
import 'package:provider/provider.dart';

import '../../../core/network/map_camera_utils.dart';
import '../../../core/network/map_style.dart';
import '../../../core/router/app_router.dart';
import '../../../core/services/directions_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../routes/services/route_api_service.dart';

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

  // The starting point can be changed by the tourist (e.g. wait at a waiting shed instead of the
  // nearest terminal) — every starting point leads to the same chosen destination.
  late String _startName = widget.startName;
  late LatLng _startLatLng = widget.startLatLng;
  late TransitionPayload _payload = widget.payload;
  List<NearestStartingPointResult> _alternatives = [];

  // Road geometry from the tourist to the starting point (OSRM) — null until fetched / if offline.
  List<LatLng>? _roadLine;
  maplibre.MapLibreMapController? _map;
  bool _styleReady = false;

  // Access-mode speeds v(m) in km/h (thesis Table 4.6). These are the paper's defaults; the
  // admin-editable values from `GET /recommendations/parameters` replace them once loaded.
  double _walkKmh = 4.8;
  double _sikadKmh = 10.0;
  double _motorcycleKmh = 40.0;

  Future<void> _loadSpeeds() async {
    final params = await RouteApiService().getAlgorithmParameters();
    final speeds = params?['speeds'];
    if (speeds is! Map) return;
    double? pick(String key) => (speeds[key] as num?)?.toDouble();
    _walkKmh = pick('walking') ?? _walkKmh;
    _sikadKmh = pick('sikadSikad') ?? _sikadKmh;
    _motorcycleKmh = pick('motorcycle') ?? _motorcycleKmh;
  }

  @override
  void initState() {
    super.initState();
    _loadSpeeds().whenComplete(_load);
    _loadAlternatives();
  }

  /// Nearby starting points that have a route to this destination — the choices in "Change".
  Future<void> _loadAlternatives() async {
    try {
      final dest = context.read<TouristDestinationRepository>()
          .findFor(id: widget.payload.destinationId, name: widget.payload.destinationName);
      final backendId = dest?.backendId;
      if (backendId == null) return;
      final api = RouteApiService();
      final reachable = await api.getReachableStartingPoints(
        latitude: widget.userLatLng.latitude,
        longitude: widget.userLatLng.longitude,
        destinationId: backendId,
        limit: 25,
      );
      final all = await api.getAllActiveStartingPointsWithCoords();
      final types = {for (final p in all) p.name.toLowerCase(): p.type};
      final withType = reachable
          .where((r) => r.latitude != null && r.longitude != null)
          .map((r) => NearestStartingPointResult(
                name: r.name,
                municipality: r.municipality,
                distanceKm: r.distanceKm,
                latitude: r.latitude,
                longitude: r.longitude,
                type: types[r.name.toLowerCase()],
              ))
          .toList();
      if (mounted) setState(() => _alternatives = withType);
    } catch (_) {
      // No alternatives list — the tourist can still continue with the suggested starting point.
    }
  }

  Future<void> _changeStart(NearestStartingPointResult p) async {
    Navigator.of(context).pop();
    setState(() {
      _startName = p.name;
      _startLatLng = LatLng(p.latitude!, p.longitude!);
      _payload = _payload.copyWith(
        originName: p.name,
        originResolvedByGps: true,
        originLatitude: p.latitude,
        originLongitude: p.longitude,
      );
      _options = null;
      _roadLine = null;
    });
    await _load();
  }

  void _showChangeSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.7),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: EdgeInsets.fromLTRB(20.w, 18.h, 20.w, 4.h),
                child: Text('Choose where to start', style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w800)),
              ),
              Padding(
                padding: EdgeInsets.fromLTRB(20.w, 0, 20.w, 8.h),
                child: Text('Terminals, ports and waiting sheds near you — all lead to ${widget.payload.destinationName}.',
                    style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
              ),
              Flexible(
                child: _alternatives.isEmpty
                    ? Padding(
                        padding: EdgeInsets.all(20.r),
                        child: Text('No other starting points available right now.',
                            style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
                      )
                    : ListView(
                        shrinkWrap: true,
                        children: [
                          for (final p in _alternatives)
                            ListTile(
                              leading: Icon(_typeIcon(p.type), color: AppColors.primary),
                              title: Text(p.name, style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w700)),
                              subtitle: Text('${p.type ?? 'Starting point'} · ${p.municipality}',
                                  style: TextStyle(fontSize: 11.5.sp)),
                              trailing: Text('${p.distanceKm.toStringAsFixed(1)} km',
                                  style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700)),
                              selected: p.name == _startName,
                              onTap: () => _changeStart(p),
                            ),
                        ],
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  static IconData _typeIcon(String? type) {
    switch ((type ?? '').toLowerCase()) {
      case 'main terminal': return Icons.directions_bus_rounded;
      case 'sub terminal': return Icons.two_wheeler_rounded;
      case 'port': return Icons.directions_boat_rounded;
      case 'waiting shed': return Icons.holiday_village_outlined;
      default: return Icons.place_rounded;
    }
  }

  /// Draws the road from the tourist to the starting point (a straight grey line only as an
  /// offline fallback), plus a dot at each end.
  Future<void> _drawMap() async {
    final map = _map;
    if (map == null || !_styleReady) return;
    try {
      await map.clearLines();
      await map.clearCircles();
      final road = _roadLine;
      final pts = (road != null && road.length > 1) ? road : [widget.userLatLng, _startLatLng];
      final ml = pts.map((p) => maplibre.LatLng(p.latitude, p.longitude)).toList();
      await map.addLine(maplibre.LineOptions(geometry: ml, lineColor: '#3B82F6', lineOpacity: 0.25, lineWidth: 12));
      await map.addLine(maplibre.LineOptions(
          geometry: ml, lineColor: road != null ? '#1E40AF' : '#64748B', lineWidth: 5));
      await map.addCircle(maplibre.CircleOptions(
          geometry: maplibre.LatLng(widget.userLatLng.latitude, widget.userLatLng.longitude),
          circleRadius: 7, circleColor: '#2563EB', circleStrokeWidth: 3, circleStrokeColor: '#FFFFFF'));
      await map.addCircle(maplibre.CircleOptions(
          geometry: maplibre.LatLng(_startLatLng.latitude, _startLatLng.longitude),
          circleRadius: 8, circleColor: '#DC2626', circleStrokeWidth: 3, circleStrokeColor: '#FFFFFF'));
      await flyToBounds(map, ml, padding: 50);
    } catch (_) {}
  }

  Future<void> _load() async {
    final straightLineMeters = Geolocator.distanceBetween(
      widget.userLatLng.latitude, widget.userLatLng.longitude,
      _startLatLng.latitude, _startLatLng.longitude,
    );

    final walking = await _directions.getRouteSummary(
      origin: widget.userLatLng, destination: _startLatLng, profile: 'walking',
    );
    final driving = await _directions.getRouteSummary(
      origin: widget.userLatLng, destination: _startLatLng, profile: 'driving',
    );
    final line = await _directions.getDrivingRoute(origin: widget.userLatLng, destination: _startLatLng);

    // Thesis Stage 5: the distance comes from the road network (walking server for walking,
    // driving server for the others); the time is always distance ÷ the mode's speed v(m). With no
    // server the straight-line distance is used and labelled as such.
    _FirstMileOption buildOption(_FirstMileMode mode, DirectionsSummary? real, double kmh) {
      final meters = real?.distanceMeters ?? straightLineMeters;
      return _FirstMileOption(
        mode: mode,
        distanceMeters: meters,
        durationMinutes: (meters / 1000 / kmh * 60).round().clamp(1, 1440),
        isApprox: real == null,
      );
    }

    if (!mounted) return;
    _roadLine = line;
    setState(() {
      _options = [
        buildOption(_FirstMileMode.walk, walking, _walkKmh),
        // Sikad-sikad follows the same roads as other vehicles (F8), so it shares driving's
        // road distance — only the speed differs from the motorcycle.
        buildOption(_FirstMileMode.sikadSikad, driving, _sikadKmh),
        buildOption(_FirstMileMode.motorcycle, driving, _motorcycleKmh),
      ];
    });
    _drawMap();
  }

  void _continue() {
    context.push(AppRouter.generating, extra: _payload);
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
          'Getting to $_startName',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16.sp, color: AppColors.textPrimary),
        ),
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              padding: EdgeInsets.all(20.w),
              children: [
                // Road from you to the starting point
                ClipRRect(
                  borderRadius: BorderRadius.circular(16.r),
                  child: SizedBox(
                    height: 200.h,
                    child: maplibre.MapLibreMap(
                      styleString: MapStyle.standard,
                      initialCameraPosition: maplibre.CameraPosition(
                        target: maplibre.LatLng(widget.userLatLng.latitude, widget.userLatLng.longitude),
                        zoom: 14,
                      ),
                      onMapCreated: (c) => _map = c,
                      onStyleLoadedCallback: () {
                        _styleReady = true;
                        _drawMap();
                      },
                    ),
                  ),
                ),
                SizedBox(height: 14.h),
                // Starting point + change
                Container(
                  padding: EdgeInsets.all(12.r),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14.r),
                    border: Border.all(color: AppColors.divider),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.flag_rounded, color: const Color(0xFFDC2626), size: 20.sp),
                      SizedBox(width: 10.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Starting point', style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                            Text(_startName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w800)),
                          ],
                        ),
                      ),
                      TextButton(onPressed: _showChangeSheet, child: const Text('Change')),
                    ],
                  ),
                ),
                SizedBox(height: 18.h),
                Text(
                  'How are you getting there?',
                  style: TextStyle(fontSize: 18.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
                ),
                SizedBox(height: 4.h),
                Text(
                  'Pick whichever is easiest — one-way streets can make riding longer than walking.',
                  style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary),
                ),
                SizedBox(height: 16.h),
                if (options == null)
                  const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
                else
                  for (final opt in options)
                    Padding(
                      padding: EdgeInsets.only(bottom: 12.h),
                      child: _FirstMileCard(
                        option: opt,
                        selected: _selected == opt.mode,
                        onTap: () => setState(() => _selected = opt.mode),
                      ),
                    ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(20.w, 0, 20.w, 20.h),
            child: SizedBox(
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
          ),
        ],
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
                    '${option.distanceLabel} · ${option.durationLabel}${option.isApprox ? ' · straight-line distance' : ''}',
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
