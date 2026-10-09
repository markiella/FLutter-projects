import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
// Only used here for the plain LatLng/LatLngBounds value types still threaded through this
// screen's own route-geometry math (bearing, bounds-fitting, the travel-dot painter) — the actual
// map rendering below is Mapbox, not Google Maps.
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng, LatLngBounds;
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;
import 'package:geolocator/geolocator.dart';
import 'package:lottie/lottie.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/router/app_router.dart';
import '../../../core/services/directions_service.dart';
import '../../../core/services/location_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../data/models/destination_model.dart';
import '../../../widgets/ambient/ambient_glow.dart';
import '../advisories/services/advisory_api_service.dart';
import '../destinations/repositories/destination_repository.dart';
import '../destinations/services/destination_api_service.dart';
import '../home/widgets/travel_advisory_section.dart' show TravelAdvisory;


// ─────────────────────────────────────────────────────────────────────────────
// Data models
// ─────────────────────────────────────────────────────────────────────────────

enum _SpotCategory {
  beach,
  waterfall,
  island,
  mountain,
  culture;

  String get label {
    switch (this) {
      case _SpotCategory.beach:     return 'Beach';
      case _SpotCategory.waterfall: return 'Waterfall';
      case _SpotCategory.island:    return 'Island';
      case _SpotCategory.mountain:  return 'Mountain';
      case _SpotCategory.culture:   return 'Culture';
    }
  }

  Color get color {
    switch (this) {
      case _SpotCategory.beach:     return const Color(0xFF3B82F6); // ocean blue
      case _SpotCategory.waterfall: return const Color(0xFF06B6D4); // cyan
      case _SpotCategory.island:    return const Color(0xFF0D9488); // teal
      case _SpotCategory.mountain:  return const Color(0xFF10B981); // green
      case _SpotCategory.culture:   return const Color(0xFFF97316); // orange
    }
  }

  IconData get icon {
    switch (this) {
      case _SpotCategory.beach:     return Icons.beach_access_rounded;
      case _SpotCategory.waterfall: return Icons.water_rounded;
      case _SpotCategory.island:    return Icons.holiday_village_rounded;
      case _SpotCategory.mountain:  return Icons.terrain_rounded;
      case _SpotCategory.culture:   return Icons.museum_rounded;
    }
  }

}

/// A Biliran tourist destination with full metadata for the map UI.
class _Destination {
  const _Destination({
    required this.id,
    required this.name,
    required this.tagline,
    required this.description,
    required this.position,
    required this.category,
    required this.fare,
    required this.duration,
    required this.providers,
    required this.advisoryLevel, // 0=none 1=info 2=moderate 3=high
    this.isHiddenGem = false,
    this.imageAsset,
    this.backendId,
  });

  final String         id;
  final String         name;
  final String         tagline;
  final String         description;
  final LatLng         position;
  final _SpotCategory  category;
  final String         fare;
  final String         duration;
  final int            providers;
  final int            advisoryLevel;
  final bool           isHiddenGem;
  final String?        imageAsset;

  /// The real backend Mongo `_id`, when known — `id` above is this screen's own local/display id,
  /// not necessarily the same value (see `_destinationFromItem`). Needed for F11's sea-crossing
  /// lookup, which calls the real `/destinations/:id/sea-crossing` endpoint.
  final String?        backendId;
}

/// This screen's own marker data — decoupled from any map SDK's marker type. [iconBytes] is raw
/// PNG image bytes (from `_buildCustomMarker`/`_buildUserLocationMarker`), registered with Mapbox
/// as a named style image the first time it's used, then referenced by [id] from then on.
class _MarkerData {
  const _MarkerData({
    required this.id,
    required this.position,
    required this.iconBytes,
    this.alpha = 1.0,
    this.zIndex = 0,
  });
  final String   id;
  final LatLng   position;
  final Uint8List iconBytes;
  final double   alpha;
  final int      zIndex;
}

/// This screen's own polyline-layer data — one of possibly several stacked layers (glow + core
/// line, land + sea) sharing the same [id] semantics the old `PolylineId` values had.
class _PolylineData {
  const _PolylineData({
    required this.id,
    required this.points,
    required this.color,
    required this.width,
    this.dashed = false,
  });
  final String       id;
  final List<LatLng> points;
  final Color        color;
  final double       width;
  final bool         dashed; // Mapbox's simple annotation API has no dash pattern — rendered solid.
}

// Destination dataset is loaded dynamically from TouristDestinationRepository (MongoDB REST API)

// Route waypoints, legs, and metadata are calculated dynamically from active API destinations and live device GPS coordinates

// ─────────────────────────────────────────────────────────────────────────────
// Main Screen
// ─────────────────────────────────────────────────────────────────────────────

/// Premium interactive tourism exploration map for BiliRoute.
///
/// Features:
///   • Google Maps base tiles (real satellite/terrain view)
///   • Custom animated destination markers with category color-coding
///   • Tappable destination preview cards with glassmorphism design
///   • Animated polyline drawing (land = solid glow, sea = dashed)
///   • Floating quick-action buttons (Locate Me, Routes, Advisory, Explore)
///   • Static map advisory overlays (rain, waves, landslide)
///   • Smart system status chip (simulated AI feedback)
///   • Expandable route summary panel with full leg breakdown
///   • Hidden Gem badges for discoverable spots
///
/// PROTOTYPE: All data is static mock. No live APIs required.
class MapPreviewScreen extends StatefulWidget {
  const MapPreviewScreen({super.key, this.navClearance = 0, this.initialDestinationId});
  final double navClearance;

  /// When set, the matching destination is auto-selected the first time it appears in the loaded
  /// destination list — the same effect as the tourist tapping its marker, including the real
  /// Mapbox driving route + flythrough. Used by Personal Transpo (PlanTripScreen) to jump straight
  /// into navigation for a destination chosen before the map even loaded, instead of requiring a
  /// manual tap once here.
  final String? initialDestinationId;

  @override
  State<MapPreviewScreen> createState() => _MapPreviewScreenState();
}

