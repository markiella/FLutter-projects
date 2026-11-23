import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:maplibre_gl/maplibre_gl.dart' as maplibre;
import 'package:provider/provider.dart';

import '../../../widgets/pinned_header.dart';
import '../../../widgets/ride_steps_view.dart';
import '../../../widgets/trip_options_bar.dart';
import '../../../core/preferences/trip_options.dart';
import '../../../core/services/directions_service.dart';
import '../../../core/network/map_camera_utils.dart';
import '../../../core/network/map_style.dart';
import '../../../core/router/app_router.dart';
import '../../../core/services/location_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../data/models/destination_model.dart';
import '../../../data/providers/biliran_providers.dart';
import '../../../data/providers/service_provider.dart';
import '../../../data/transport/journey.dart';
import '../../../data/transport/route_option.dart';
import '../../../data/transport/transport_route.dart';
import '../../../widgets/ambient/breathing_card.dart';
import '../../../widgets/ambient/ocean_shimmer.dart';
import '../../../widgets/provider_card.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../../l10n/app_localizations.dart';
import '../../home/widgets/section_state_card.dart';
import '../../routes/repositories/route_repository.dart';
import '../../routes/services/route_api_service.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Route Selection Screen
// ─────────────────────────────────────────────────────────────────────────────

/// Displays 3–5 official route options for a chosen destination.
/// User selects one before proceeding to the itinerary result screen.
class RouteSelectionScreen extends StatefulWidget {
  const RouteSelectionScreen({
    super.key,
    this.destination = 'Sambawan Island',
    this.payload,
    this.routeApi,
  });

  /// Injectable for tests.
  final RouteApiService? routeApi;

  final String             destination;
  /// Shared transition payload — carries hero tag + image through the flow.
  final TransitionPayload? payload;

  @override
  State<RouteSelectionScreen> createState() => _RouteSelectionScreenState();
}

class _RouteSelectionScreenState extends State<RouteSelectionScreen> {
  String? _selectedId;

  /// Starting point. Comes from the payload (Home / earlier screen) or from the
  /// picker below — never defaulted.
  String?       _origin;
  List<String>? _origins;
  bool          _originsLoading = false;
  Object?       _originsError;

  /// Set only when `_origin` was auto-resolved from the device's live GPS fix (not the manual chip
  /// picker) — drives the "Resolved from your location" banner + the live-location-to-starting-point
  /// polyline preview. Cleared the moment the tourist picks a different origin manually.
  NearestStartingPointResult? _gpsResolved;
  LatLng?                     _userLatLng;
  bool                        _resolvingLocation = false;

  late final RouteApiService  _routeApi        = widget.routeApi ?? RouteApiService();
  final LocationService       _locationService = LocationService();

  /// Passengers, fare basis or departure changed: the server prices and times the journeys again.
  void _onTripOptions() => _fetchRoutes();

