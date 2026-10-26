import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as maplibre;

import '../../../core/network/map_style.dart';
import '../../../core/theme/app_colors.dart';
import '../../routes/services/route_api_service.dart';

/// Full-screen map of every active starting point, opened from "View on map" in Plan trip. The
/// system's short list is drawn larger and numbered (1 = suggested); tapping a pin shows a card with
/// "Use this starting point", which pops with that point.
class StartingPointMapScreen extends StatefulWidget {
  const StartingPointMapScreen({
    super.key,
    required this.points,
    this.shortlist = const [],
    this.destination,
    this.destinationName,
  });

  /// Every active starting point; those without coordinates are left off the map.
  final List<NearestStartingPointResult> points;

  /// The system's recommendation, suggested first.
  final List<NearestStartingPointResult> shortlist;

  final maplibre.LatLng? destination;
  final String? destinationName;

  @override
  State<StartingPointMapScreen> createState() => _StartingPointMapScreenState();
}

class _StartingPointMapScreenState extends State<StartingPointMapScreen> {
  maplibre.MapLibreMapController? _controller;
  final Map<String, NearestStartingPointResult> _byCircle = {};
  NearestStartingPointResult? _picked;

  List<NearestStartingPointResult> get _mappable =>
      [for (final p in widget.points) if (p.latitude != null && p.longitude != null) p];

  int _rank(NearestStartingPointResult p) => widget.shortlist.indexWhere((s) => s.name == p.name);

  maplibre.LatLng get _center {
    final d = widget.destination;
    if (d != null) return d;
    final pts = _mappable;
    if (pts.isEmpty) return const maplibre.LatLng(11.58, 124.43); // Biliran
    return maplibre.LatLng(pts.first.latitude!, pts.first.longitude!);
  }

  Future<void> _draw() async {
    final map = _controller;
    if (map == null) return;
    map.onCircleTapped.add((circle) {
      final p = _byCircle[circle.id];
      if (p != null && mounted) setState(() => _picked = p);
    });
    // Other points first so the recommended ones are drawn on top.
    final ordered = [..._mappable]..sort((a, b) => (_rank(b) < 0 ? 1 : 0).compareTo(_rank(a) < 0 ? 1 : 0));
    for (final p in ordered) {
      final rank = _rank(p);
      final at = maplibre.LatLng(p.latitude!, p.longitude!);
      final circle = await map.addCircle(maplibre.CircleOptions(
        geometry: at,
        circleRadius: rank >= 0 ? 11 : 7,
        circleColor: rank == 0 ? '#16A34A' : (rank > 0 ? '#1458D4' : '#64748B'),
        circleStrokeWidth: 2,
        circleStrokeColor: '#FFFFFF',
      ));
      _byCircle[circle.id] = p;
      await map.addSymbol(maplibre.SymbolOptions(
        geometry: at,
        textField: rank >= 0 ? '${rank + 1}  ${p.name}' : p.name,
        textSize: rank >= 0 ? 12 : 10,
        textOffset: const Offset(0, 1.6),
        textColor: '#111827',
        textHaloColor: '#FFFFFF',
        textHaloWidth: 1.5,
      ));
    }
    final d = widget.destination;
    if (d != null) {
      await map.addCircle(maplibre.CircleOptions(
        geometry: d,
        circleRadius: 9,
        circleColor: '#DC2626',
        circleStrokeWidth: 2,
        circleStrokeColor: '#FFFFFF',
      ));
      final name = widget.destinationName;
      if (name != null) {
        await map.addSymbol(maplibre.SymbolOptions(
          geometry: d,
          textField: name,
          textSize: 11,
          textOffset: const Offset(0, -1.8),
          textColor: '#7F1D1D',
          textHaloColor: '#FFFFFF',
          textHaloWidth: 1.5,
        ));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final picked = _picked;
    return Scaffold(
      appBar: AppBar(title: const Text('Starting points')),
      body: Stack(
        children: [
          maplibre.MapLibreMap(
            styleString: MapStyle.standard,
            initialCameraPosition: maplibre.CameraPosition(target: _center, zoom: 11),
            onMapCreated: (c) => _controller = c,
            onStyleLoadedCallback: _draw,
          ),
          Positioned(
            left: 12.w,
            right: 12.w,
            top: 10.h,
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.95),
                borderRadius: BorderRadius.circular(12.r),
              ),
              child: Text(
                widget.shortlist.isEmpty
                    ? 'Tap a starting point on the map.'
                    : 'Numbered pins are the system\'s recommendation (1 = suggested). Tap any pin to choose it.',
                style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary),
              ),
            ),
          ),
          if (picked != null)
            Positioned(
              left: 12.w,
              right: 12.w,
              bottom: 16.h,
              child: Container(
                padding: EdgeInsets.all(14.r),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16.r),
                  boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 12)],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(picked.name, style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800)),
                    Text(
                      [
                        picked.type,
                        picked.municipality,
                        if (_rank(picked) >= 0) 'Recommended',
                      ].whereType<String>().where((t) => t.isNotEmpty).join(' · '),
                      style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary),
                    ),
                    SizedBox(height: 10.h),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        onPressed: () => Navigator.pop(context, picked),
                        child: const Text('Use this starting point'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