class _MapPreviewScreenState extends State<MapPreviewScreen>
    with TickerProviderStateMixin {

  mb.MapboxMap? _mapController;
  mb.PointAnnotationManager?   _pointManager;
  mb.PolylineAnnotationManager? _polylineManager;

  // Mapbox's annotation API is imperative (create/delete calls), not a declarative widget prop
  // like Google Maps' `markers:`/`polylines:` — these sets are this screen's own source-of-truth
  // data model (also what `_TopBar`'s marker count etc. read), pushed to the map via `_syncMarkers`/
  // `_syncPolylines` after every mutation instead of being handed straight to a map widget.
  final Set<_MarkerData>   _markers   = {};
  final List<_PolylineData> _polylines = [];

  bool _mapReady      = false;
  bool _mapError      = false;
  bool _showRoutes    = true;

  // Real GPS Location Service & position state
  final LocationService  _locationService  = LocationService();
  final DirectionsService _directionsService = DirectionsService();
  Position? _userPosition;
  StreamSubscription<Position>? _positionStreamSub;
  Uint8List? _userLocationIcon;
  // Kept out of `_markers`/`_syncMarkers()` on purpose: the GPS stream can fire several times a
  // second, and `_syncMarkers()` deletes+recreates every annotation on the map. Routing user-location
  // updates through it was flickering every destination marker on each GPS tick. This annotation is
  // created once and moved in place via `PointAnnotationManager.update()` instead.
  mb.PointAnnotation? _userAnnotation;
  static const _userMarkerIconId = 'user_location_icon';

  // Dynamic REST API destinations state (from TouristDestinationRepository / MongoDB)
  List<_Destination> _activeDestinations = [];

  // Selected destination (null = none)
  _Destination?     _selectedDestination;
  TransitionPayload? _pendingRoutePayload;

  // True only once the route draw for `_selectedDestination` has finished — the floating card
  // waits for this instead of appearing the instant a marker/destination is selected, so the road
  // polyline reveal isn't sharing attention with it. See `_selectDestination`.
  bool _destinationCardVisible = false;

  // Current per-destination route points
  List<LatLng> _currentRoutePoints = [];

  // F11 step 5 — "download the route as an image" (Personal Transpo only).
  bool _downloadingRouteImage = false;

  // Hybrid / satellite map mode. (The old custom Google-style JSON — assets/map_style.json — has
  // no Mapbox equivalent; Mapbox's own named styles below replace it instead of trying to convert
  // an incompatible style-spec format.)
  bool _hybridMode = false;

  // Sea glow alpha (driven by _pulseController for shimmer)
  double _seaGlowAlpha = 0.0;

  // Pre-built icon cache: id → (normalIcon, selectedIcon), as raw PNG bytes — registered with the
  // map as named style images (`map.style.addImage`) the first time each is used, then referenced
  // by id from PointAnnotationOptions.iconImage.
  final Map<String, Uint8List> _normalIcons   = {};
  final Map<String, Uint8List> _selectedIcons = {};
  final Set<String> _registeredStyleImages = {};

  // Quick action active states
  bool _locateActive  = false;
  bool _routesActive  = false;  // starts clean (no full overview route)

  // Auto-select guard for `widget.initialDestinationId` (Personal Transpo deep-link) — fires once,
  // the first time the matching destination appears in the loaded list.
  bool _initialSelectionDone = false;

  // Smart status chip
  String _statusText = 'Exploring Biliran destinations...';
  int    _statusIndex = 0;

  // Animation controllers
  late final AnimationController _panelController;
  late final AnimationController _pulseController;     // marker pulse + sea glow
  late final AnimationController _waveController;      // sea wave shimmer
  late final AnimationController _statusController;    // status chip fade
  late final AnimationController _routeTravelCtrl;     // travel dot along route

  static const _statusMessages = [
    'Exploring Biliran destinations...',
    'Checking sea route availability...',
    'Analyzing nearby attractions...',
    'Verifying local providers...',
    'Computing optimal travel paths...',
  ];

  static final _initialCamera = mb.CameraOptions(
    center:  mb.Point(coordinates: mb.Position(124.3400, 11.5900)),
    zoom:    11.2,
    pitch:   40.0,
    bearing: 10.0,
  );

  @override
  void initState() {
    super.initState();

    _panelController = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 380),
    );

    _pulseController = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 1800),
    )..repeat(reverse: true);

    // Drive sea glow alpha from pulse controller
    _pulseController.addListener(() {
      if (mounted && _currentRoutePoints.isNotEmpty) {
        setState(() => _seaGlowAlpha = _pulseController.value);
      }
    });

    _waveController = AnimationController(
      vsync:    this,
      duration: const Duration(seconds: 3),
    )..repeat();

    _statusController = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 600),
      value:    1.0,
    );

    _routeTravelCtrl = AnimationController(
      vsync:    this,
      duration: const Duration(seconds: 8),
    );

    _startStatusCycle();

    // Check & request phone location on init
    _initUserLocation();

    if (kIsWeb) {
      setState(() => _mapReady = true);
    } else {
      Future.delayed(const Duration(seconds: 8), () {
        if (mounted && !_mapReady) setState(() => _mapError = true);
      });
    }
  }

  /// Initializes device location and requests GPS permissions
  Future<void> _initUserLocation({bool userInitiated = false}) async {
    _userLocationIcon ??= await _buildUserLocationMarker();

    final result = await _locationService.getCurrentPosition();
    if (!mounted) return;

    if (result.isSuccess && result.position != null) {
      final pos = result.position!;
      setState(() => _userPosition = pos);
      _updateUserMarker(pos);

      // Skip the "center on me" camera move when a Personal Transpo deep-link destination is
      // still waiting on this very GPS fix to fire — otherwise this camera move plays, then the
      // route draw's own camera moves immediately override it, a pointless flash. The route draw
      // (triggered below) does its own, better camera work (fly to midpoint, then fit the route).
      final hasPendingAutoSelect =
          widget.initialDestinationId != null && !_initialSelectionDone;
      if (!hasPendingAutoSelect) {
        await _flyTo(target: LatLng(pos.latitude, pos.longitude), zoom: 14.5, tilt: 30.0);
      }

      _subscribeToPositionStream();
      // GPS just became available — this may be the thing the Personal Transpo deep-link
      // (`widget.initialDestinationId`) was still waiting on (it needs a known origin to draw a
      // real route; firing before GPS resolves would silently skip the route draw entirely).
      _maybeAutoSelectInitialDestination();
    } else {
      // Show user-facing feedback banner/snackbar (no mock fallback!)
      if (mounted) {
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Location unavailable: ${result.message}'),
            backgroundColor: AppColors.danger,
            duration: const Duration(seconds: 5),
            action: SnackBarAction(
              label: 'Retry',
              textColor: Colors.white,
              onPressed: () => _initUserLocation(userInitiated: true),
            ),
          ),
        );
      }
    }
  }

  /// Subscribes to Geolocator position stream for live movement updates
  void _subscribeToPositionStream() {
    _positionStreamSub?.cancel();
    _positionStreamSub = _locationService.getPositionStream().listen(
      (Position position) {
        if (!mounted) return;
        setState(() => _userPosition = position);
        _updateUserMarker(position);
      },
      onError: (_) {},
    );
  }

  /// Moves the dedicated user-location annotation in place. Deliberately does NOT touch
  /// `_markers`/`_syncMarkers()` — see the `_userAnnotation` field comment for why.
  Future<void> _updateUserMarker(Position position) async {
    final icon = _userLocationIcon;
    final pm = _pointManager;
    if (icon == null || pm == null) return;
    try {
      final iconId = await _registerIcon(_userMarkerIconId, icon);
      final point = mb.Point(
        coordinates: mb.Position(position.longitude, position.latitude),
      );
      final existing = _userAnnotation;
      if (existing == null) {
        _userAnnotation = await pm.create(mb.PointAnnotationOptions(
          geometry: point,
          iconImage: iconId,
          iconAnchor: mb.IconAnchor.CENTER,
          symbolSortKey: 10,
        ));
      } else {
        existing.geometry = point;
        await pm.update(existing);
      }
    } catch (e, st) {
      debugPrint('[Map] _updateUserMarker failed: $e\n$st');
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncDestinationsFromRepo();
  }

  void _syncDestinationsFromRepo() {
    final repo = context.watch<TouristDestinationRepository>();
    // The repository already returns labeled offline samples on failure; an empty
    // list here means the server has no published destinations.
    final items = repo.destinations;

    final mapped = items.map((item) => _destinationFromItem(item)).toList();

    if (mapped.length != _activeDestinations.length ||
        !_areDestinationsEqual(_activeDestinations, mapped)) {
      _activeDestinations = mapped;
      if (_mapReady) {
        _runMapAnimations();
      }
    }
  }

  static bool _areDestinationsEqual(List<_Destination> a, List<_Destination> b) {
    if (a.length != b.length) return false;
    for (int i = 0; i < a.length; i++) {
      if (a[i].id != b[i].id) return false;
    }
    return true;
  }

  static _Destination _destinationFromItem(DestinationItem item) {
    return _Destination(
      id: item.id,
      name: item.title,
      tagline: '${item.category} · ${item.municipality}',
      description: item.description,
      position: LatLng(item.lat, item.lng),
      category: _parseSpotCategory(item.category),
      fare: item.estimatedFare > 0 ? '₱ ${item.estimatedFare}' : '₱ Free',
      duration: item.travelTime.isNotEmpty ? item.travelTime : '—',
      providers: 3,
      advisoryLevel: 0,
      isHiddenGem: !item.isFieldVerified,
      imageAsset: item.imageAsset,
      backendId: item.backendId,
    );
  }

  static _SpotCategory _parseSpotCategory(String catStr) {
    switch (catStr.toLowerCase()) {
      case 'beach':
        return _SpotCategory.beach;
      case 'waterfall':
      case 'falls':
        return _SpotCategory.waterfall;
      case 'island':
        return _SpotCategory.island;
      case 'mountain':
      case 'forest':
        return _SpotCategory.mountain;
      case 'culture':
      case 'historical':
      default:
        return _SpotCategory.culture;
    }
  }

  void _startStatusCycle() {
    Future.doWhile(() async {
      await Future.delayed(const Duration(seconds: 3));
      if (!mounted) return false;
      // Fade out
      await _statusController.animateTo(0,
          duration: const Duration(milliseconds: 300));
      if (!mounted) return false;
      setState(() {
        _statusIndex = (_statusIndex + 1) % _statusMessages.length;
        _statusText  = _statusMessages[_statusIndex];
      });
      // Fade in
      await _statusController.animateTo(1,
          duration: const Duration(milliseconds: 300));
      return mounted;
    });
  }

  @override
  void dispose() {
    _positionStreamSub?.cancel();
    _mapController?.dispose();
    _panelController.dispose();
    _pulseController.dispose();
    _waveController.dispose();
    _statusController.dispose();
    _routeTravelCtrl.dispose();
    super.dispose();
  }

  // ── Custom marker builder ────────────────────────────────────────────────────

  /// Loads [path] (a network URL or a bundled asset path) as a decoded [ui.Image] for use
  /// inside a marker pin. Returns null — never a placeholder/fabricated image — if [path] is
  /// absent or fails to load within a short timeout, so callers always have a graceful
  /// icon-glyph fallback.
  static Future<ui.Image?> _loadMarkerPhoto(String? path) async {
    if (path == null || path.isEmpty) return null;
    try {
      final ImageProvider provider =
          path.startsWith('http') ? NetworkImage(path) : AssetImage(path);
      final completer = Completer<ui.Image>();
      final stream = provider.resolve(const ImageConfiguration());
      late final ImageStreamListener listener;
      listener = ImageStreamListener(
        (info, _) {
          if (!completer.isCompleted) completer.complete(info.image);
          stream.removeListener(listener);
        },
        onError: (err, st) {
          if (!completer.isCompleted) completer.completeError(err);
          stream.removeListener(listener);
        },
      );
      stream.addListener(listener);
      return await completer.future.timeout(const Duration(seconds: 6));
    } catch (_) {
      return null;
    }
  }

  /// Draws a premium round marker.
  /// [isSelected] = true → larger circle + bold white glow ring.
  /// [photo] — the destination's own real image, clipped into the circle, when available.
  /// Falls back to the plain category-color + icon-glyph pin when it isn't.
  static Future<Uint8List> _buildCustomMarker(
    _SpotCategory cat, {
    bool isSelected = false,
    ui.Image? photo,
  }) async {
    final r        = isSelected ? 36.0 : 30.0;  // circle radius
    final size     = isSelected ? 100.0 : 88.0; // canvas size
    const iconSize = 22.0;

    final recorder = ui.PictureRecorder();
    final canvas   = Canvas(recorder);

    // ── Drop shadow ──────────────────────────────────────────────────────────
    canvas.drawCircle(
      Offset(size / 2, r + 4),
      r,
      Paint()
        ..color      = Colors.black.withValues(alpha: isSelected ? 0.32 : 0.22)
        ..maskFilter = MaskFilter.blur(BlurStyle.normal, isSelected ? 10 : 6),
    );

    // ── Outer glow ring (selected only) ─────────────────────────────────────
    if (isSelected) {
      canvas.drawCircle(
        Offset(size / 2, r),
        r + 7,
        Paint()
          ..color      = cat.color.withValues(alpha: 0.30)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8),
      );
    }

    // ── Filled circle ────────────────────────────────────────────────────────
    final circleCenter = Offset(size / 2, r);
    canvas.drawCircle(
      circleCenter,
      r,
      Paint()..color = cat.color,
    );

    // ── White ring ───────────────────────────────────────────────────────────
    canvas.drawCircle(
      circleCenter,
      r,
      Paint()
        ..color       = Colors.white.withValues(alpha: isSelected ? 0.75 : 0.35)
        ..style       = PaintingStyle.stroke
        ..strokeWidth = isSelected ? 3.5 : 2.5,
    );

    // ── Real destination photo, when available — clipped into the circle ─────
    if (photo != null) {
      canvas.save();
      canvas.clipPath(
        Path()..addOval(Rect.fromCircle(center: circleCenter, radius: r - 3)),
      );
      paintImage(
        canvas: canvas,
        rect:   Rect.fromCircle(center: circleCenter, radius: r - 3),
        image:  photo,
        fit:    BoxFit.cover,
      );
      canvas.restore();
    } else {
      // ── Fallback: category icon via TextPainter ─────────────────────────────
      final iconPainter = TextPainter(textDirection: TextDirection.ltr);
      iconPainter.text = TextSpan(
        text:  String.fromCharCode(cat.icon.codePoint),
        style: TextStyle(
          fontSize:   iconSize,
          fontFamily: cat.icon.fontFamily,
          package:    cat.icon.fontPackage,
          color:      Colors.white,
          fontWeight: FontWeight.w700,
        ),
      );
      iconPainter.layout();
      iconPainter.paint(
        canvas,
        Offset(
          circleCenter.dx - iconPainter.width / 2,
          circleCenter.dy - iconPainter.height / 2,
        ),
      );
    }

    // ── Pin tail ─────────────────────────────────────────────────────────────
    final path = Path()
      ..moveTo(size / 2 - 6, r * 1.75)
      ..lineTo(size / 2 + 6, r * 1.75)
      ..lineTo(size / 2,     r * 2.05)
      ..close();
    canvas.drawPath(path, Paint()..color = cat.color);

    // ── White dot at pin tip ─────────────────────────────────────────────────
    canvas.drawCircle(
      Offset(size / 2, r * 2.10),
      3.5,
      Paint()..color = Colors.white.withValues(alpha: 0.80),
    );

    final picture = recorder.endRecording();
    final image   = await picture.toImage(size.toInt(), (r * 2.2 + 8).toInt());
    final bytes   = await image.toByteData(format: ui.ImageByteFormat.png);
    return bytes!.buffer.asUint8List();
  }

  /// Draws a distinct blue pulsing dot marker for the User's Current GPS Location
  static Future<Uint8List> _buildUserLocationMarker() async {
    const size = 64.0;
    const center = Offset(size / 2, size / 2);
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);

    // Outer soft blue glow
    canvas.drawCircle(
      center,
      26.0,
      Paint()
        ..color = const Color(0xFF2563EB).withValues(alpha: 0.25)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 6),
    );

    // White outer ring
    canvas.drawCircle(
      center,
      18.0,
      Paint()..color = Colors.white,
    );

    // Core royal blue dot
    canvas.drawCircle(
      center,
      12.0,
      Paint()..color = const Color(0xFF2563EB),
    );

    // Center pulse dot
    canvas.drawCircle(
      center,
      4.0,
      Paint()..color = Colors.white.withValues(alpha: 0.95),
    );

    final picture = recorder.endRecording();
    final image = await picture.toImage(size.toInt(), size.toInt());
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    return bytes!.buffer.asUint8List();
  }

  // ── Map lifecycle ────────────────────────────────────────────────────────────

  Future<void> _onMapCreated(mb.MapboxMap c) async {
    _mapController   = c;
    await c.setCamera(_initialCamera);
    _pointManager    = await c.annotations.createPointAnnotationManager();
    _polylineManager = await c.annotations.createPolylineAnnotationManager();
    // Native tap listener — see `_handleMapTapAtPoint`'s doc comment for why a Flutter
    // GestureDetector wrapping the map widget never worked for this.
    c.addInteraction(mb.TapInteraction.onMap((context) {
      _handleMapTapAtPoint(context.point);
    }));
    if (!mounted) return;
    setState(() => _mapReady = true);
    // `_runMapAnimations` (not awaited — it stages destination pins in over several seconds)
    // recreates the user-location dot itself once it's done, from whatever `_userPosition`
    // already holds — calling `_updateUserMarker` again here too would race it against
    // `_runMapAnimations`'s own `deleteAll()` (see `_syncMarkers`'s doc comment on why that's
    // unsafe). Only kick off a fresh GPS fetch here when one isn't already in flight/done.
    _runMapAnimations();
    if (_userPosition == null) {
      _initUserLocation();
    }
  }

  // ── Mapbox sync/camera helpers ───────────────────────────────────────────────
  // Everything below replaces what used to be declarative `markers:`/`polylines:` widget props
  // (Google Maps) and `GoogleMapController.animateCamera(CameraUpdate...)` calls — Mapbox's
  // annotation API is imperative and its camera API uses `CameraOptions` + `flyTo`/`setCamera`
  // instead, so every camera move and every marker/polyline change is now an explicit call here.

  /// Registers [bytes] as a named style image (if not already registered) and returns its id.
  /// Mapbox references marker icons by a string id in the style, not by handing the bytes
  /// directly to each annotation the way `BitmapDescriptor` did.
  Future<String> _registerIcon(String id, Uint8List bytes) async {
    if (!_registeredStyleImages.contains(id)) {
      await _mapController?.addImage(id, 1.0, mb.StyleImage.bytes(bytes));
      _registeredStyleImages.add(id);
    }
    return id;
  }

  /// Pushes the current `_markers` set (destinations only — see `_userAnnotation`'s field comment
  /// for why the user-location dot is deliberately excluded) onto the map. Delete-all-then-recreate
  /// is simple and correct for this screen's marker count (~20 destinations); a real diff/update
  /// pass would be more efficient but isn't needed at this scale.
  ///
  /// `pm.deleteAll()` deletes EVERY annotation this manager owns, including the user-location one
  /// created separately in `_updateUserMarker` — it isn't scoped to just `_markers`' own entries.
  /// Left alone, that silently erases the live-location dot the next time this runs (e.g. whenever
  /// a destination is selected/deselected) and it never comes back: `_userAnnotation` would still
  /// hold a reference to the now-deleted native annotation, so the next GPS tick calls `pm.update()`
  /// on something that no longer exists instead of recreating it. Clearing `_userAnnotation` here
  /// and recreating the dot right after fixes both halves of that.
  ///
  /// Defensive by design: any single annotation failing to create (a bad geometry, a transient
  /// platform-channel hiccup, etc.) is caught and logged rather than left to propagate — an
  /// unhandled exception here would otherwise abort whoever called this mid-`await`
  /// (`_drawRouteToDestination`, `_selectDestination`...), silently skipping everything after it
  /// (the camera fly-through, the floating card reveal) with no visible error at all.
  Future<void> _syncMarkers() async {
    final pm = _pointManager;
    if (pm == null) {
      debugPrint('[Map] _syncMarkers: no PointAnnotationManager yet — skipped.');
      return;
    }
    try {
      await pm.deleteAll();
      _userAnnotation = null;
      for (final m in _markers) {
        final iconId = await _registerIcon(m.id, m.iconBytes);
        await pm.create(mb.PointAnnotationOptions(
          geometry:   mb.Point(coordinates: mb.Position(m.position.longitude, m.position.latitude)),
          iconImage:  iconId,
          iconAnchor: mb.IconAnchor.BOTTOM,
          iconOpacity: m.alpha,
          symbolSortKey: m.zIndex.toDouble(),
        ));
      }
      final pos = _userPosition;
      if (pos != null) await _updateUserMarker(pos);
    } catch (e, st) {
      debugPrint('[Map] _syncMarkers failed: $e\n$st');
    }
  }

  /// Adds one marker annotation WITHOUT touching any existing ones (unlike `_syncMarkers`, which
  /// deletes+recreates the whole set). Used by the marker-stagger animation in
  /// `_runMapAnimations` — calling `_syncMarkers()` per-marker there was wiping and redrawing
  /// every already-placed pin on each iteration, which is what caused the whole destination set
  /// to visibly blink when the map first opened.
  Future<void> _addMarkerAnnotation(_MarkerData m) async {
    final pm = _pointManager;
    if (pm == null) return;
    try {
      final iconId = await _registerIcon(m.id, m.iconBytes);
      await pm.create(mb.PointAnnotationOptions(
        geometry:   mb.Point(coordinates: mb.Position(m.position.longitude, m.position.latitude)),
        iconImage:  iconId,
        iconAnchor: mb.IconAnchor.BOTTOM,
        iconOpacity: m.alpha,
        symbolSortKey: m.zIndex.toDouble(),
      ));
    } catch (e, st) {
      debugPrint('[Map] _addMarkerAnnotation failed: $e\n$st');
    }
  }

  /// Pushes the current `_polylines` list onto the map, in order (later entries draw on top).
  /// See `_syncMarkers`'s doc comment for why this is wrapped defensively.
  Future<void> _syncPolylines() async {
    final plm = _polylineManager;
    if (plm == null) {
      debugPrint('[Map] _syncPolylines: no PolylineAnnotationManager yet — skipped.');
      return;
    }
    try {
      await plm.deleteAll();
      for (final seg in _polylines) {
        if (seg.points.length < 2) continue;
        await plm.create(mb.PolylineAnnotationOptions(
          geometry: mb.LineString(
            coordinates: seg.points.map((p) => mb.Position(p.longitude, p.latitude)).toList(),
          ),
          lineColor: seg.color.toARGB32(),
          lineWidth: seg.width,
        ));
      }
    } catch (e, st) {
      debugPrint('[Map] _syncPolylines failed: $e\n$st');
    }
  }

  /// Handles a tap anywhere on the map, routed here via `mb.TapInteraction.onMap` (registered once
  /// in `_onMapCreated`) rather than a Flutter `GestureDetector` wrapping the map widget.
  ///
  /// A GestureDetector approach was tried first and never fired on a real device: this package
  /// renders the map via Android hybrid composition (confirmed in device logs — "Using hybrid
  /// composition for platform view"), and the embedded native view's own gesture recognizers (pan/
  /// zoom/its own internal tap handling) consume every touch before Flutter's gesture arena sees it,
  /// so a wrapping GestureDetector's onTapUp never ran regardless of hit-testing logic. The SDK's
  /// `TapInteraction` is registered and dispatched natively inside the Mapbox view itself, bypassing
  /// Flutter's touch pipeline entirely, which is why this is the reliable way to get taps at all.
  ///
  /// `context.point` is already the tapped geographic coordinate (no `coordinateForPixel`/pixel-unit
  /// conversion needed — seecommit history for the earlier, abandoned pixel-based approach and the
  /// cited SDK bug mapbox/mapbox-maps-flutter#347 it was working around). Hit radius is scaled from
  /// the current zoom level (standard Web Mercator meters-per-pixel formula) so "tapped near the pin"
  /// feels the same whether zoomed in or far out.
  Future<void> _handleMapTapAtPoint(mb.Point point) async {
    final map = _mapController;
    if (map == null) return;
    try {
      final tapLat = point.coordinates.lat.toDouble();
      final tapLng = point.coordinates.lng.toDouble();

      final cameraState   = await map.getCameraState();
      final metersPerPixel = 156543.03392 * math.cos(tapLat * math.pi / 180) /
          math.pow(2, cameraState.zoom);
      final hitRadiusMeters = metersPerPixel * 40; // ~40 logical px worth of tap tolerance

      _Destination? best;
      double bestDist = hitRadiusMeters;
      for (final dest in _activeDestinations) {
        final dist = _haversineMeters(tapLat, tapLng, dest.position.latitude, dest.position.longitude);
        if (dist < bestDist) {
          bestDist = dist;
          best = dest;
        }
      }
      debugPrint('[Map] tap at ($tapLat, $tapLng) → ${best?.name ?? "no destination within $hitRadiusMeters m"}');
      if (!mounted) return;
      if (best != null) {
        _selectDestination(best);
      } else {
        _clearSelection();
      }
    } catch (e, st) {
      debugPrint('[Map] _handleMapTapAtPoint failed: $e\n$st');
    }
  }

  /// Great-circle distance in meters between two lat/lng points (haversine formula).
  static double _haversineMeters(double lat1, double lng1, double lat2, double lng2) {
    const earthRadiusMeters = 6371000.0;
    final dLat = (lat2 - lat1) * math.pi / 180;
    final dLng = (lng2 - lng1) * math.pi / 180;
    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(lat1 * math.pi / 180) * math.cos(lat2 * math.pi / 180) *
            math.sin(dLng / 2) * math.sin(dLng / 2);
    final c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
    return earthRadiusMeters * c;
  }

  Future<void> _flyTo({
    required LatLng target,
    double? zoom,
    double? tilt,
    double? bearing,
    int durationMs = 500,
  }) async {
    await _mapController?.flyTo(
      mb.CameraOptions(
        center:  mb.Point(coordinates: mb.Position(target.longitude, target.latitude)),
        zoom:    zoom,
        pitch:   tilt,
        bearing: bearing,
      ),
      mb.MapAnimationOptions(duration: durationMs),
    );
  }

  Future<void> _flyToBounds(List<LatLng> points, {double padding = 60}) async {
    final map = _mapController;
    if (map == null || points.isEmpty) return;
    final coords = points
        .map((p) => mb.Point(coordinates: mb.Position(p.longitude, p.latitude)))
        .toList();
    final camera = await map.cameraForCoordinates(
      coords,
      mb.MbxEdgeInsets(top: padding, left: padding, bottom: padding, right: padding),
      null,
      null,
    );
    await map.flyTo(camera, mb.MapAnimationOptions(duration: 600));
  }

  // Compute bearing (degrees) from LatLng a → b
  static double _bearing(LatLng a, LatLng b) {
    final lat1 = a.latitude  * math.pi / 180;
    final lat2 = b.latitude  * math.pi / 180;
    final dLng = (b.longitude - a.longitude) * math.pi / 180;
    final y    = math.sin(dLng) * math.cos(lat2);
    final x    = math.cos(lat1) * math.sin(lat2) -
                 math.sin(lat1) * math.cos(lat2) * math.cos(dLng);
    return (math.atan2(y, x) * 180 / math.pi + 360) % 360;
  }

  Future<void> _runMapAnimations() async {
    _normalIcons.clear();
    _selectedIcons.clear();

    setState(() {
      _markers.clear();
    });
    await _pointManager?.deleteAll();
    // This deleteAll wipes the user-location annotation too (see `_syncMarkers`'s doc comment) —
    // guard against the race where `_onMapCreated` already created it just before this ran.
    _userAnnotation = null;

    // Stagger markers. Each destination's own real photo (gallery cover / bundled asset) is
    // loaded and painted into its pin when available; falls back to the plain category
    // icon-glyph pin (built by _buildCustomMarker with photo: null) when it isn't.
    // Tap routing for these markers happens centrally via the native `mb.TapInteraction`
    // registered in `_onMapCreated` (see `_handleMapTapAtPoint`'s doc comment).
    for (int i = 0; i < _activeDestinations.length; i++) {
      if (!mounted) return;
      final dest = _activeDestinations[i];
      final photo = await _loadMarkerPhoto(dest.imageAsset);
      if (!mounted) return;
      final icon = await _buildCustomMarker(dest.category, photo: photo);
      final selectedIcon =
          await _buildCustomMarker(dest.category, isSelected: true, photo: photo);
      _normalIcons[dest.id]   = icon;
      _selectedIcons[dest.id] = selectedIcon;
      if (!mounted) return;
      final markerData = _MarkerData(
        id:        dest.id,
        position:  dest.position,
        iconBytes: icon,
      );
      setState(() {
        _markers.add(markerData);
      });
      await _addMarkerAnnotation(markerData);
    }
    // Recreate the user-location dot if GPS had already resolved before this ran (the deleteAll
    // above just wiped it) — otherwise it stays absent until the next GPS tick, which may be
    // several seconds away on a slow fix.
    final pos = _userPosition;
    if (pos != null) await _updateUserMarker(pos);
    // Map starts clean — no full route on load, UNLESS a destination was handed to us to jump
    // straight into (Personal Transpo) — and GPS is also ready (see the helper below).
    _maybeAutoSelectInitialDestination();
  }

  /// Fires the Personal Transpo deep-link auto-select (`widget.initialDestinationId`) once BOTH
  /// the destination list and the device's live GPS fix are ready — whichever finishes last is
  /// what actually triggers it; this is called from both places. Selecting before GPS resolves
  /// would silently skip the real route draw (`_drawRouteToDestination` needs a known origin to
  /// draw anything), which is exactly the bug this guards against.
  void _maybeAutoSelectInitialDestination() {
    final initialId = widget.initialDestinationId;
    if (initialId == null || _initialSelectionDone) return;
    if (_userPosition == null || _activeDestinations.isEmpty) return;
    for (final d in _activeDestinations) {
      if (d.id == initialId) {
        _initialSelectionDone = true;
        _selectDestination(d);
        break;
      }
    }
  }

  // ── Per-destination route drawing ────────────────────────────────────────────

  /// Animates route polyline from user position / origin → [dest], then flies camera to fit.
  Future<void> _drawRouteToDestination(_Destination dest) async {
    debugPrint('[Map] _drawRouteToDestination(${dest.name}) — GPS known: ${_userPosition != null}, '
        'mapController ready: ${_mapController != null}, polylineManager ready: ${_polylineManager != null}');
    final List<LatLng> points = [];

    // A direct line is only drawn from the device's real GPS position. Without
    // GPS there is no known origin, so no line is drawn (previously a hardcoded
    // Naval terminal position was silently used as the start).
    if (_userPosition != null) {
      points.add(LatLng(_userPosition!.latitude, _userPosition!.longitude));
      points.add(dest.position);
    }

    if (points.length < 2) {
      // No GPS: just bring the destination into view, without inventing a route.
      debugPrint('[Map] No GPS fix yet — skipping the route line, just centering on the destination.');
      await _flyTo(target: dest.position, zoom: 13);
      return;
    }
    final seaStart = dest.category == _SpotCategory.island ? 1 : null;
    final startPt  = points.first;

    // Real, road-following route (Mapbox Directions). Only meaningful for land-reachable
    // destinations — there is no "driving route" across open water, so island/boat destinations
    // keep the existing straight + dashed sea-crossing approximation unchanged below.
    // Falls back to the plain 2-point straight line (unchanged behavior) whenever no token is
    // configured, there's no network, or Mapbox returns nothing usable — never throws, never
    // blocks showing the destination.
    List<LatLng> routePoints = points;
    if (seaStart == null) {
      final realRoute = await _directionsService.getDrivingRoute(
        origin:      startPt,
        destination: dest.position,
      );
      if (realRoute != null && mounted) routePoints = realRoute;
    }
    if (!mounted) return;
    debugPrint('[Map] Drawing ${routePoints.length}-point route '
        '(${seaStart != null ? "sea/island — straight line only" : routePoints.length > 2 ? "real Mapbox driving route" : "straight-line fallback (no real route available)"}).');

    // The reveal animation steps through the route point-by-point; cap the number of animation
    // frames (NOT the polyline's actual fidelity — the final line still uses every real point)
    // so a real route with hundreds of points animates in roughly the same time as the old
    // 2-point straight line did, instead of taking minutes.
    const maxFrames = 48;
    final frameIndices = routePoints.length <= maxFrames
        ? List<int>.generate(routePoints.length, (i) => i + 1)
        : List<int>.generate(
            maxFrames, (i) => (((i + 1) * routePoints.length) / maxFrames).ceil());

    final List<LatLng> growing = [];
    setState(() {
      _polylines.clear();
      _currentRoutePoints = [];
    });

    // Step 1 — cinematic zoom to destination / route midpoint
    final bear = _bearing(startPt, dest.position);
    await _flyTo(
      target: LatLng(
        (startPt.latitude  + dest.position.latitude)  / 2,
        (startPt.longitude + dest.position.longitude) / 2,
      ),
      zoom: 11.5,
      tilt: 45.0,
      bearing: bear,
    );

    // Step 2 — animate the route into view, frame by frame (each frame reveals a growing prefix
    // of the real route's points, so the full road shape ends up drawn, not just start/end).
    // Mapbox's dash-pattern support isn't exposed on the simplified annotation API used here, so
    // the sea leg below renders solid instead of dashed — still a visually distinct cyan layer,
    // just without the dash texture Google Maps' Polyline had.
    final frameDelayMs = (1200 / frameIndices.length).round().clamp(20, 90);
    for (final targetLen in frameIndices) {
      await Future.delayed(Duration(milliseconds: frameDelayMs));
      if (!mounted) return;
      growing
        ..clear()
        ..addAll(routePoints.sublist(0, targetLen));

      _polylines.clear();
      // Land portion — glow (wide, low alpha) + solid line
      final landEnd = seaStart != null
          ? math.min(growing.length, seaStart + 1)
          : growing.length;
      if (landEnd > 1) {
        // Soft glow layer
        _polylines.add(_PolylineData(
          id:     'land_glow',
          points: growing.sublist(0, landEnd),
          color:  const Color(0xFF3B82F6).withValues(alpha: 0.22),
          width:  14,
        ));
        // Core land line
        _polylines.add(_PolylineData(
          id:     'land',
          points: growing.sublist(0, landEnd),
          color:  const Color(0xFF1E40AF),
          width:  6,
        ));
      }
      // Sea portion — glow + cyan
      if (seaStart != null && growing.length > seaStart) {
        final seaPts = growing.sublist(seaStart);
        // Sea glow (wide, pulsing via _seaGlowAlpha)
        _polylines.add(_PolylineData(
          id:     'sea_glow',
          points: seaPts,
          color:  const Color(0xFF06B6D4).withValues(alpha: 0.12 + _seaGlowAlpha * 0.22),
          width:  18,
        ));
        // Cyan sea line
        _polylines.add(_PolylineData(
          id:     'sea',
          points: seaPts,
          color:  const Color(0xFF06B6D4),
          width:  5,
          dashed: true,
        ));
      }
      await _syncPolylines();
    }

    if (!mounted) return;

    // Step 3 — "navigation" fly-through: chase the camera along the route itself (close zoom,
    // steep tilt, bearing following the road's own heading at each point), the way Google/Waze
    // lead you to a destination instead of just showing a line on an overview map. Falls back to
    // going straight to the overview fit below if the route is too short to be worth flying
    // through (e.g. no real Mapbox route was available, just the 2-point straight line).
    if (routePoints.length > 2) {
      await _flyThroughRoute(routePoints);
      if (!mounted) return;
    }

    // Step 4 — fit camera to route bounds (the full real route's bounds when one was fetched,
    // so a road that curves away from the straight line still ends up fully in view)
    final bounds = _boundsFromLatLngs(routePoints);
    await Future.delayed(const Duration(milliseconds: 350));
    if (!mounted) return;
    await _flyToBounds(routePoints, padding: 80);

    // Step 5 — tilt slightly for depth after fit
    await Future.delayed(const Duration(milliseconds: 600));
    if (!mounted) return;
    final midLat = (bounds.northeast.latitude  + bounds.southwest.latitude)  / 2;
    final midLng = (bounds.northeast.longitude + bounds.southwest.longitude) / 2;
    await _flyTo(
      target:  LatLng(midLat, midLng),
      zoom:    _hybridMode ? 12.5 : 12.0,
      tilt:    _hybridMode ? 48.0 : 38.0,
      bearing: bear * 0.4,
    );

    // Step 6 — start the travel dot animation along the drawn route
    setState(() {
      _currentRoutePoints = List.from(routePoints);
    });
    _routeTravelCtrl.repeat();
  }

  /// Chases the camera along [routePoints] at street level (steep tilt, close zoom, bearing
  /// matching the road's own heading at each sampled point) — a short simulated "lead you there"
  /// flythrough, the same effect a real turn-by-turn navigation app gives when you first pick a
  /// destination, before settling back into the full-route overview. Samples down to a fixed
  /// number of stops so a long real route doesn't take minutes to fly through; `animateCamera`'s
  /// own (platform-controlled) transition plays out between each stop before the next is issued.
  Future<void> _flyThroughRoute(List<LatLng> routePoints) async {
    const maxStops = 10;
    final stopIndices = routePoints.length <= maxStops
        ? List<int>.generate(routePoints.length, (i) => i)
        : List<int>.generate(
            maxStops, (i) => ((i * (routePoints.length - 1)) / (maxStops - 1)).round());

    for (int i = 0; i < stopIndices.length; i++) {
      if (!mounted) return;
      final idx    = stopIndices[i];
      final isLast = i == stopIndices.length - 1;
      final heading = isLast
          ? _bearing(routePoints[stopIndices[i - 1]], routePoints[idx])
          : _bearing(routePoints[idx], routePoints[stopIndices[i + 1]]);

      await _flyTo(target: routePoints[idx], zoom: 17.2, tilt: 62.0, bearing: heading, durationMs: 420);
      await Future.delayed(const Duration(milliseconds: 420));
    }
  }

  /// Computes a tight LatLngBounds from a list of points.
  static LatLngBounds _boundsFromLatLngs(List<LatLng> pts) {
    double minLat = pts[0].latitude,  maxLat = pts[0].latitude;
    double minLng = pts[0].longitude, maxLng = pts[0].longitude;
    for (final p in pts) {
      if (p.latitude  < minLat) minLat = p.latitude;
      if (p.latitude  > maxLat) maxLat = p.latitude;
      if (p.longitude < minLng) minLng = p.longitude;
      if (p.longitude > maxLng) maxLng = p.longitude;
    }
    return LatLngBounds(
      southwest: LatLng(minLat, minLng),
      northeast: LatLng(maxLat, maxLng),
    );
  }

  // ── Destination selection ────────────────────────────────────────────────────

  /// Rebuilds the marker set with [dest.id] shown in selected state.
  void _applySelectedMarkerState(String? selectedId) {
    if (_normalIcons.isEmpty) return;
    final hasSelection = selectedId != null;
    setState(() {
      _markers.clear();
      for (final dest in _activeDestinations) {
        final isSelected = dest.id == selectedId;
        // Dim non-selected markers when one is active
        final alpha = hasSelection && !isSelected ? 0.38 : 1.0;
        _markers.add(_MarkerData(
          id:        dest.id,
          position:  dest.position,
          iconBytes: isSelected
              ? (_selectedIcons[dest.id] ?? _normalIcons[dest.id]!)
              : _normalIcons[dest.id]!,
          alpha:     alpha,
          zIndex:    isSelected ? 1 : 0,
        ));
      }
    });
    _syncMarkers();
  }

  Future<void> _selectDestination(_Destination dest) async {
    HapticFeedback.mediumImpact();
    _applySelectedMarkerState(dest.id);
    setState(() {
      _selectedDestination    = dest;
      _destinationCardVisible = false;
    });

    // Build shared-transition payload for the hero image flow
    final payload = TransitionPayload.fromDestination(
      id:         dest.id,
      name:       dest.name,
      imageAsset: dest.imageAsset,
    );
    _pendingRoutePayload = payload;

    // Draw the per-destination animated route FIRST, then reveal the floating card — the
    // "lead you there" moment (road polyline reveal + flythrough) gets the tourist's full
    // attention on its own instead of competing with the card for it. Resolves quickly when
    // there's nothing to draw (e.g. no GPS fix yet), so the card still appears promptly then.
    await _drawRouteToDestination(dest);
    if (!mounted || _selectedDestination?.id != dest.id) return; // selection changed meanwhile

    // Shown as a compact floating card (see `build()`'s Stack, `_destinationCardVisible`) — not a
    // full-screen dialog. A full-screen barrier would sit on top of the map and hide the land/sea
    // route polyline `_drawRouteToDestination` just drew; the floating card instead leaves most of
    // the map visible around it. Tapping the map elsewhere (GoogleMap's onTap) or the card's own
    // close button calls _clearSelection() to dismiss it — there is no dialog route to pop.
    setState(() => _destinationCardVisible = true);

    // F11 (Personal Transportation): only for the destination this screen was deep-linked to
    // navigate to (not every ordinary map tap) — checks for a sea crossing and, if one exists,
    // shows the boat leg's real fare/schedule plus EVERY advisory for this destination unfiltered
    // (blocking or not — Personal mode has no alternative route to switch to, so hiding a
    // blocking one here would be actively misleading instead of protective).
    if (widget.initialDestinationId == dest.id) {
      _maybeShowSeaCrossingInfo(dest);
    }
  }

  Future<void> _maybeShowSeaCrossingInfo(_Destination dest) async {
    if (dest.backendId == null) return;
    try {
      final seaInfo = await DestinationApiService().getSeaCrossingInfo(dest.backendId!);
      if (!seaInfo.requiresSeaCrossing || !mounted) return;
      final advisories = await AdvisoryApiService().getActiveAdvisories(destinationId: dest.backendId);
      if (!mounted || _selectedDestination?.id != dest.id) return;
      _showSeaCrossingSheet(seaInfo, advisories);
    } catch (_) {
      // Best-effort — Personal mode still works without this panel if the fetch fails.
    }
  }

  /// F11 step 5: fetches a Mapbox static-image snapshot of the currently drawn route and opens
  /// the OS share sheet so the tourist can save it to Photos/Files themselves — no gallery-write
  /// permission needed, and the sheet works the same on Android and iOS.
  Future<void> _downloadRouteImage() async {
    if (_currentRoutePoints.length < 2 || _downloadingRouteImage) return;
    setState(() => _downloadingRouteImage = true);
    try {
      final bytes = await _directionsService.getStaticRouteImage(points: _currentRoutePoints);
      if (!mounted) return;
      if (bytes == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not generate the route image. Check your connection and try again.')),
        );
        return;
      }
      final destName = _selectedDestination?.name ?? 'route';
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(bytes, name: 'biliroute_$destName.png', mimeType: 'image/png')],
        text: 'My BiliRoute to $destName',
      ));
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not generate the route image. Check your connection and try again.')),
      );
    } finally {
      if (mounted) setState(() => _downloadingRouteImage = false);
    }
  }

  void _showSeaCrossingSheet(SeaCrossingInfo seaInfo, List<TravelAdvisory> advisories) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (ctx) => _SeaCrossingSheet(seaInfo: seaInfo, advisories: advisories),
    );
  }

  void _viewRoutesForSelected() {
    final payload = _pendingRoutePayload;
    if (payload == null) return;
    _clearSelection();
    context.push(AppRouter.routeSelection, extra: payload);
  }

  void _clearSelection() {
    _applySelectedMarkerState(null);
    _routeTravelCtrl.stop();
    _routeTravelCtrl.reset();
    setState(() {
      _selectedDestination    = null;
      _destinationCardVisible = false;
      _pendingRoutePayload    = null;
      _polylines.clear();
      _currentRoutePoints     = [];
    });
    _syncPolylines();
  }

  // ── Quick actions ────────────────────────────────────────────────────────────

  Future<void> _onLocateMe() async {
    HapticFeedback.mediumImpact();
    setState(() => _locateActive = true);

    if (_userPosition != null) {
      await _flyTo(
        target: LatLng(_userPosition!.latitude, _userPosition!.longitude),
        zoom: 15.2,
        tilt: 30.0,
      );
    } else {
      await _initUserLocation(userInitiated: true);
    }

    Future.delayed(const Duration(seconds: 2),
        () => mounted ? setState(() => _locateActive = false) : null);
  }

  Future<void> _onToggleRoutes() async {
    HapticFeedback.selectionClick();
    if (_selectedDestination != null) {
      // Clear per-destination route
      _clearSelection();
    } else {
      setState(() {
        _showRoutes = !_showRoutes;
        _routesActive = _showRoutes;
      });
      if (_showRoutes) {
        await _animateRouteLines();
      } else {
        setState(() => _polylines.clear());
        await _syncPolylines();
      }
    }
  }

  List<LatLng> get _dynamicOverviewPoints {
    final List<LatLng> pts = [];
    if (_userPosition != null) {
      pts.add(LatLng(_userPosition!.latitude, _userPosition!.longitude));
    }
    pts.addAll(_activeDestinations.map((d) => d.position));
    return pts;
  }

  Future<void> _animateRouteLines() async {
    final pts = _dynamicOverviewPoints;
    if (pts.length < 2) return;

    final List<LatLng> growing = [];
    for (int i = 0; i < pts.length; i++) {
      await Future.delayed(const Duration(milliseconds: 180));
      if (!mounted) return;
      growing.add(pts[i]);
      _polylines
        ..clear()
        ..add(_PolylineData(
          id:     'overview_route',
          points: List.from(growing),
          color:  const Color(0xFF1E40AF),
          width:  5,
        ));
      await _syncPolylines();
    }
  }

  // ── Hybrid / Real View mode toggle ──────────────────────────────────────

  Future<void> _onToggleHybridMode() async {
    HapticFeedback.mediumImpact();

    final goingHybrid = !_hybridMode;
    setState(() => _hybridMode = goingHybrid);
    await _mapController?.setStyleURI(
      goingHybrid ? mb.MapboxStyles.SATELLITE_STREETS : mb.MapboxStyles.STANDARD,
    );
    // Re-register marker style images — Mapbox clears custom style images on a style change, so
    // the next sync after a style swap needs to re-add them instead of assuming they still exist.
    _registeredStyleImages.clear();
    await _syncMarkers();

    if (goingHybrid) {
      // Cinematic fly-in: tilt up, zoom slightly toward selected or island center
      final focusTarget = _selectedDestination?.position
          ?? const LatLng(11.5900, 124.3400);
      final startPt = _userPosition != null
          ? LatLng(_userPosition!.latitude, _userPosition!.longitude)
          : const LatLng(11.5900, 124.3400);
      final bear = _selectedDestination != null
          ? _bearing(startPt, focusTarget)
          : 15.0;

      // Step 1 — gentle zoom-to + tilt
      await _flyTo(target: focusTarget, zoom: 11.8, tilt: 50.0, bearing: bear * 0.35);

      // Step 2 — after settling, slight pull-back for full island view
      await Future.delayed(const Duration(milliseconds: 900));
      if (!mounted) return;
      await _flyTo(
        target: LatLng(focusTarget.latitude - 0.02, focusTarget.longitude + 0.01),
        zoom: 11.5,
        tilt: 45.0,
        bearing: bear * 0.25,
      );
    } else {
      // Return to clean planning view
      await _mapController?.flyTo(_initialCamera, mb.MapAnimationOptions(duration: 600));
    }
  }

  void _onExploreTap() {
    HapticFeedback.mediumImpact();
    // Zoom to fit all destinations with cinematic island sweep
    _flyTo(
      target:  const LatLng(11.6200, 124.3200),
      zoom:    10.8,
      tilt:    35.0,
      bearing: 8.0,
    );
  }

  // ── Build ────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final canPop = context.canPop();

    return Scaffold(
      body: Stack(
        children: [
          // ── 1. Mapbox Map ──────────────────────────────────────────────────
          AnimatedOpacity(
            opacity:  _mapReady ? 1.0 : 0.0,
            duration: const Duration(milliseconds: 800),
            // Tap handling is wired natively via `mb.TapInteraction` in `_onMapCreated`, not a
            // GestureDetector here — see `_handleMapTapAtPoint`'s doc comment for why.
            child: mb.MapWidget(
              styleUri:     mb.MapboxStyles.STANDARD,
              onMapCreated: _onMapCreated,
            ),
          ),

          // ── 2. Loading / error overlay ─────────────────────────────────────
          if (!_mapReady)
            _LoadingOverlay(hasError: _mapError),

          // ── 3. Top gradient fade + header ──────────────────────────────────
          Positioned(
            top: 0, left: 0, right: 0,
            child: _TopBar(
              canPop:        canPop,
              markerCount:   _markers.length,
              statusText:    _statusText,
              statusCtrl:    _statusController,
              hybridMode:    _hybridMode,
            ),
          ),

          // ── 5. Sea wave shimmer overlay (top-right area = sea zone) ────────
          Positioned(
            top: 0, left: 0, right: 0, bottom: 0,
            child: IgnorePointer(
              child: AnimatedBuilder(
                animation: _waveController,
                builder: (_, child) => CustomPaint(
                  painter: _SeaWavePainter(progress: _waveController.value),
                ),
              ),
            ),
          ),

          // ── 5b. Travel dot overlay (glowing dot follows route) ────────────
          if (_currentRoutePoints.length >= 2)
            Positioned.fill(
              child: IgnorePointer(
                child: AnimatedBuilder(
                  animation: _routeTravelCtrl,
                  builder: (_, child) => CustomPaint(
                    painter: _TravelDotPainter(
                      routePoints: _currentRoutePoints,
                      progress:    _routeTravelCtrl.value,
                      hasSea:      _selectedDestination != null &&
                          _selectedDestination!.category == _SpotCategory.island,
                      seaStart:    _selectedDestination != null &&
                          _selectedDestination!.category == _SpotCategory.island
                          ? 1
                          : 999,
                    ),
                  ),
                ),
              ),
            ),

          // ── 6. Floating quick-action buttons (right side) ──────────────────
          Positioned(
            right:  12.w,
            top:    140.h,
            child: _QuickActions(
              locateActive: _locateActive,
              routesActive: _routesActive,
              hybridActive: _hybridMode,
              onLocate:     _onLocateMe,
              onRoutes:     _onToggleRoutes,
              onExplore:    _onExploreTap,
              onHybrid:     _onToggleHybridMode,
            ),
          ),

          // ── 6b. F11 step 5 — download the drawn route as an image (Personal Transpo only) ──
          if (widget.initialDestinationId != null && _currentRoutePoints.length >= 2)
            Positioned(
              right: 12.w,
              top:   140.h + 4 * 56.h, // stack below _QuickActions' 4 buttons
              child: Material(
                color: Colors.white,
                shape: const CircleBorder(),
                elevation: 3,
                child: IconButton(
                  tooltip: 'Download route as image',
                  onPressed: _downloadingRouteImage ? null : _downloadRouteImage,
                  icon: _downloadingRouteImage
                      ? SizedBox(
                          width: 18.sp, height: 18.sp,
                          child: const CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Icon(Icons.download_rounded, color: AppColors.primary, size: 20.sp),
                ),
              ),
            ),

          // ── 7b. Floating destination card (compact — leaves the map + the route ─
          //        polyline it just drew visible around it, unlike a full dialog) ─
          // Waits for `_destinationCardVisible` (set once the route draw finishes — see
          // `_selectDestination`) instead of showing the instant a destination is picked.
          if (_selectedDestination != null && _destinationCardVisible)
            Positioned(
              left: 14.w,
              right: 14.w,
              top: 128.h, // just below the TopBar — leaves the rest of the map, and the route
                          // polyline fitted into it, visible below the card
              child: _DestinationModal(
                destination:  _selectedDestination!,
                onViewRoutes: _viewRoutesForSelected,
                onClose:      _clearSelection,
              ),
            ),
        ],
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Loading overlay
// ─────────────────────────────────────────────────────────────────────────────

class _LoadingOverlay extends StatelessWidget {
  const _LoadingOverlay({required this.hasError});
  final bool hasError;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin:  Alignment.topLeft,
          end:    Alignment.bottomRight,
          colors: [Color(0xFF1E3A8A), Color(0xFF0369A1)],
        ),
      ),
      child: Center(
        child: hasError
            ? _MapErrorCard()
            : Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    width:  180.w,
                    height: 180.w,
                    child: Lottie.asset(
                      AppAssets.mapLottie,
                      fit: BoxFit.contain,
                    ),
                  ),
                  SizedBox(height: 16.h),
                  Text('Loading Biliran Map…',
                      style: TextStyle(
                        color:      Colors.white,
                        fontSize:   16.sp,
                        fontWeight: FontWeight.w700,
                      )),
                  SizedBox(height: 6.h),
                  Text('Fetching destination data…',
                      style: TextStyle(
                        color:    Colors.white.withValues(alpha: 0.60),
                        fontSize: 12.sp,
                      )),
                ],
              ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Top bar
// ─────────────────────────────────────────────────────────────────────────────

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.canPop,
    required this.markerCount,
    required this.statusText,
    required this.statusCtrl,
    required this.hybridMode,
  });
  final bool                  canPop;
  final int                   markerCount;
  final String                statusText;
  final AnimationController   statusCtrl;
  final bool                  hybridMode;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.fromLTRB(14.w, 50.h, 14.w, 16.h),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin:  Alignment.topCenter,
          end:    Alignment.bottomCenter,
          colors: [
            Colors.white.withValues(alpha: 0.97),
            Colors.white.withValues(alpha: 0.0),
          ],
          stops: const [0.55, 1.0],
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              // Back button
              if (canPop)
                GestureDetector(
                  onTap: () => context.pop(),
                  child: Container(
                    width:  38.r,
                    height: 38.r,
                    decoration: BoxDecoration(
                      color:        Colors.white,
                      borderRadius: BorderRadius.circular(12.r),
                      boxShadow: [
                        BoxShadow(
                          color:      Colors.black.withValues(alpha: 0.10),
                          blurRadius: 12,
                          offset:     const Offset(0, 3),
                        ),
                      ],
                    ),
                    child: Icon(
                      Icons.arrow_back_ios_new_rounded,
                      size:  15.sp,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ).animate().fade(duration: 300.ms).slideX(begin: -0.1),

              if (canPop) SizedBox(width: 10.w),

              // Title pill
              Expanded(
                child: Container(
                  padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
                  decoration: BoxDecoration(
                    color:        Colors.white,
                    borderRadius: BorderRadius.circular(14.r),
                    boxShadow: [
                      BoxShadow(
                        color:      Colors.black.withValues(alpha: 0.08),
                        blurRadius: 16,
                        offset:     const Offset(0, 3),
                      ),
                    ],
                  ),
                  child: Row(
                    children: [
                      Container(
                        width:  30.r,
                        height: 30.r,
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [Color(0xFF1E3A8A), Color(0xFF0EA5E9)],
                          ),
                          borderRadius: BorderRadius.circular(8.r),
                        ),
                        child: Icon(
                          Icons.explore_rounded,
                          color: Colors.white,
                          size:  16.sp,
                        ),
                      ),
                      SizedBox(width: 10.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text('Biliran Island Map',
                                style: TextStyle(
                                  fontSize:   13.sp,
                                  fontWeight: FontWeight.w800,
                                  color:      AppColors.textPrimary,
                                )),
                            Text('Tourism Exploration Mode',
                                style: TextStyle(
                                  fontSize: 9.5.sp,
                                  color:    AppColors.textSecondary,
                                )),
                          ],
                        ),
                      ),
                      if (markerCount > 0)
                        Container(
                          padding: EdgeInsets.symmetric(
                              horizontal: 9.w, vertical: 3.h),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF1E3A8A), Color(0xFF0EA5E9)],
                            ),
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            '$markerCount spots',
                            style: TextStyle(
                              color:      Colors.white,
                              fontSize:   9.5.sp,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      // Real View badge — inline inside title pill
                      if (hybridMode) ...[
                        SizedBox(width: 6.w),
                        Container(
                          padding: EdgeInsets.symmetric(
                              horizontal: 8.w, vertical: 3.h),
                          decoration: BoxDecoration(
                            gradient: const LinearGradient(
                              colors: [Color(0xFF0D9488), Color(0xFF06B6D4)],
                            ),
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.satellite_alt_rounded,
                                  color: Colors.white, size: 9.sp),
                              SizedBox(width: 4.w),
                              Text('Real View',
                                  style: TextStyle(
                                    color:      Colors.white,
                                    fontSize:   9.sp,
                                    fontWeight: FontWeight.w700,
                                  )),
                            ],
                          ),
                        ).animate().fade(duration: 300.ms),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),

          SizedBox(height: 8.h),

          // Smart status chip
          AnimatedBuilder(
            animation: statusCtrl,
            builder: (_, child) => Opacity(
              opacity: statusCtrl.value,
              child: AmbientGlow(
                color:        AppColors.primary,
                blurRadius:   10,
                minOpacity:   0.04,
                maxOpacity:   0.22,
                duration:     const Duration(milliseconds: 1800),
                borderRadius: BorderRadius.circular(99),
                child: Container(
                padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 5.h),
                decoration: BoxDecoration(
                  color:        Colors.white.withValues(alpha: 0.90),
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(
                      color: AppColors.primary.withValues(alpha: 0.15)),
                  boxShadow: [
                    BoxShadow(
                      color:      Colors.black.withValues(alpha: 0.06),
                      blurRadius: 8,
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width:  10.r,
                      height: 10.r,
                      child: CircularProgressIndicator(
                        strokeWidth: 1.8,
                        color:       AppColors.primary,
                      ),
                    ),
                    SizedBox(width: 7.w),
                    Text(
                      statusText,
                      style: TextStyle(
                        fontSize:   10.sp,
                        fontWeight: FontWeight.w600,
                        color:      AppColors.primary,
                      ),
                    ),
                  ],
                ),
              ),
              ),
            ),
          ),
        ],
      ),
    ).animate().fade(duration: 400.ms).slideY(begin: -0.08, end: 0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Sea wave shimmer painter
// ─────────────────────────────────────────────────────────────────────────────

/// Subtle animated wave shimmer over the sea area of the map (top-right).
/// PROTOTYPE: purely decorative, not geo-accurate.
class _SeaWavePainter extends CustomPainter {
  _SeaWavePainter({required this.progress});
  final double progress;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..style = PaintingStyle.fill;

    // 3 slow-moving wave bands in the upper-right quadrant
    for (int i = 0; i < 3; i++) {
      final t     = (progress + i / 3.0) % 1.0;
      final y     = size.height * (0.10 + i * 0.06);
      final alpha = (math.sin(t * math.pi) * 0.025).abs();

      paint.color = const Color(0xFF0891B2).withValues(alpha: alpha);

      final path = Path();
      path.moveTo(size.width * 0.45, y);

      for (double x = size.width * 0.45; x <= size.width; x += 2) {
        final wave = math.sin((x / size.width * 4 * math.pi) +
                (t * math.pi * 2) + i * 0.8) *
            6.0;
        path.lineTo(x, y + wave);
      }

      path.lineTo(size.width, size.height * 0.0);
      path.lineTo(size.width * 0.45, size.height * 0.0);
      path.close();
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(_SeaWavePainter old) => old.progress != progress;
}

// ─────────────────────────────────────────────────────────────────────────────
// Travel Dot Painter — glowing dot that moves along the route polyline
// ─────────────────────────────────────────────────────────────────────────────

/// Paints a glowing dot that travels along the [routePoints] path.
/// Uses a simple screen-space approximation: maps LatLng range → screen rect.
/// This is a prototype approach \u2014 accurate for small geographic areas.
class _TravelDotPainter extends CustomPainter {
  _TravelDotPainter({
    required this.routePoints,
    required this.progress,
    required this.hasSea,
    required this.seaStart,
  });

  final List<LatLng> routePoints;
  final double       progress;
  final bool         hasSea;
  final int          seaStart;

  @override
  void paint(Canvas canvas, Size size) {
    if (routePoints.length < 2) return;

    // Map lat/lng range to screen pixels (prototype approximation)
    double minLat = routePoints[0].latitude,  maxLat = routePoints[0].latitude;
    double minLng = routePoints[0].longitude, maxLng = routePoints[0].longitude;
    for (final p in routePoints) {
      if (p.latitude  < minLat) minLat = p.latitude;
      if (p.latitude  > maxLat) maxLat = p.latitude;
      if (p.longitude < minLng) minLng = p.longitude;
      if (p.longitude > maxLng) maxLng = p.longitude;
    }
    final latRange = maxLat - minLat;
    final lngRange = maxLng - minLng;
    if (latRange == 0 || lngRange == 0) return;

    Offset latlngToScreen(LatLng ll) => Offset(
      (ll.longitude - minLng) / lngRange * size.width,
      (1.0 - (ll.latitude - minLat) / latRange) * size.height,
    );

    // Build the screen-space polyline
    final pts = routePoints.map(latlngToScreen).toList();

    // Compute total length and find the dot position along it
    final lengths = <double>[0.0];
    for (int i = 1; i < pts.length; i++) {
      lengths.add(lengths.last + (pts[i] - pts[i - 1]).distance);
    }
    final totalLen = lengths.last;
    if (totalLen == 0) return;

    final target = progress * totalLen;
    Offset dotPos = pts.last;
    int segIdx = pts.length - 2;
    for (int i = 0; i < lengths.length - 1; i++) {
      if (target <= lengths[i + 1]) {
        final t  = (target - lengths[i]) / (lengths[i + 1] - lengths[i]);
        dotPos   = Offset.lerp(pts[i], pts[i + 1], t)!;
        segIdx   = i;
        break;
      }
    }

    // Determine color \u2014 sea dot = cyan, land dot = navy
    final isSea = segIdx >= seaStart && hasSea;
    final color = isSea ? const Color(0xFF06B6D4) : const Color(0xFF1E40AF);

    // Outer glow halo
    canvas.drawCircle(
      dotPos,
      16,
      Paint()
        ..color      = color.withValues(alpha: 0.18)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 10),
    );

    // Mid glow
    canvas.drawCircle(
      dotPos,
      9,
      Paint()
        ..color      = color.withValues(alpha: 0.45)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5),
    );

    // Core dot
    canvas.drawCircle(dotPos, 6, Paint()..color = color);

    // White center
    canvas.drawCircle(dotPos, 2.5, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_TravelDotPainter old) =>
      old.progress != progress || old.routePoints != routePoints;
}


// ─────────────────────────────────────────────────────────────────────────────
// Quick actions panel
// ─────────────────────────────────────────────────────────────────────────────

class _QuickActions extends StatelessWidget {
  const _QuickActions({
    required this.locateActive,
    required this.routesActive,
    required this.hybridActive,
    required this.onLocate,
    required this.onRoutes,
    required this.onExplore,
    required this.onHybrid,
  });

  final bool         locateActive;
  final bool         routesActive;
  final bool         hybridActive;
  final VoidCallback onLocate;
  final VoidCallback onRoutes;
  final VoidCallback onExplore;
  final VoidCallback onHybrid;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _QuickBtn(
          icon:    locateActive ? Icons.my_location_rounded : Icons.location_searching_rounded,
          label:   'Locate',
          active:  locateActive,
          onTap:   onLocate,
          color:   AppColors.primary,
          delay:   0,
        ),
        SizedBox(height: 8.h),
        _QuickBtn(
          icon:    Icons.route_rounded,
          label:   'Routes',
          active:  routesActive,
          onTap:   onRoutes,
          color:   const Color(0xFF0891B2),
          delay:   60,
        ),
        SizedBox(height: 8.h),
        _QuickBtn(
          icon:    Icons.travel_explore_rounded,
          label:   'Explore',
          active:  false,
          onTap:   onExplore,
          color:   AppColors.accentSoft,
          delay:   120,
        ),
        SizedBox(height: 8.h),
        // Hybrid / Real View toggle
        _QuickBtn(
          icon:    hybridActive ? Icons.satellite_alt_rounded : Icons.map_rounded,
          label:   hybridActive ? 'Planning' : 'Real View',
          active:  hybridActive,
          onTap:   onHybrid,
          color:   const Color(0xFF0D9488),
          delay:   180,
        ),
      ],
    );
  }
}