  @override
  void dispose() {
    TripOptions.instance.removeListener(_onTripOptions);
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    TripOptions.instance.addListener(_onTripOptions);
    final o = widget.payload?.originName;
    _origin = (o != null && o.isNotEmpty) ? o : null;
    _loadOrigins();
    if (_origin != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _fetchRoutes());
    } else {
      // No origin carried in from an earlier screen — try to resolve one from the tourist's live
      // location. The manual chip picker (built from _origins) remains available immediately either
      // way; this only pre-fills it when it succeeds, it never blocks the screen.
      _resolveOriginFromGps();
    }
  }

  /// Resolves the device's live GPS position to the nearest active municipal starting point. Silent,
  /// best-effort: any failure (service off, permission denied, nothing in range, network error) just
  /// leaves `_origin` null so the existing manual chip picker is the fallback — never surfaced as a
  /// blocking error on this screen.
  Future<void> _resolveOriginFromGps() async {
    if (!mounted) return;
    setState(() => _resolvingLocation = true);
    try {
      final locationResult = await _locationService.getCurrentPosition();
      if (!locationResult.isSuccess || locationResult.position == null) return;
      final pos = locationResult.position!;
      if (!mounted) return;
      final nearest = await _routeApi.getNearestStartingPoint(
        latitude: pos.latitude,
        longitude: pos.longitude,
      );
      if (!mounted || nearest == null) return;
      setState(() {
        _userLatLng  = LatLng(pos.latitude, pos.longitude);
        _gpsResolved = nearest;
        _origin      = nearest.name;
        _selectedId  = null;
      });
      _fetchRoutes();
    } catch (_) {
      // Swallow — manual origin selection remains fully available.
    } finally {
      if (mounted) setState(() => _resolvingLocation = false);
    }
  }

  Future<void> _loadOrigins() async {
    setState(() { _originsLoading = true; _originsError = null; });
    try {
      final o = await _routeApi.getAvailableOrigins();
      if (!mounted) return;
      setState(() { _origins = o; _originsLoading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() { _originsError = e; _originsLoading = false; });
    }
  }

  void _fetchRoutes() {
    final origin = _origin;
    if (origin == null || !mounted) return;
    final destRepo = context.read<TouristDestinationRepository>();
    DestinationItem? destItem;
    for (final d in destRepo.destinations) {
      if (d.title.toLowerCase().contains(widget.destination.toLowerCase()) ||
          widget.destination.toLowerCase().contains(d.title.toLowerCase())) {
        destItem = d;
        break;
      }
    }
    if (destItem == null) return; // never substitute another destination
    context.read<TouristRouteRepository>()
        .fetchRoutesForDestination(destination: destItem, originName: origin);
  }

  void _selectOrigin(String? o) {
    setState(() {
      _origin = o;
      _selectedId = null;
      // A manual pick overrides/clears any GPS auto-resolution — the banner and polyline preview
      // are only shown while the current origin actually came from GPS.
      if (o != _gpsResolved?.name) _gpsResolved = null;
    });
    _fetchRoutes();
  }

  void _proceed(RouteOption? selected) {
    final origin = _origin;
    if (selected == null || origin == null) return;
    final gps = (_gpsResolved?.name == origin) ? _gpsResolved : null;
    // Forward payload (with destination + origin) to generating screen
    final payload = (widget.payload ?? TransitionPayload(
      destinationName: widget.destination,
      heroTag: 'dest_image_${widget.destination.toLowerCase().replaceAll(' ', '_')}',
    )).copyWith(
      destinationName: widget.destination,
      originName: origin,
      originResolvedByGps: gps != null,
      originLatitude: gps?.latitude,
      originLongitude: gps?.longitude,
      selectedRouteId: selected.id,
    );
    context.push(AppRouter.generating, extra: payload);
  }

  @override
  Widget build(BuildContext context) {
    final routeRepo = context.watch<TouristRouteRepository>();
    final l10n = AppLocalizations.of(context)!;
    // Only real backend routes for the chosen origin — the static offline
    // options are never shown here (they are all Naval-based).
    final options = (_origin == null || routeRepo.isUsingFallback)
        ? const <RouteOption>[]
        : routeRepo.routeOptions;

    RouteOption? selected;
    if (_selectedId != null) {
      try {
        selected = options.firstWhere((o) => o.id == _selectedId);
      } catch (_) {}
    }

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: MediaQuery.removePadding(
        removeTop: true,
        context: context,
        child: CustomScrollView(
          physics: const BouncingScrollPhysics(),
          slivers: [

          // ── Hero header ──────────────────────────────────────────────────
          SliverPersistentHeader(
            pinned: true,
            delegate: PinnedHeaderDelegate(
              maxHeight: 240.h,
              statusBarH: MediaQueryData.fromView(View.of(context)).padding.top,
              header: _buildHeader(context, optionsCount: options.length),
              collapsedTitle: 'Route Options',
              collapsedSubtitle: widget.destination,
            ),
          ),

          // ── Source attribution ───────────────────────────────────────────
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 0),
              child: _SourceBanner(),
            ),
          ),

          // ── Section label ────────────────────────────────────────────────
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 8.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Choose Your Route',
                    style: TextStyle(
                      fontSize:   19.sp,
                      fontWeight: FontWeight.w800,
                      color:      AppColors.textPrimary,
                    ),
                  ).animate(delay: 200.ms).fade().slideY(begin: 0.1, end: 0),
                  SizedBox(height: 4.h),
                  Text(
                    'Select the route that best fits your budget and schedule.',
                    style: TextStyle(
                      fontSize: 12.5.sp,
                      color:    AppColors.textSecondary,
                      height:   1.45,
                    ),
                  ).animate(delay: 280.ms).fade(),
                ],
              ),
            ),
          ),

          // ── Starting point ───────────────────────────────────────────────
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 0),
              child: _buildOriginPicker(l10n),
            ),
          ),

          // ── State card (no origin / loading / error / none) ──────────────
          if (options.isEmpty)
            SliverToBoxAdapter(child: _buildStateCard(l10n, routeRepo)),

          // ── Route option cards ───────────────────────────────────────────
          SliverList(
            delegate: SliverChildBuilderDelegate(
              (_, i) => Padding(
                padding: EdgeInsets.fromLTRB(20.w, 0, 20.w, 12.h),
                child: _RouteCard(
                  option:     options[i],
                  isSelected: options[i].id == _selectedId,
                  index:      i,
                  onTap:      () => setState(() => _selectedId = options[i].id),
                  destinationName: options[i].destinationName ?? widget.destination,
                ),
              ),
              childCount: options.length,
            ),
          ),

          // ── CTA + bottom clearance ───────────────────────────────────────
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 8.h, 20.w, 40.h),
              child: _ProceedButton(
                enabled:      _selectedId != null && _origin != null,
                selectedFare: selected?.totalFareLabel,
                onTap:        () => _proceed(selected),
              ),
            ),
          ),
        ],
        ),
      ),
    );
  }

  Widget _buildOriginPicker(AppLocalizations l10n) {
    final resolved = _gpsResolved;
    // The manual chip picker (fallback) is ALWAYS available immediately — GPS resolution never hides
    // or blocks it, it only ever adds a banner above it once/if it succeeds.
    final chipPicker = _buildOriginChips(l10n);

    final children = <Widget>[
      if (_resolvingLocation && _origin == null) ...[
        Row(
          children: [
            SizedBox(width: 14.w, height: 14.w, child: const CircularProgressIndicator(strokeWidth: 2)),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                'Checking your location for the nearest starting point…',
                style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary),
              ),
            ),
          ],
        ),
        SizedBox(height: 10.h),
      ],
      if (resolved != null && _origin == resolved.name) ...[
        _ResolvedOriginBanner(
          resolved: resolved,
          userLatLng: _userLatLng,
          onChangeManually: () => _selectOrigin(null),
        ),
        SizedBox(height: 10.h),
      ],
      chipPicker,
      SizedBox(height: 12.h),
      const TripOptionsBar(key: Key('route-trip-options')),
    ];

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }

  Widget _buildOriginChips(AppLocalizations l10n) {
    if (_originsLoading && _origin == null) {
      return const LinearProgressIndicator();
    }
    if (_origins == null) {
      // Origins could not be loaded: show the chosen origin (if any) as text.
      return Text(
        _origin == null ? '' : '${l10n.routeStartingFrom}: $_origin',
        style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(l10n.routeStartingFrom,
            style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700)),
        SizedBox(height: 6.h),
        Wrap(
          spacing: 8.w, runSpacing: 4.h,
          children: [
            for (final o in {..._origins!, ?_origin})
              ChoiceChip(
                label:    Text(o),
                selected: o == _origin,
                onSelected: (sel) => _selectOrigin(sel ? o : null),
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildStateCard(AppLocalizations l10n, TouristRouteRepository repo) {
    if (_origin == null) {
      if (_originsLoading) {
        return SectionStateCard(message: l10n.loading, isLoading: true);
      }
      if (_originsError != null) {
        return SectionStateCard(
            isError: true, message: l10n.serverUnreachable, onRetry: _loadOrigins);
      }
      if (_origins != null && _origins!.isEmpty) {
        return SectionStateCard(icon: Icons.alt_route_rounded, message: l10n.routeOriginsEmpty);
      }
      return SectionStateCard(icon: Icons.pin_drop_outlined, keepIcon: true, message: l10n.routeChooseOrigin);
    }
    if (repo.isLoading) {
      return SectionStateCard(message: l10n.loading, isLoading: true);
    }
    if (repo.isUsingFallback && repo.errorMessage != null) {
      return SectionStateCard(
          isError: true, message: l10n.serverUnreachable, onRetry: _fetchRoutes);
    }
    return SectionStateCard(
        icon: Icons.alt_route_rounded, message: l10n.routeNoneForOrigin(_origin!));
  }

  // ── Image-based hero header ────────────────────────────────────────────────
  Widget _buildHeader(BuildContext context, {int optionsCount = 3}) {
    final heroTag    = widget.payload?.heroTag    ?? 'dest_image_route';
    final imageAsset = widget.payload?.imageAsset ?? 'assets/images/sambawan.jpg';
    return SizedBox(
      height: 240.h,
      child: Stack(
        fit: StackFit.expand,
        children: [
          // ── Background image — Hero shared element ────────────────────────
          Hero(
            tag: heroTag,
            child: ClipRRect(
              borderRadius:
                  const BorderRadius.vertical(bottom: Radius.circular(32)),
              child: DestinationImage(imageAsset),
            ),
          ),

          // ── Dark gradient overlay ─────────────────────────────────────────
          ClipRRect(
            borderRadius:
                const BorderRadius.vertical(bottom: Radius.circular(32)),
            child: Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin:  Alignment.topCenter,
                  end:    Alignment.bottomCenter,
                  colors: [
                    Colors.black.withValues(alpha: 0.28),
                    Colors.black.withValues(alpha: 0.70),
                  ],
                ),
              ),
            ),
          ),

          // ── Ocean shimmer at bottom of header (sea-route indicator) ───────
          Positioned(
            bottom: 0, left: 0, right: 0,
            child: const OceanShimmer(
              height:    44,
              amplitude: 5.0,
              opacity:   0.38,
              waveColor: Color(0xFF7DD3FC),
            ),
          ),

          // ── Content ───────────────────────────────────────────────────────
          SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 14.h, 20.w, 24.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Back button
                  GestureDetector(
                    onTap: () => context.pop(),
                    child: Container(
                      width: 38.r, height: 38.r,
                      decoration: BoxDecoration(
                        color:        Colors.white.withValues(alpha: 0.22),
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                      child: Icon(Icons.arrow_back_ios_new_rounded,
                          size: 16.sp, color: Colors.white),
                    ),
                  ),

                  const Spacer(),

                  // Title
                  Text(
                    'Route Options',
                    style: TextStyle(
                      fontSize:   28.sp,
                      fontWeight: FontWeight.w800,
                      color:      Colors.white,
                      shadows: [
                        Shadow(
                          color:  Colors.black.withValues(alpha: 0.30),
                          offset: const Offset(0, 2),
                          blurRadius: 6,
                        ),
                      ],
                    ),
                  ).animate().fade(duration: 500.ms).slideY(begin: 0.15, end: 0),

                  SizedBox(height: 4.h),

                  // Destination row
                  Row(
                    children: [
                      Icon(Icons.location_on_rounded,
                          color: Colors.white.withValues(alpha: 0.85),
                          size:  14.sp),
                      SizedBox(width: 4.w),
                      Text(
                        widget.destination,
                        style: TextStyle(
                          fontSize:   14.sp,
                          color:      Colors.white.withValues(alpha: 0.92),
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ).animate(delay: 100.ms).fade().slideY(begin: 0.15, end: 0),

                  SizedBox(height: 10.h),

                  // Stat chips
                  Row(
                    children: [
                      _HeaderChip(
                        icon:  Icons.route_rounded,
                        label: '$optionsCount routes available',
                      ),
                      SizedBox(width: 8.w),
                      _HeaderChip(
                        icon:  Icons.payments_rounded,
                        label: 'Fares per ride',
                      ),
                    ],
                  ).animate(delay: 200.ms).fade(),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ── Source attribution banner ──────────────────────────────────────────────────

class _SourceBanner extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            AppColors.primary.withValues(alpha: 0.07),
            AppColors.info.withValues(alpha: 0.05),
          ],
        ),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.15)),
      ),
      child: Row(
        children: [
          Icon(Icons.info_outline_rounded, color: AppColors.primary, size: 15.sp),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'Fares come from the Biliran fare table. "≈ (est.)" marks an estimate; negotiable rides are agreed with the driver.',
              style: TextStyle(
                fontSize:   11.sp,
                color:      AppColors.primary,
                height:     1.4,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    ).animate(delay: 150.ms).fade(duration: 400.ms);
  }
}

// ── Resolved-origin banner (GPS → nearest starting point) ─────────────────────

/// Shown when `_origin` was auto-resolved from the tourist's live GPS fix. Confirms which municipal
/// starting point was matched, how far away it currently is, and — when the live fix is available —
/// draws a small live-location-to-starting-point polyline preview, the same straight-line construction
/// already used on the main map screen (map_preview_screen.dart's `_drawRouteToDestination`).
class _ResolvedOriginBanner extends StatelessWidget {
  const _ResolvedOriginBanner({
    required this.resolved,
    required this.userLatLng,
    required this.onChangeManually,
  });

  final NearestStartingPointResult resolved;
  final LatLng?                    userLatLng;
  final VoidCallback               onChangeManually;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color:        AppColors.success.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(14.r),
        border:       Border.all(color: AppColors.success.withValues(alpha: 0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.my_location_rounded, color: AppColors.success, size: 16.sp),
              SizedBox(width: 8.w),
              Expanded(
                child: Text.rich(
                  TextSpan(
                    style: TextStyle(fontSize: 12.5.sp, color: AppColors.textPrimary),
                    children: [
                      const TextSpan(text: 'Resolved from your location: '),
                      TextSpan(
                        text: resolved.name,
                        style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.success),
                      ),
                      TextSpan(text: ' · ${resolved.distanceKm.toStringAsFixed(1)} km away'),
                    ],
                  ),
                ),
              ),
              TextButton(
                onPressed: onChangeManually,
                style: TextButton.styleFrom(padding: EdgeInsets.symmetric(horizontal: 6.w), minimumSize: Size.zero),
                child: Text('Change', style: TextStyle(fontSize: 11.5.sp, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
          if (userLatLng != null && resolved.latitude != null && resolved.longitude != null) ...[
            SizedBox(height: 10.h),
            _OriginPolylinePreview(
              userLatLng: userLatLng!,
              startLatLng: LatLng(resolved.latitude!, resolved.longitude!),
            ),
          ],
        ],
      ),
    );
  }
}

/// Small, non-interactive two-point map: tourist's live location → the resolved starting point.
class _OriginPolylinePreview extends StatelessWidget {
  const _OriginPolylinePreview({required this.userLatLng, required this.startLatLng});
  final LatLng userLatLng;
  final LatLng startLatLng;

  static String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

  @override
  Widget build(BuildContext context) {
    maplibre.MapLibreMapController? controller;
    final userPoint  = maplibre.LatLng(userLatLng.latitude, userLatLng.longitude);
    final startPoint = maplibre.LatLng(startLatLng.latitude, startLatLng.longitude);

    return ClipRRect(
      borderRadius: BorderRadius.circular(12.r),
      child: SizedBox(
        height: 120.h,
        child: IgnorePointer( // preview only — the main map screen is where panning/zooming belongs
          child: maplibre.MapLibreMap(
            styleString: MapStyle.standard,
            initialCameraPosition: maplibre.CameraPosition(target: userPoint, zoom: 13),
            // No pan/zoom gestures on this read-only preview — matches the old liteModeEnabled intent.
            rotateGesturesEnabled: false,
            scrollGesturesEnabled: false,
            zoomGesturesEnabled: false,
            doubleClickZoomEnabled: false,
            tiltGesturesEnabled: false,
            onStyleLoadedCallback: () async {
              final map = controller;
              if (map == null) return;
              // Real road (OSRM); the straight line is only the offline fallback.
              final road = await DirectionsService().getDrivingRoute(origin: userLatLng, destination: startLatLng);
              final line = (road != null && road.length > 1)
                  ? road.map((p) => maplibre.LatLng(p.latitude, p.longitude)).toList()
                  : [userPoint, startPoint];
              await map.addLine(maplibre.LineOptions(
                geometry:  line,
                lineColor: _hex(AppColors.success),
                lineWidth: 4,
              ));
              await map.addCircle(maplibre.CircleOptions(
                geometry: userPoint,
                circleRadius: 7,
                circleColor: _hex(const Color(0xFF3B82F6)),
                circleStrokeWidth: 2,
                circleStrokeColor: '#FFFFFF',
              ));
              await map.addCircle(maplibre.CircleOptions(
                geometry: startPoint,
                circleRadius: 7,
                circleColor: _hex(AppColors.success),
                circleStrokeWidth: 2,
                circleStrokeColor: '#FFFFFF',
              ));
              await flyToBounds(map, line);
            },
            onMapCreated: (c) => controller = c,
          ),
        ),
      ),
    );
  }
}

// ── Route option card ──────────────────────────────────────────────────────────

class _RouteCard extends StatelessWidget {
  const _RouteCard({
    required this.option,
    required this.isSelected,
    required this.index,
    required this.onTap,
    required this.destinationName,
  });

  final String destinationName;

  final RouteOption option;
  final bool        isSelected;
  final int         index;
  final VoidCallback onTap;

  Color get _labelColor {
    switch (option.label) {
      case RouteLabel.cheapest:    return AppColors.success;
      case RouteLabel.fastest:     return AppColors.info;
      case RouteLabel.recommended: return AppColors.accent;
      case RouteLabel.alternative: return AppColors.accentSoft;
      case RouteLabel.comfort:     return const Color(0xFF7C3AED);
    }
  }

  @override
  Widget build(BuildContext context) {
    final journey = option.journeyFor();
    return BreathingCard(
      glowColor: isSelected ? _labelColor : Colors.transparent,
      duration:  const Duration(milliseconds: 2800),
      maxGlow:   isSelected ? 0.16 : 0.0,
      enabled:   isSelected,
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOutCubic,
        decoration: BoxDecoration(
          color:        Colors.white,
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(
            color: isSelected ? _labelColor : Colors.transparent,
            width: 2,
          ),
          boxShadow: [
            BoxShadow(
              color:      isSelected
                  ? _labelColor.withValues(alpha: 0.18)
                  : Colors.black.withValues(alpha: 0.06),
              blurRadius: isSelected ? 18 : 12,
              offset:     const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [

            // ── Top row: label badge + fare ────────────────────────────────
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 0),
              child: Row(
                children: [
                  // Label badge
                  Container(
                    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 4.h),
                    decoration: BoxDecoration(
                      color:        _labelColor.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(option.label.emoji,
                            style: const TextStyle(fontSize: 12)),
                        SizedBox(width: 5.w),
                        Text(
                          option.label.text,
                          style: TextStyle(
                            fontSize:   12.sp,
                            fontWeight: FontWeight.w800,
                            color:      _labelColor,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Spacer(),
                  // Selected check
                  if (isSelected)
                    Container(
                      width: 24.r, height: 24.r,
                      decoration: BoxDecoration(
                        color: _labelColor,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(Icons.check_rounded,
                          color: Colors.white, size: 14.sp),
                    )
                  else
                    Container(
                      width: 24.r, height: 24.r,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(color: AppColors.divider, width: 1.5),
                      ),
                    ),
                ],
              ),
            ),

            SizedBox(height: 10.h),

            // ── Route summary ──────────────────────────────────────────────
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: Text(
                option.routeSummary,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize:   13.sp,
                  fontWeight: FontWeight.w700,
                  color:      AppColors.textPrimary,
                  height:     1.3,
                ),
              ),
            ),

            SizedBox(height: 6.h),

            // ── Description ────────────────────────────────────────────────
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: Text(
                option.description,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.sp,
                  color:    AppColors.textSecondary,
                  height:   1.45,
                ),
              ),
            ),

            SizedBox(height: 12.h),

            // ── Fare + duration ────────────────────────────────────────────
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: Row(
                children: [
                  Expanded(
                    child: _MetricChip(
                      key:   Key('route-total-${option.id}'),
                      icon:  Icons.payments_rounded,
                      color: AppColors.accent,
                      label: journey.total.text,
                      sub:   'Total fare · ${journey.passengers} ${journey.passengers == 1 ? 'person' : 'people'}'
                          ', ${journey.basis == 'per_trip' ? 'per trip' : 'per head'}',
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: _MetricChip(
                      icon:  Icons.schedule_rounded,
                      color: AppColors.info,
                      label: option.totalDurationLabel,
                      sub:   'Travel Time',
                    ),
                  ),
                ],
              ),
            ),

            SizedBox(height: 12.h),

            // ── Transport type icons ───────────────────────────────────────
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: _TransportSteps(journey: journey),
            ),

            SizedBox(height: 10.h),

            // ── Tags + sea travel warning ──────────────────────────────────
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: Wrap(
                spacing: 6.w,
                runSpacing: 6.h,
                children: [
                  // Sea travel warning (prominent)
                  if (option.hasSeaTravel)
                    _Tag(
                      label: '🌊 Includes Sea Travel',
                      color: AppColors.info,
                      isWarning: true,
                    ),
                  // Other tags
                  ...option.tags
                      .where((t) => !t.contains('Sea'))
                      .map((t) => _Tag(label: t, color: AppColors.primary)),
                ],
              ),
            ),

            // ── Advisory note ──────────────────────────────────────────────
            if (option.note != null) ...[
              SizedBox(height: 10.h),
              Container(
                margin: EdgeInsets.symmetric(horizontal: 16.w),
                padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
                decoration: BoxDecoration(
                  color:        AppColors.warning.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(10.r),
                  border: Border.all(
                      color: AppColors.warning.withValues(alpha: 0.25)),
                ),
                child: Row(
                  children: [
                    Icon(Icons.info_outline_rounded,
                        size: 13.sp, color: AppColors.warning),
                    SizedBox(width: 7.w),
                    Expanded(
                      child: Text(
                        option.note!,
                        style: TextStyle(
                          fontSize:  11.sp,
                          color:     AppColors.warning,
                          height:    1.4,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            SizedBox(height: 16.h),

            // ── The journey step by step (only when selected): the same card as the itinerary ──
            if (isSelected)
              Padding(
                padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
                child: RideStepsView(
                  key: const Key('route-preview-steps'),
                  journey: journey,
                  destinationName: destinationName,
                ),
              ),

            // ── Provider preview (only when selected) ──────────────────────
            if (isSelected)
              _ProviderPreview(segments: option.segments),
          ],
        ),
        ),
      ),
    )
        .animate(delay: (120 + index * 80).ms)
        .fade(duration: 400.ms)
        .slideY(begin: 0.07, end: 0, curve: Curves.easeOutCubic);
  }
}

// ── Provider preview (inside selected route card) ─────────────────────────────

class _ProviderPreview extends StatelessWidget {
  const _ProviderPreview({required this.segments});
  final List<TransportRoute> segments;

  @override
  Widget build(BuildContext context) {
    // Gather providers per segment
    final segmentProviders = <MapEntry<TransportRoute, List<ServiceProvider>>>[];
    for (final seg in segments) {
      final providers = BiliranProviders.forSegment(
        origin:      seg.origin,
        destination: seg.destination,
        type:        seg.type,
        limit:       2,
      );
      if (providers.isNotEmpty) {
        segmentProviders.add(MapEntry(seg, providers));
      }
    }

    if (segmentProviders.isEmpty) return const SizedBox.shrink();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [

        Divider(color: AppColors.divider),
        SizedBox(height: 8.h),

        // Header
        Row(
          children: [
            Icon(Icons.contacts_rounded,
                size: 14.sp, color: AppColors.primary),
            SizedBox(width: 6.w),
            Text(
              'Available Providers',
              style: TextStyle(
                fontSize:   12.5.sp,
                fontWeight: FontWeight.w700,
                color:      AppColors.textPrimary,
              ),
            ),
          ],
        ),
        SizedBox(height: 8.h),

        ...segmentProviders.map((entry) => Padding(
              padding: EdgeInsets.only(bottom: 8.h),
              child: SegmentProviderSection(
                segmentLabel: entry.key.routeLabel,
                providers:    entry.value,
                isWater:      entry.key.type.isWater,
                compact:      true,
              ),
            )),

        // Advisory note
        Container(
          margin:  EdgeInsets.only(top: 2.h),
          padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
          decoration: BoxDecoration(
            color:        AppColors.info.withValues(alpha: 0.07),
            borderRadius: BorderRadius.circular(8.r),
          ),
          child: Row(
            children: [
              Icon(Icons.info_outline_rounded,
                  size: 12.sp, color: AppColors.info),
              SizedBox(width: 6.w),
              Expanded(
                child: Text(
                  'Contact providers in advance to confirm availability.',
                  style: TextStyle(
                    fontSize: 10.sp,
                    color:    AppColors.info,
                  ),
                ),
              ),
            ],
          ),
        ),
        SizedBox(height: 8.h),
      ],
    ).animate().fade(duration: 300.ms).slideY(begin: 0.05, end: 0);
  }
}

// ── Transport steps ────────────────────────────────────────────────────────────

class _TransportSteps extends StatelessWidget {
  const _TransportSteps({required this.journey});
  final Journey journey;

  @override
  Widget build(BuildContext context) {
    final children = <Widget>[];
    final steps = journey.steps;

    for (var i = 0; i < steps.length; i++) {
      final s = steps[i];
      children.add(Tooltip(
        message: s.mode,
        child: Container(
          width: 30.r, height: 30.r,
          decoration: BoxDecoration(color: AppColors.primary.withValues(alpha: 0.10), shape: BoxShape.circle),
          child: Icon(RideStepsView.modeIcon(s.mode), color: AppColors.primary, size: 15.sp),
        ),
      ));
      if (i < steps.length - 1) {
        children.add(
          Expanded(
            child: Container(
              height: 1.5,
              margin: EdgeInsets.symmetric(horizontal: 4.w),
              color: AppColors.divider,
            ),
          ),
        );
      }
    }

    // Icons on one line; what the rides are on its own line below (each ride's fare is in the steps).
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: children),
        SizedBox(height: 6.h),
        Text(
          '${journey.rides} ride${journey.rides == 1 ? '' : 's'}: ${steps.map((s) => s.mode).join(' → ')}',
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize:  10.5.sp,
            color:     AppColors.textSecondary,
            fontStyle: FontStyle.italic,
          ),
        ),
      ],
    );
  }
}


// ── Metric chip ────────────────────────────────────────────────────────────────

class _MetricChip extends StatelessWidget {
  const _MetricChip({
    super.key,
    required this.icon,
    required this.color,
    required this.label,
    required this.sub,
  });
  final IconData icon;
  final Color    color;
  final String   label;
  final String   sub;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
      decoration: BoxDecoration(
        color:        color.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(12.r),
        border:       Border.all(color: color.withValues(alpha: 0.18)),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 14.sp),
          SizedBox(width: 6.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize:   14.sp,
                    fontWeight: FontWeight.w800,
                    color:      color,
                  ),
                ),
                Text(
                  sub,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                      fontSize: 9.sp, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ── Tag chip ───────────────────────────────────────────────────────────────────

class _Tag extends StatelessWidget {
  const _Tag({required this.label, required this.color, this.isWarning = false});
  final String label;
  final Color  color;
  final bool   isWarning;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 9.w, vertical: 3.h),
      decoration: BoxDecoration(
        color:        color.withValues(alpha: isWarning ? 0.12 : 0.07),
        borderRadius: BorderRadius.circular(99),
        border:       Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize:   10.sp,
          fontWeight: isWarning ? FontWeight.w700 : FontWeight.w600,
          color:      color,
        ),
      ),
    );
  }
}