class _QuickBtn extends StatelessWidget {
  const _QuickBtn({
    required this.icon,
    required this.label,
    required this.active,
    required this.onTap,
    required this.color,
    required this.delay,
  });

  final IconData     icon;
  final String       label;
  final bool         active;
  final VoidCallback onTap;
  final Color        color;
  final int          delay;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        width:  50.r,
        height: 50.r,
        decoration: BoxDecoration(
          color:        active ? color : Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          boxShadow: [
            BoxShadow(
              color:      active
                  ? color.withValues(alpha: 0.38)
                  : Colors.black.withValues(alpha: 0.10),
              blurRadius: active ? 16 : 10,
              offset:     const Offset(0, 4),
            ),
          ],
          border: Border.all(
            color: active ? color : Colors.white,
            width: 1.5,
          ),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon,
                color: active ? Colors.white : color,
                size:  18.sp),
            SizedBox(height: 2.h),
            Text(label,
                style: TextStyle(
                  color:      active ? Colors.white : AppColors.textSecondary,
                  fontSize:   7.5.sp,
                  fontWeight: FontWeight.w700,
                )),
          ],
        ),
      ),
    )
        .animate(delay: (500 + delay).ms)
        .fade(duration: 350.ms)
        .slideX(begin: 0.2, end: 0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Premium Destination Modal (bottom sheet)
// ─────────────────────────────────────────────────────────────────────────────

/// Compact floating card shown when a map marker is tapped — placed via `Positioned` in the map
/// screen's own Stack (near the top, below the TopBar), NOT a full-screen dialog. A full-screen
/// dialog would sit on top of the map and hide the land/sea route polyline `_drawRouteToDestination`
/// draws for the selected destination; this card instead leaves most of the map (and that polyline)
/// visible around it, with an explicit close button since there is no barrier to tap outside of.
///
/// Features:
///   • Compact scrollable card, height-capped so the map stays visible beneath it
///   • Real destination photo header with gradient overlay
///   • Category badge + Hidden Gem badge + advisory chip
///   • Tourism highlights row (icons)
///   • Travel info grid (fare / duration / providers / transport)
///   • Advisory details section
///   • Save / heart animation button
///   • "View Routes" primary CTA
class _DestinationModal extends StatefulWidget {
  const _DestinationModal({
    required this.destination,
    required this.onViewRoutes,
    required this.onClose,
  });
  final _Destination destination;
  final VoidCallback  onViewRoutes;
  final VoidCallback  onClose;

  @override
  State<_DestinationModal> createState() => _DestinationModalState();
}

class _DestinationModalState extends State<_DestinationModal>
    with SingleTickerProviderStateMixin {

  bool _saved = false;
  bool _collapsed = false;
  late final AnimationController _heartCtrl;
  late final Animation<double>   _heartScale;

  @override
  void initState() {
    super.initState();
    _heartCtrl = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 380),
    );
    _heartScale = TweenSequence<double>([
      TweenSequenceItem(tween: Tween(begin: 1.0, end: 1.45), weight: 40),
      TweenSequenceItem(tween: Tween(begin: 1.45, end: 0.90), weight: 30),
      TweenSequenceItem(tween: Tween(begin: 0.90, end: 1.0),  weight: 30),
    ]).animate(CurvedAnimation(parent: _heartCtrl, curve: Curves.easeOut));
  }

  @override
  void dispose() {
    _heartCtrl.dispose();
    super.dispose();
  }

  void _toggleSave() {
    HapticFeedback.selectionClick();
    setState(() => _saved = !_saved);
    _heartCtrl.forward(from: 0);
  }

  void _toggleCollapsed() {
    HapticFeedback.selectionClick();
    setState(() => _collapsed = !_collapsed);
  }

  /// Always-visible header row — lets the tourist shrink the card down to just this bar (map +
  /// route polyline fully visible beneath it) without losing the selection entirely, then bring
  /// the full card back with the same tap. The existing X button (over the hero image, further
  /// down) still fully dismisses the selection; this one just hides/shows the card's body.
  Widget _buildHandleBar() {
    return GestureDetector(
      onTap:    _toggleCollapsed,
      behavior: HitTestBehavior.opaque,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16.w, 12.h, 12.w, _collapsed ? 12.h : 2.h),
        child: Row(
          children: [
            Container(
              width:  8.r,
              height: 8.r,
              decoration: BoxDecoration(color: _cat.color, shape: BoxShape.circle),
            ),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                _dest.name,
                maxLines:  1,
                overflow:  TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize:   13.sp,
                  fontWeight: FontWeight.w800,
                  color:      AppColors.textPrimary,
                ),
              ),
            ),
            SizedBox(width: 6.w),
            Icon(
              _collapsed
                  ? Icons.keyboard_arrow_up_rounded
                  : Icons.keyboard_arrow_down_rounded,
              size:  18.sp,
              color: AppColors.textSecondary,
            ),
            SizedBox(width: 4.w),
            Text(
              _collapsed ? 'Show' : 'Hide',
              style: TextStyle(
                fontSize:   10.5.sp,
                fontWeight: FontWeight.w700,
                color:      AppColors.textSecondary,
              ),
            ),
            SizedBox(width: 12.w),
            GestureDetector(
              onTap: widget.onClose,
              child: Icon(Icons.close_rounded, size: 18.sp, color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  _Destination get _dest => widget.destination;
  _SpotCategory get _cat => _dest.category;

  Color get _advisoryColor {
    switch (_dest.advisoryLevel) {
      case 3: return const Color(0xFFEF4444);
      case 2: return const Color(0xFFF59E0B);
      case 1: return const Color(0xFF0EA5E9);
      default: return AppColors.success;
    }
  }

  String get _advisoryLabel {
    switch (_dest.advisoryLevel) {
      case 3: return 'High Risk';
      case 2: return 'Moderate Risk';
      case 1: return 'Advisory';
      default: return 'All Clear';
    }
  }

  String get _advisoryDescription {
    switch (_dest.advisoryLevel) {
      case 3: return 'Exercise extreme caution. Check advisories before travel.';
      case 2: return 'Use caution. Conditions may affect travel plans.';
      case 1: return 'Minor advisories in effect. Travel is generally safe.';
      default: return 'Conditions are favorable. Enjoy your trip!';
    }
  }

  IconData get _advisoryIcon {
    switch (_dest.advisoryLevel) {
      case 3: return Icons.warning_rounded;
      case 2: return Icons.report_problem_rounded;
      case 1: return Icons.info_rounded;
      default: return Icons.check_circle_rounded;
    }
  }

  // ── Highlights data ───────────────────────────────────────────────────────────
  List<(IconData, String, Color)> get _highlights {
    final list = <(IconData, String, Color)>[];
    if (_dest.isHiddenGem) {
      list.add((Icons.auto_awesome_rounded, 'Hidden Gem', const Color(0xFFF59E0B)));
    }
    if (_dest.advisoryLevel == 0) {
      list.add((Icons.family_restroom_rounded, 'Family Friendly', AppColors.success));
    }
    if (_dest.category == _SpotCategory.beach || _dest.category == _SpotCategory.island) {
      list.add((Icons.scuba_diving_rounded, 'Snorkeling', const Color(0xFF0891B2)));
    }
    if (_dest.category == _SpotCategory.island) {
      list.add((Icons.wb_sunny_rounded, 'Sunset Spot', const Color(0xFFFB923C)));
    }
    if (_dest.category == _SpotCategory.waterfall) {
      list.add((Icons.water_rounded, 'Swimming', const Color(0xFF06B6D4)));
    }
    if (_dest.category == _SpotCategory.mountain) {
      list.add((Icons.hiking_rounded, 'Trekking', AppColors.success));
    }
    if (_dest.providers >= 4) {
      list.add((Icons.verified_rounded, 'Popular', AppColors.primary));
    }
    return list;
  }

  // ── Transport types ───────────────────────────────────────────────────────────
  List<(IconData, String)> get _transports {
    final list = <(IconData, String)>[];
    if (_dest.category == _SpotCategory.island ||
        (_dest.id == 'sambawan' || _dest.id == 'maripipi')) {
      list.add((Icons.directions_boat_rounded, 'Sea Transfer'));
    }
    if (_dest.category != _SpotCategory.island) {
      list.add((Icons.airport_shuttle_rounded, 'Land Travel'));
    }
    list.add((Icons.two_wheeler_rounded, 'Habal-habal'));
    return list;
  }

  /// A destination's `imageAsset` is either a bundled asset path (offline fallback samples)
  /// or a real network URL (the destination's cover photo from the backend) — render whichever
  /// it actually is, instead of assuming it's always a local asset.
  Widget _heroImage() {
    final path = _dest.imageAsset;
    if (path == null || path.isEmpty) {
      return Container(
        color: _cat.color.withValues(alpha: 0.15),
        child: Icon(_cat.icon, size: 64.sp, color: _cat.color.withValues(alpha: 0.25)),
      );
    }
    final errorFallback = Container(
      color: _cat.color.withValues(alpha: 0.15),
      child: Icon(_cat.icon, size: 64.sp, color: _cat.color.withValues(alpha: 0.25)),
    );
    return Hero(
      tag: 'dest_image_${_dest.id}',
      child: path.startsWith('http')
          ? Image.network(
              path,
              fit:       BoxFit.cover,
              alignment: Alignment.center,
              loadingBuilder: (_, child, progress) =>
                  progress == null ? child : errorFallback,
              errorBuilder: (_, _, _) => errorFallback,
            )
          : Image.asset(
              path,
              fit:          BoxFit.cover,
              alignment:    Alignment.center,
              errorBuilder: (_, _, _) => errorFallback,
            ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // Positioned by the parent (left/right insets, a fixed `top`) — this just needs to cap its own
    // HEIGHT so most of the map (and the route polyline on it) stays visible below the card; width
    // comes entirely from the parent's constraints.
    final maxHeight = MediaQuery.of(context).size.height * 0.40;

    return Material(
      type:  MaterialType.transparency,
      child: Container(
        constraints: BoxConstraints(maxHeight: maxHeight),
        decoration: BoxDecoration(
          color:        Colors.white,
          borderRadius: BorderRadius.circular(24.r),
          boxShadow: [
            BoxShadow(
              color:      Colors.black.withValues(alpha: 0.30),
              blurRadius: 28,
              offset:     const Offset(0, 10),
            ),
          ],
        ),
        clipBehavior: Clip.antiAlias,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _buildHandleBar(),
            Flexible(
              child: AnimatedSize(
                duration:  const Duration(milliseconds: 260),
                curve:     Curves.easeOutCubic,
                alignment: Alignment.topCenter,
                child: _collapsed
                    ? const SizedBox(width: double.infinity)
                    : Stack(
          children: [
            ListView(
              shrinkWrap: true,
              padding:    EdgeInsets.zero,
              physics:    const BouncingScrollPhysics(),
              children: [

              // ── Hero image ─────────────────────────────────────────────────
              Padding(
                padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 0),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(20.r),
                  child: SizedBox(
                    height: 130.h,
                    width:  double.infinity,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        _heroImage(),

                        // Gradient overlay
                        Positioned.fill(
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin:  Alignment.topCenter,
                                end:    Alignment.bottomCenter,
                                colors: [
                                  Colors.transparent,
                                  Colors.black.withValues(alpha: 0.55),
                                ],
                                stops: const [0.45, 1.0],
                              ),
                            ),
                          ),
                        ),

                        // Category badge (top-left)
                        Positioned(
                          top: 12.h, left: 12.w,
                          child: _CategoryBadge(cat: _cat),
                        ),

                        // Hidden gem badge (top-right area)
                        if (_dest.isHiddenGem)
                          Positioned(
                            top:   12.h,
                            right: 12.w,
                            child: Container(
                              padding: EdgeInsets.symmetric(
                                  horizontal: 10.w, vertical: 5.h),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(
                                  colors: [Color(0xFFFB923C), Color(0xFFF59E0B)],
                                ),
                                borderRadius: BorderRadius.circular(99),
                                boxShadow: [
                                  BoxShadow(
                                    color: const Color(0xFFF59E0B)
                                        .withValues(alpha: 0.35),
                                    blurRadius: 12,
                                  ),
                                ],
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text('✨', style: TextStyle(fontSize: 11.sp)),
                                  SizedBox(width: 4.w),
                                  Text('Hidden Gem',
                                      style: TextStyle(
                                        color:      Colors.white,
                                        fontSize:   10.sp,
                                        fontWeight: FontWeight.w800,
                                      )),
                                ],
                              ),
                            ),
                          ),

                        // Name + tagline at bottom of image
                        Positioned(
                          bottom: 12.h, left: 14.w, right: 60.w,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(_dest.name,
                                  style: TextStyle(
                                    color:      Colors.white,
                                    fontSize:   20.sp,
                                    fontWeight: FontWeight.w900,
                                    height:     1.1,
                                    shadows:    const [Shadow(
                                        color:      Colors.black54,
                                        blurRadius: 6)],
                                  )),
                              SizedBox(height: 3.h),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.location_on_rounded,
                                      color: Colors.white70, size: 11.sp),
                                  SizedBox(width: 3.w),
                                  Flexible(
                                    child: Text(_dest.tagline,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color:    Colors.white70,
                                          fontSize: 10.sp,
                                          shadows:  const [Shadow(
                                              color:      Colors.black54,
                                              blurRadius: 4)],
                                        )),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),

                        // Heart / save button (bottom-right of image)
                        Positioned(
                          bottom: 10.h, right: 12.w,
                          child: GestureDetector(
                            onTap: _toggleSave,
                            child: AnimatedBuilder(
                              animation: _heartScale,
                              builder: (_, child) => Transform.scale(
                                scale: _heartScale.value,
                                child: child,
                              ),
                              child: Container(
                                width:  44.r,
                                height: 44.r,
                                decoration: BoxDecoration(
                                  color:        _saved
                                      ? const Color(0xFFEF4444)
                                      : Colors.white.withValues(alpha: 0.90),
                                  shape: BoxShape.circle,
                                  boxShadow: [
                                    BoxShadow(
                                      color:      Colors.black.withValues(alpha: 0.18),
                                      blurRadius: 12,
                                    ),
                                  ],
                                ),
                                child: Icon(
                                  _saved
                                      ? Icons.favorite_rounded
                                      : Icons.favorite_border_rounded,
                                  color: _saved
                                      ? Colors.white
                                      : const Color(0xFFEF4444),
                                  size: 20.sp,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ).animate().fade(duration: 300.ms).slideY(begin: 0.06, end: 0),

              SizedBox(height: 16.h),

              // ── Tourism Highlights ─────────────────────────────────────────
              if (_highlights.isNotEmpty) ...[
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: _highlights.asMap().entries.map((e) {
                        final h = e.value;
                        return Padding(
                          padding: EdgeInsets.only(right: 8.w),
                          child: Container(
                            padding: EdgeInsets.symmetric(
                                horizontal: 11.w, vertical: 6.h),
                            decoration: BoxDecoration(
                              color:        h.$3.withValues(alpha: 0.10),
                              borderRadius: BorderRadius.circular(99),
                              border: Border.all(
                                  color: h.$3.withValues(alpha: 0.30)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(h.$1, color: h.$3, size: 12.sp),
                                SizedBox(width: 5.w),
                                Text(h.$2,
                                    style: TextStyle(
                                      color:      h.$3,
                                      fontSize:   10.sp,
                                      fontWeight: FontWeight.w700,
                                    )),
                              ],
                            ),
                          ).animate(delay: (e.key * 60).ms)
                              .fade(duration: 300.ms)
                              .slideX(begin: 0.1, end: 0),
                        );
                      }).toList(),
                    ),
                  ),
                ),
                SizedBox(height: 16.h),
              ],

              // ── Description ────────────────────────────────────────────────
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                child: Text(_dest.description,
                    style: TextStyle(
                      fontSize: 13.sp,
                      color:    AppColors.textSecondary,
                      height:   1.65,
                    )),
              ),

              SizedBox(height: 16.h),

              // ── Travel info grid ───────────────────────────────────────────
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                child: Row(
                  children: [
                    Expanded(child: _InfoTile(
                      icon:  Icons.payments_rounded,
                      label: 'Est. Fare',
                      value: _dest.fare,
                      color: AppColors.accent,
                    )),
                    SizedBox(width: 10.w),
                    Expanded(child: _InfoTile(
                      icon:  Icons.access_time_rounded,
                      label: 'Travel Time',
                      value: _dest.duration,
                      color: AppColors.primary,
                    )),
                    SizedBox(width: 10.w),
                    Expanded(child: _InfoTile(
                      icon:  Icons.verified_rounded,
                      label: 'Providers',
                      value: '${_dest.providers} verified',
                      color: AppColors.success,
                    )),
                  ],
                ),
              ),

              SizedBox(height: 14.h),

              // ── Transport types ────────────────────────────────────────────
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Getting There',
                        style: TextStyle(
                          fontSize:   12.sp,
                          fontWeight: FontWeight.w800,
                          color:      AppColors.textPrimary,
                        )),
                    SizedBox(height: 8.h),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: _transports.map((t) => Padding(
                          padding: EdgeInsets.only(right: 8.w),
                          child: Container(
                            padding: EdgeInsets.symmetric(
                                horizontal: 12.w, vertical: 7.h),
                            decoration: BoxDecoration(
                              color:        AppColors.primary.withValues(alpha: 0.06),
                              borderRadius: BorderRadius.circular(12.r),
                              border: Border.all(
                                  color: AppColors.primary.withValues(alpha: 0.15)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(t.$1, color: AppColors.primary, size: 14.sp),
                                SizedBox(width: 6.w),
                                Text(t.$2,
                                    style: TextStyle(
                                      color:      AppColors.textPrimary,
                                      fontSize:   10.5.sp,
                                      fontWeight: FontWeight.w700,
                                    )),
                              ],
                            ),
                          ),
                        )).toList(),
                      ),
                    ),
                  ],
                ),
              ),

              SizedBox(height: 14.h),

              // ── Advisory section ───────────────────────────────────────────
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                child: Container(
                  padding: EdgeInsets.all(14.r),
                  decoration: BoxDecoration(
                    color:        _advisoryColor.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(16.r),
                    border: Border.all(
                        color: _advisoryColor.withValues(alpha: 0.25)),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width:  36.r,
                        height: 36.r,
                        decoration: BoxDecoration(
                          color:        _advisoryColor.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(10.r),
                        ),
                        child: Icon(_advisoryIcon,
                            color: _advisoryColor, size: 18.sp),
                      ),
                      SizedBox(width: 12.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              padding: EdgeInsets.symmetric(
                                  horizontal: 8.w, vertical: 3.h),
                              decoration: BoxDecoration(
                                color:        _advisoryColor,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(_advisoryLabel,
                                  style: TextStyle(
                                    color:      Colors.white,
                                    fontSize:   9.sp,
                                    fontWeight: FontWeight.w800,
                                  )),
                            ),
                            SizedBox(height: 5.h),
                            Text(_advisoryDescription,
                                style: TextStyle(
                                  fontSize: 11.sp,
                                  color:    AppColors.textSecondary,
                                  height:   1.5,
                                )),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              SizedBox(height: 22.h),

              // ── Action buttons ─────────────────────────────────────────────
              Padding(
                padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 20.h),
                child: Column(
                  children: [
                    // Primary: View Routes
                    GestureDetector(
                      onTap: widget.onViewRoutes,
                      child: Container(
                        width:  double.infinity,
                        height: 52.h,
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            begin:  Alignment.centerLeft,
                            end:    Alignment.centerRight,
                            colors: [Color(0xFF1E3A8A), Color(0xFF0EA5E9)],
                          ),
                          borderRadius: BorderRadius.circular(16.r),
                          boxShadow: [
                            BoxShadow(
                              color:      const Color(0xFF1E3A8A)
                                  .withValues(alpha: 0.32),
                              blurRadius: 18,
                              offset:     const Offset(0, 6),
                            ),
                          ],
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.route_rounded,
                                color: Colors.white, size: 18.sp),
                            SizedBox(width: 10.w),
                            Text('View Routes',
                                style: TextStyle(
                                  color:         Colors.white,
                                  fontSize:      15.sp,
                                  fontWeight:    FontWeight.w800,
                                  letterSpacing: 0.3,
                                )),
                          ],
                        ),
                      ),
                    ),

                    SizedBox(height: 10.h),

                    // Secondary: Save Destination
                    GestureDetector(
                      onTap: _toggleSave,
                      child: AnimatedContainer(
                        duration: const Duration(milliseconds: 280),
                        width:  double.infinity,
                        height: 48.h,
                        decoration: BoxDecoration(
                          color:        _saved
                              ? const Color(0xFFEF4444).withValues(alpha: 0.10)
                              : Colors.white,
                          borderRadius: BorderRadius.circular(16.r),
                          border: Border.all(
                            color: _saved
                                ? const Color(0xFFEF4444).withValues(alpha: 0.40)
                                : AppColors.divider,
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            AnimatedBuilder(
                              animation: _heartScale,
                              builder: (_, child) => Transform.scale(
                                scale: _heartScale.value,
                                child: child,
                              ),
                              child: Icon(
                                _saved
                                    ? Icons.favorite_rounded
                                    : Icons.favorite_border_rounded,
                                color: _saved
                                    ? const Color(0xFFEF4444)
                                    : AppColors.textSecondary,
                                size: 18.sp,
                              ),
                            ),
                            SizedBox(width: 8.w),
                            Text(
                              _saved
                                  ? 'Saved to Favorites'
                                  : 'Save Destination',
                              style: TextStyle(
                                color:      _saved
                                    ? const Color(0xFFEF4444)
                                    : AppColors.textSecondary,
                                fontSize:   13.sp,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
                  ],
                ),

                // ── Close button, floating top-right over the hero image ─────
                Positioned(
                  top:   12.h,
                  right: 12.w,
                  child: GestureDetector(
                    onTap: widget.onClose,
                    child: Container(
                      width:  36.r,
                      height: 36.r,
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.38),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(Icons.close_rounded,
                          color: Colors.white, size: 18.sp),
                    ),
                  ),
                ),
          ],
        ), // Stack
              ), // AnimatedSize
            ), // Flexible
          ],
        ), // Column
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Reusable modal sub-widgets
// ─────────────────────────────────────────────────────────────────────────────

class _CategoryBadge extends StatelessWidget {
  const _CategoryBadge({required this.cat});
  final _SpotCategory cat;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
      decoration: BoxDecoration(
        color:        cat.color.withValues(alpha: 0.88),
        borderRadius: BorderRadius.circular(99),
        boxShadow: [
          BoxShadow(color: cat.color.withValues(alpha: 0.40), blurRadius: 10),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(cat.icon, color: Colors.white, size: 11.sp),
          SizedBox(width: 5.w),
          Text(cat.label,
              style: TextStyle(
                color:      Colors.white,
                fontSize:   10.sp,
                fontWeight: FontWeight.w800,
              )),
        ],
      ),
    );
  }
}

class _InfoTile extends StatelessWidget {
  const _InfoTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.color,
  });
  final IconData icon;
  final String   label;
  final String   value;
  final Color    color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
      decoration: BoxDecoration(
        color:        color.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: color.withValues(alpha: 0.15)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: color, size: 16.sp),
          SizedBox(height: 6.h),
          Text(label,
              style: TextStyle(
                fontSize: 8.5.sp,
                color:    AppColors.textSecondary,
              )),
          SizedBox(height: 2.h),
          Text(value,
              style: TextStyle(
                fontSize:   11.sp,
                fontWeight: FontWeight.w800,
                color:      color,
              )),
        ],
      ),
    );
  }
}