// ── Header chip ────────────────────────────────────────────────────────────────

class _HeaderChip extends StatelessWidget {
  const _HeaderChip({required this.icon, required this.label});
  final IconData icon;
  final String   label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
      decoration: BoxDecoration(
        color:        Colors.white.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: Colors.white, size: 12.sp),
          SizedBox(width: 5.w),
          Text(
            label,
            style: TextStyle(
              color:      Colors.white,
              fontSize:   11.sp,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

// ── Proceed CTA button ─────────────────────────────────────────────────────────

class _ProceedButton extends StatelessWidget {
  const _ProceedButton({
    required this.enabled,
    required this.onTap,
    this.selectedFare,
  });
  final bool        enabled;
  final String?     selectedFare;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return AnimatedOpacity(
      duration: const Duration(milliseconds: 300),
      opacity:  enabled ? 1.0 : 0.45,
      child: GestureDetector(
        onTap: enabled ? onTap : null,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 300),
          padding: EdgeInsets.symmetric(vertical: 18.h),
          decoration: BoxDecoration(
            gradient: enabled
                ? AppColors.primaryGradient
                : const LinearGradient(
                    colors: [Color(0xFFB0BEC5), Color(0xFF90A4AE)]),
            borderRadius: BorderRadius.circular(18.r),
            boxShadow: enabled
                ? [BoxShadow(
                    color:      AppColors.primary.withValues(alpha: 0.32),
                    blurRadius: 20,
                    offset:     const Offset(0, 8))]
                : [],
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.route_rounded,
                  color: Colors.white, size: 20.sp),
              SizedBox(width: 10.w),
              Text(
                enabled
                    ? 'Confirm Route  ·  $selectedFare'
                    : 'Select a Route to Continue',
                style: TextStyle(
                  color:      Colors.white,
                  fontSize:   15.sp,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
        ),
      ),
    )
        .animate(delay: 400.ms)
        .fade(duration: 400.ms)
        .slideY(begin: 0.06, end: 0);
  }
}