// ─────────────────────────────────────────────────────────────────────────────
// Error card
// ─────────────────────────────────────────────────────────────────────────────

class _MapErrorCard extends StatelessWidget {
  const _MapErrorCard();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 28.w),
      child: Container(
        padding: EdgeInsets.all(24.r),
        decoration: BoxDecoration(
          color:        Colors.white,
          borderRadius: BorderRadius.circular(22.r),
          boxShadow: [
            BoxShadow(
              color:      Colors.black.withValues(alpha: 0.15),
              blurRadius: 32,
              offset:     const Offset(0, 10),
            ),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width:  72.w,
              height: 72.w,
              child: Lottie.asset(AppAssets.mapLottie, fit: BoxFit.contain),
            ),
            SizedBox(height: 12.h),
            Text('Map could not load',
                style: TextStyle(
                  fontSize:   15.sp,
                  fontWeight: FontWeight.w800,
                  color:      AppColors.textPrimary,
                )),
            SizedBox(height: 10.h),
            Text(
              'Enable Maps SDK in Google Cloud Console\n'
              'or check your API key configuration.',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11.sp,
                color:    AppColors.textSecondary,
                height:   1.6,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── F11 — Personal Transportation sea-crossing panel ───────────────────────────

/// Bottom sheet shown when Personal Transpo's deep-linked destination needs a sea crossing: the
/// boat leg's real fare/schedule/provider from `getSeaCrossingInfo`, plus EVERY advisory for this
/// destination — unfiltered, since Personal mode has no alternative route to fall back to.
class _SeaCrossingSheet extends StatelessWidget {
  const _SeaCrossingSheet({required this.seaInfo, required this.advisories});
  final SeaCrossingInfo seaInfo;
  final List<TravelAdvisory> advisories;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 20.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 36.w, height: 4.h,
                decoration: BoxDecoration(
                  color: AppColors.divider,
                  borderRadius: BorderRadius.circular(2.r),
                ),
              ),
            ),
            SizedBox(height: 16.h),
            Row(
              children: [
                Icon(Icons.directions_boat_filled_rounded, color: AppColors.info, size: 22.sp),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text(
                    'This destination needs a sea crossing',
                    style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
                  ),
                ),
              ],
            ),
            if (seaInfo.portName != null) ...[
              SizedBox(height: 4.h),
              Text(
                'Drive to ${seaInfo.portName}, then take a boat the rest of the way.',
                style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary),
              ),
            ],
            SizedBox(height: 16.h),
            for (final leg in seaInfo.legs)
              Container(
                margin: EdgeInsets.only(bottom: 10.h),
                padding: EdgeInsets.all(12.r),
                decoration: BoxDecoration(
                  color: AppColors.info.withValues(alpha: 0.06),
                  borderRadius: BorderRadius.circular(12.r),
                  border: Border.all(color: AppColors.info.withValues(alpha: 0.18)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${leg.fromName} → ${leg.toName}',
                      style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                    ),
                    SizedBox(height: 4.h),
                    Row(
                      children: [
                        Text(leg.fareLabel,
                            style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w800, color: AppColors.accent)),
                        SizedBox(width: 10.w),
                        Text('${leg.durationMinutes} min',
                            style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
                      ],
                    ),
                    if (leg.providerName != null) ...[
                      SizedBox(height: 4.h),
                      Row(
                        children: [
                          Flexible(
                            child: Text(leg.providerName!,
                                style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary),
                                overflow: TextOverflow.ellipsis),
                          ),
                          if (leg.providerVerified) ...[
                            SizedBox(width: 4.w),
                            Icon(Icons.verified_rounded, size: 12.sp, color: AppColors.primary),
                          ],
                        ],
                      ),
                    ],
                    if (leg.scheduleDepartureTimes != null && leg.scheduleDepartureTimes!.isNotEmpty) ...[
                      SizedBox(height: 4.h),
                      Text(
                        'Departs: ${leg.scheduleDepartureTimes!.join(', ')}',
                        style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary),
                      ),
                    ],
                  ],
                ),
              ),
            if (advisories.isNotEmpty) ...[
              SizedBox(height: 4.h),
              Text(
                'Advisories',
                style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
              ),
              SizedBox(height: 8.h),
              for (final a in advisories)
                Container(
                  margin: EdgeInsets.only(bottom: 8.h),
                  padding: EdgeInsets.all(10.r),
                  decoration: BoxDecoration(
                    color: AppColors.warning.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(10.r),
                    border: Border.all(color: AppColors.warning.withValues(alpha: 0.22)),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.info_outline_rounded, size: 14.sp, color: AppColors.warning),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(a.title,
                                style: TextStyle(fontSize: 11.5.sp, fontWeight: FontWeight.w700)),
                            Text(a.message, style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
