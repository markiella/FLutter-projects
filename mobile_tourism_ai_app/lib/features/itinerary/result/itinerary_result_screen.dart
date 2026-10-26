import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../widgets/pinned_header.dart';
import '../../../core/router/app_router.dart';
import '../../../core/services/location_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../data/models/destination_model.dart';
import '../../../data/transport/route_option.dart';
import '../../../data/transport/transport_route.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/ambient/ambient_particles.dart';
import '../../auth/repositories/auth_repository.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../home/widgets/section_state_card.dart';
import '../../map/route_destination_map_screen.dart';
import '../../recommendations/repositories/recommendation_repository.dart';
import '../../routes/services/route_api_service.dart';
import 'route_display.dart';

/// Theme-aware colours for this screen (light / dark / high contrast).
class _Pal {
  _Pal(BuildContext c)
    : dark = Theme.of(c).brightness == Brightness.dark,
      highContrast = MediaQuery.highContrastOf(c);
  final bool dark;
  final bool highContrast;

  Color get bg => dark ? DarkColors.background : const Color(0xFFF8FAFC);
  Color get card => dark ? DarkColors.card : Colors.white;
  Color get text => dark ? DarkColors.text : AppColors.textPrimary;
  Color get sub => highContrast
      ? text
      : (dark ? DarkColors.subtext : AppColors.textSecondary);
  Color get line =>
      highContrast ? text : (dark ? DarkColors.divider : AppColors.divider);
}

// ── Route stop model ──────────────────────────────────────────────────────────

class _Stop {
  const _Stop({
    required this.time,
    required this.landmark,
    required this.description,
    this.transport,
    this.isFirst = false,
    this.isLast = false,
  });
  final String time;
  final String landmark;
  final String description;
  final TransportRoute? transport; // null for starting point
  final bool isFirst;
  final bool isLast;
}

// ── Route Result Screen ────────────────────────────────────────────────────────

/// Shows the backend's top-ranked route recommendation for the tourist's
/// selected origin and destination (`POST /api/v1/recommendations/query`).
///
/// Only fields returned by the API are displayed. There is no static
/// itinerary and no local scoring: loading, empty, error and offline results
/// are shown as such. The result comes from [TouristRecommendationRepository];
/// if it does not already hold this origin + destination (for example on a
/// direct open, or retry) the screen requests it itself.
class ItineraryResultScreen extends StatefulWidget {
  const ItineraryResultScreen({super.key, this.payload});

  /// Shared payload forwarded from the generating screen (carries the origin).
  final TransitionPayload? payload;

  @override
  State<ItineraryResultScreen> createState() => _ItineraryResultScreenState();
}

class _ItineraryResultScreenState extends State<ItineraryResultScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulseCtrl;

  /// F6 "no route" recovery: set when the tourist picks a different starting point from the
  /// reachable-alternatives list after their original/suggested one had no route here. Overrides
  /// the payload's origin for every use on this screen — re-requesting under the new origin is
  /// `_switchOrigin`'s job, not this getter's.
  String? _overrideOrigin;

  /// The option the tourist tapped (here, or carried in from the route-selection screen). Null =
  /// the top-ranked route.
  String? _pickedRouteId;

  String? get _origin {
    final o = _overrideOrigin ?? widget.payload?.originName;
    return (o == null || o.isEmpty) ? null : o;
  }

  void _switchOrigin(String newOrigin) {
    setState(() => _overrideOrigin = newOrigin);
    _request(force: true);
  }

  String? get _destName => widget.payload?.destinationName;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..forward();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _request(force: false);
    });
  }

  @override
  void dispose() {
    _pulseCtrl.dispose();
    super.dispose();
  }

  /// Requests the recommendation for this origin + destination. With
  /// [force] false it does nothing when the repository already holds it.
  void _request({required bool force}) {
    final origin = _origin;
    final name = _destName;
    if (origin == null || name == null) return;
    final rec = context.read<TouristRecommendationRepository>();
    if (!force && rec.matches(originName: origin, destinationName: name)) {
      return;
    }
    final dest = context.read<TouristDestinationRepository>().findByName(name);
    if (dest == null) return; // never substitute another destination
    if (widget.payload?.useDirectRoute ?? false) {
      // Retrying must stay on the no-preference path — falling through to the scored
      // `fetchRecommendations` here would silently reintroduce ranking on a retry.
      rec.fetchDirectRoute(
        destination: dest,
        originName: origin,
        travelDate: widget.payload?.travelDate,
      );
      return;
    }
    final profile = widget.payload?.preferenceProfile ??
        (AuthRepository.instance.isLoggedIn
            ? AuthRepository.instance.currentSession.preferenceProfile
            : 'recommended');
    rec.fetchRecommendations(
      destination: dest,
      originName: origin,
      preferenceProfile: profile,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final heroTag = widget.payload?.heroTag ?? 'dest_image_route';
    final imageAsset =
        widget.payload?.imageAsset ?? 'assets/images/sambawan.jpg';
    final destName = _destName ?? '';
    final origin = _origin;
    final rec = context.watch<TouristRecommendationRepository>();
    final destItem = destName.isEmpty
        ? null
        : context.watch<TouristDestinationRepository>().findByName(destName);
    final destKnown = destItem != null;

    final matches =
        origin != null &&
        rec.matches(originName: origin, destinationName: destName);
    final ready = matches && rec.status == RecommendationStatus.success;
    final routesList = ready ? rec.recommendedRoutes : const <RouteOption>[];
    final pickedId = _pickedRouteId ?? widget.payload?.selectedRouteId;
    final best = !ready
        ? null
        : routesList.firstWhere((r) => r.id == pickedId, orElse: () => routesList.first);

    return Scaffold(
      backgroundColor: _Pal(context).bg,
      body: MediaQuery.removePadding(
        removeTop: true,
        context: context,
        child: CustomScrollView(
          physics: const BouncingScrollPhysics(),
          slivers: [
            SliverPersistentHeader(
              pinned: true,
              delegate: PinnedHeaderDelegate(
                maxHeight: 320.h,
                statusBarH: MediaQueryData.fromView(View.of(context)).padding.top,
                collapsedTitle: l10n.itineraryTitle,
                collapsedSubtitle: origin != null ? '$origin → $destName' : destName,
                header: _buildHeader(
                  context,
                  heroTag: heroTag,
                  imageAsset: imageAsset,
                  destName: destName,
                  route: best,
                  origin: origin,
                  travelDate: widget.payload?.travelDate,
                ),
              ),
            ),
            if (best == null)
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.only(top: 12.h),
                  child: _buildStateCard(
                    l10n,
                    rec,
                    origin,
                    destName,
                    matches,
                    destKnown,
                    destItem,
                  ),
                ),
              )
            else ...[
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 0),
                  child: _buildSummaryRow(context, l10n, best),
                ),
              ),
              if (_notesFor(l10n, best).isNotEmpty)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(20.w, 12.h, 20.w, 0),
                    child: _NotesCard(lines: _notesFor(l10n, best)),
                  ),
                ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 0),
                  child: _FareBreakdownCard(route: best),
                ),
              ),
              if (best.advisories.isNotEmpty)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(20.w, 12.h, 20.w, 0),
                    child: _AdvisoriesCard(advisories: best.advisories),
                  ),
                ),
              if (_tipsFor(best).isNotEmpty)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(20.w, 12.h, 20.w, 0),
                    child: _TipsCard(tips: _tipsFor(best)),
                  ),
                ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 8.h),
                  child: Text(
                    l10n.itineraryStepsTitle,
                    style: TextStyle(
                      fontSize: 18.sp,
                      fontWeight: FontWeight.w800,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ),
              ),
              _buildTimeline(l10n, best, origin!),
              if (rec.recommendedRoutes.length > 1)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(20.w, 12.h, 20.w, 0),
                    child: _OtherOptions(
                      title: l10n.itineraryOtherOptions,
                      routes: [for (final r in rec.recommendedRoutes) if (!identical(r, best)) r],
                      onPick: (r) => setState(() => _pickedRouteId = r.id),
                    ),
                  ),
                ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 48.h),
                  child: _buildActions(context, l10n, destItem, origin, best),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  // ── Non-success states ─────────────────────────────────────────────────────

  Widget _buildStateCard(
    AppLocalizations l10n,
    TouristRecommendationRepository rec,
    String? origin,
    String destName,
    bool matches,
    bool destKnown,
    DestinationItem? destItem,
  ) {
    if (origin == null) {
      return _stateWithBack(
        l10n,
        Icons.pin_drop_outlined,
        l10n.originMissingMessage,
      );
    }
    if (destName.isEmpty || (!matches && !destKnown)) {
      return _stateWithBack(
        l10n,
        Icons.location_off_outlined,
        l10n.itineraryError,
      );
    }
    if (!matches ||
        rec.status == RecommendationStatus.loading ||
        rec.status == RecommendationStatus.idle) {
      return SectionStateCard(
        message: l10n.itineraryLoading,
        isLoading: true,
      );
    }
    if (rec.status == RecommendationStatus.empty) {
      final destId = destItem?.backendId;
      return Column(
        children: [
          SectionStateCard(
            icon: Icons.alt_route_rounded,
            message: l10n.itineraryEmpty(origin, destName),
          ),
          if (destId != null)
            Padding(
              padding: EdgeInsets.only(top: 12.h),
              child: _NoRouteFallback(
                destinationId: destId,
                excludeOrigin: origin,
                onPick: _switchOrigin,
              ),
            ),
          TextButton(
            onPressed: () => context.pop(),
            style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
            child: Text(l10n.goBack),
          ),
        ],
      );
    }
    return SectionStateCard(
      isError: true,
      message: rec.isOffline ? l10n.serverUnreachable : l10n.itineraryError,
      onRetry: () => _request(force: true),
    );
  }

  Widget _stateWithBack(AppLocalizations l10n, IconData icon, String message) {
    return Column(
      children: [
        SectionStateCard(icon: icon, message: message),
        TextButton(
          onPressed: () => context.pop(),
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          child: Text(l10n.goBack),
        ),
      ],
    );
  }

  // ── Success sections ───────────────────────────────────────────────────────

  List<String> _notesFor(AppLocalizations l10n, RouteOption r) {
    final notes = <String>[];
    final avail = r.availabilityNote;
    if (avail != null && avail.isNotEmpty) {
      notes.add('${l10n.itineraryAvailabilityLabel}: $avail');
    }
    final note = r.note;
    if (note != null && note.isNotEmpty) {
      notes.add('${l10n.itineraryNoteLabel}: $note');
    }
    final safety = safetyLabel(l10n, r.safetyStatus);
    // "Safe" is the normal case; only call out a non-safe rating.
    if (safety != null && r.safetyStatus!.toLowerCase() != 'safe') {
      notes.add('${l10n.advisoryCatSafety}: $safety');
    }
    return notes;
  }

  /// Standing per-mode tips (F12) for every distinct transport type used in this route — always
  /// shown, not conditional on anything in the route data itself.
  List<String> _tipsFor(RouteOption r) {
    final seen = <String>{};
    final tips = <String>[];
    for (final s in r.segments) {
      final tip = s.tip;
      if (tip != null && seen.add(tip)) tips.add(tip);
    }
    return tips;
  }

  Widget _buildSummaryRow(
    BuildContext context,
    AppLocalizations l10n,
    RouteOption r,
  ) {
    final t = r.transfers;
    final cards = [
      _StatCard(
        icon: Icons.payments_rounded,
        iconColor: AppColors.accent,
        label: l10n.itineraryFareLabel,
        value: r.totalFareLabel,
        animIndex: 0,
      ),
      _StatCard(
        icon: Icons.schedule_rounded,
        iconColor: AppColors.info,
        label: l10n.itineraryTimeLabel,
        value: formatDuration(l10n, r.totalDurationMinutes),
        animIndex: 1,
      ),
      _StatCard(
        icon: Icons.swap_horiz_rounded,
        iconColor: AppColors.success,
        label: l10n.itineraryTransfersLabel,
        value: t <= 0 ? l10n.routeDirect : '$t',
        animIndex: 2,
      ),
    ];
    // Large text or a narrow screen: stack the cards instead of squeezing 3 across.
    final stack =
        MediaQuery.textScalerOf(context).scale(1) > 1.15 ||
        MediaQuery.sizeOf(context).width < 340;
    if (stack) {
      return Column(
        children: [
          for (final c in cards)
            Padding(
              padding: EdgeInsets.only(bottom: 8.h),
              child: SizedBox(width: double.infinity, child: c),
            ),
        ],
      );
    }
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < cards.length; i++) ...[
            if (i > 0) SizedBox(width: 10.w),
            Expanded(child: cards[i]),
          ],
        ],
      ),
    );
  }

  Widget _buildTimeline(AppLocalizations l10n, RouteOption r, String origin) {
    final stops = <_Stop>[
      _Stop(
        time: '',
        landmark: r.segments.first.origin.isNotEmpty
            ? r.segments.first.origin
            : origin,
        description: l10n.routeStartingFrom,
        isFirst: true,
      ),
      for (var i = 0; i < r.segments.length; i++)
        _Stop(
          time: r.segments[i].departureInfo ?? '',
          landmark: r.segments[i].destination,
          description: r.segments[i].notes ?? r.segments[i].arrivalInfo ?? '',
          transport: r.segments[i],
          isLast: i == r.segments.length - 1,
        ),
    ];
    return SliverList(
      delegate: SliverChildBuilderDelegate(
        (_, i) => Padding(
          padding: EdgeInsets.symmetric(horizontal: 20.w),
          child: _TimelineStop(stop: stops[i], index: i),
        ),
        childCount: stops.length,
      ),
    );
  }

  Widget _heroShuttle(
    BuildContext flightContext,
    Animation<double> animation,
    HeroFlightDirection direction,
    BuildContext fromHeroContext,
    BuildContext toHeroContext,
  ) {
    return FadeTransition(opacity: animation, child: toHeroContext.widget);
  }

  // ── Image-based hero header ────────────────────────────────────────────────
  // Sized by its content (min height only) so large text and long route names
  // grow the header instead of overflowing it.
  Widget _buildHeader(
    BuildContext context, {
    required String heroTag,
    required String imageAsset,
    required String destName,
    required RouteOption? route,
    String? origin,
    DateTime? travelDate,
  }) {
    final l10n = AppLocalizations.of(context)!;
    final source = route?.segments.first.fareSource;
    const radius = BorderRadius.vertical(bottom: Radius.circular(32));
    return ConstrainedBox(
      constraints: BoxConstraints(minHeight: 260.h),
      child: Stack(
        alignment: Alignment.bottomLeft,
        children: [
          Positioned.fill(
            child: Hero(
              tag: heroTag,
              flightShuttleBuilder: _heroShuttle,
              child: ClipRRect(
                borderRadius: radius,
                child: DestinationImage(imageAsset),
              ),
            ),
          ),
          if (route != null)
            Positioned.fill(
              child: ClipRRect(
                borderRadius: radius,
                child: AnimatedBuilder(
                  animation: _pulseCtrl,
                  builder: (_, child) => CustomPaint(
                    painter: _SuccessPulsePainter(progress: _pulseCtrl.value),
                  ),
                ),
              ),
            ),
          Positioned.fill(
            child: ClipRRect(
              borderRadius: radius,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Colors.black.withValues(alpha: 0.25),
                      // stronger scrim in high-contrast mode keeps white text readable
                      Colors.black.withValues(
                        alpha: MediaQuery.highContrastOf(context) ? 0.86 : 0.72,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          const Positioned.fill(
            child: ClipRRect(
              borderRadius: radius,
              child: AmbientParticles(
                count: 8,
                color: Color(0xFFFFFFFF),
                maxRadius: 2.0,
                speed: 0.4,
                opacity: 0.28,
                seed: 13,
              ),
            ),
          ),
          // Content — this (non-positioned) child gives the header its height.
          SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 64.h, 20.w, 24.h),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.itineraryTitle,
                    style: TextStyle(
                      fontSize: 26.sp,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                      shadows: [
                        Shadow(
                          color: Colors.black.withValues(alpha: 0.30),
                          offset: const Offset(0, 2),
                          blurRadius: 6,
                        ),
                      ],
                    ),
                  ),
                  SizedBox(height: 4.h),
                  Text(
                    route == null
                        ? (origin != null ? '$origin → $destName' : destName)
                        : route.routeSummary,
                    style: TextStyle(
                      fontSize: 13.sp,
                      color: Colors.white.withValues(alpha: 0.92),
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  if (travelDate != null) ...[
                    SizedBox(height: 2.h),
                    Text(
                      _formatTravelDate(travelDate),
                      style: TextStyle(
                        fontSize: 11.5.sp,
                        color: Colors.white.withValues(alpha: 0.75),
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                  if (source != null && source.isNotEmpty) ...[
                    SizedBox(height: 10.h),
                    Container(
                      padding: EdgeInsets.symmetric(
                        horizontal: 10.w,
                        vertical: 5.h,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.18),
                        borderRadius: BorderRadius.circular(16.r),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.verified_rounded,
                            color: Colors.white,
                            size: 13.sp,
                          ),
                          SizedBox(width: 5.w),
                          Flexible(
                            child: Text(
                              l10n.itineraryFaresSource(source),
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 11.sp,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          // Back button — 48dp touch target with a tooltip / semantics label.
          Positioned(
            top: 0,
            left: 0,
            child: SafeArea(
              bottom: false,
              child: Padding(
                padding: EdgeInsets.fromLTRB(12.w, 8.h, 0, 0),
                child: IconButton(
                  tooltip: MaterialLocalizations.of(context).backButtonTooltip,
                  onPressed: () => context.pop(),
                  style: IconButton.styleFrom(
                    backgroundColor: Colors.white.withValues(alpha: 0.22),
                    minimumSize: const Size(48, 48),
                  ),
                  icon: const Icon(
                    Icons.arrow_back_ios_new_rounded,
                    size: 18,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ── Action buttons ─────────────────────────────────────────────────────────
  /// "View map" opens the destination map with the SELECTED origin and the
  /// destination. It is only offered when the destination is known.
  Widget _buildActions(
    BuildContext context,
    AppLocalizations l10n,
    DestinationItem? dest,
    String origin,
    RouteOption route,
  ) {
    if (dest == null) return const SizedBox.shrink();
    return _ActionButton(
      icon: Icons.map_rounded,
      label: l10n.itineraryViewMap,
      color: AppColors.accentSoft,
      onTap: () => context.push(
        AppRouter.routeMap,
        extra: RouteMapArgs(
          destination: dest,
          originName: origin,
          routeSummary: route.routeSummary,
          route: route,
        ),
      ),
      animIndex: 0,
    );
  }
}

// ── F6 "no route from {start}" recovery list ───────────────────────────────────

/// Shown under the empty-result message: active starting points that DO have a route to this
/// destination, nearest first. The app never auto-switches the tourist's origin — this just
/// gives them real alternatives to tap; picking one re-requests under that origin via [onPick].
class _NoRouteFallback extends StatefulWidget {
  const _NoRouteFallback({
    required this.destinationId,
    required this.excludeOrigin,
    required this.onPick,
  });
  final String destinationId;
  final String excludeOrigin;
  final void Function(String origin) onPick;

  @override
  State<_NoRouteFallback> createState() => _NoRouteFallbackState();
}

class _NoRouteFallbackState extends State<_NoRouteFallback> {
  final RouteApiService _routeApi = RouteApiService();
  final LocationService _locationService = LocationService();
  List<NearestStartingPointResult>? _results;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final locationResult = await _locationService.getCurrentPosition();
      final pos = locationResult.position;
      final results = await _routeApi.getReachableStartingPoints(
        latitude: pos?.latitude ?? 0,
        longitude: pos?.longitude ?? 0,
        destinationId: widget.destinationId,
      );
      if (!mounted) return;
      setState(() {
        _results = results.where((r) => r.name != widget.excludeOrigin).toList();
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.all(12),
        child: SizedBox(
          width: 20, height: 20,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      );
    }
    final results = _results;
    if (results == null || results.isEmpty) return const SizedBox.shrink();
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: _Pal(context).card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: _Pal(context).line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Try a different starting point:',
            style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700, color: _Pal(context).text),
          ),
          SizedBox(height: 8.h),
          for (final r in results)
            Padding(
              padding: EdgeInsets.only(bottom: results.last == r ? 0 : 6.h),
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  borderRadius: BorderRadius.circular(10.r),
                  onTap: () => widget.onPick(r.name),
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 8.h, horizontal: 8.w),
                    child: Row(
                      children: [
                        Icon(Icons.place_outlined, size: 16.sp, color: AppColors.primary),
                        SizedBox(width: 8.w),
                        Expanded(
                          child: Text(r.name, style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w600)),
                        ),
                        Text(
                          '${r.distanceKm.toStringAsFixed(1)} km',
                          style: TextStyle(fontSize: 11.sp, color: _Pal(context).sub),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

// ── Tips (F12 — standing per-mode guidance) ───────────────────────────────────

class _TipsCard extends StatelessWidget {
  const _TipsCard({required this.tips});
  final List<String> tips;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppColors.info.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppColors.info.withValues(alpha: 0.18)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final t in tips)
            Padding(
              padding: EdgeInsets.only(bottom: tips.last == t ? 0 : 6.h),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.lightbulb_outline_rounded, size: 14.sp, color: AppColors.info),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(
                      t,
                      style: TextStyle(fontSize: 11.5.sp, height: 1.4, color: _Pal(context).text),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

// ── Advisories (F12 — non-blocking; a blocking one already removed the route) ─────────────────

class _AdvisoriesCard extends StatelessWidget {
  const _AdvisoriesCard({required this.advisories});
  final List<Map<String, dynamic>> advisories;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppColors.warning.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppColors.warning.withValues(alpha: 0.22)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final a in advisories)
            Padding(
              padding: EdgeInsets.only(bottom: advisories.last == a ? 0 : 8.h),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.info_outline_rounded, size: 14.sp, color: AppColors.warning),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if ((a['title'] as String?)?.isNotEmpty ?? false)
                          Text(
                            a['title'] as String,
                            style: TextStyle(
                              fontSize: 11.5.sp,
                              fontWeight: FontWeight.w700,
                              color: _Pal(context).text,
                            ),
                          ),
                        if ((a['message'] as String?)?.isNotEmpty ?? false)
                          Text(
                            a['message'] as String,
                            style: TextStyle(fontSize: 11.sp, height: 1.4, color: _Pal(context).sub),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

// ── Notes (availability / safety text from the backend) ───────────────────────

class _NotesCard extends StatelessWidget {
  const _NotesCard({required this.lines});
  final List<String> lines;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.15)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final l in lines)
            Text(
              l,
              style: TextStyle(
                fontSize: 12.sp,
                height: 1.45,
                color: _Pal(context).text,
              ),
            ),
        ],
      ),
    );
  }
}

// ── Other ranked options (backend order, read-only) ───────────────────────────

class _OtherOptions extends StatelessWidget {
  const _OtherOptions({required this.title, required this.routes, required this.onPick});
  final String title;
  final List<RouteOption> routes;
  final ValueChanged<RouteOption> onPick;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: TextStyle(
            fontSize: 15.sp,
            fontWeight: FontWeight.w800,
            color: _Pal(context).text,
          ),
        ),
        SizedBox(height: 8.h),
        for (final r in routes)
          GestureDetector(
           onTap: () => onPick(r),
           child: Container(
            width: double.infinity,
            margin: EdgeInsets.only(bottom: 8.h),
            padding: EdgeInsets.all(12.r),
            decoration: BoxDecoration(
              color: _Pal(context).card,
              borderRadius: BorderRadius.circular(14.r),
              border: Border.all(color: _Pal(context).line),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  r.routeSummary,
                  style: TextStyle(
                    fontSize: 12.sp,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                SizedBox(height: 4.h),
                Wrap(
                  spacing: 10.w,
                  children: [
                    for (final f in [
                      r.totalFareLabel,
                      formatDuration(l10n, r.totalDurationMinutes),
                      r.transfers <= 0
                          ? l10n.routeDirect
                          : l10n.routeTransfers(r.transfers),
                      if (r.recommendationScore != null)
                        l10n.routeScore(
                          r.recommendationScore!.toStringAsFixed(0),
                        ),
                    ])
                      Text(
                        f,
                        style: TextStyle(
                          fontSize: 11.5.sp,
                          fontWeight: FontWeight.w700,
                          color: AppColors.primary,
                        ),
                      ),
                  ],
                ),
                SizedBox(height: 4.h),
                Text('Tap to view this route',
                    style: TextStyle(fontSize: 10.5.sp, color: _Pal(context).sub)),
              ],
            ),
           ),
          ),
      ],
    );
  }
}

/// "Departs every 30 min" style text derived from a schedule's raw departure-time list — falls
/// back to listing the times directly when there are too few to describe as an interval.
int? _minutesOfDay(String t) {
  final parts = t.split(':');
  if (parts.length != 2) return null;
  final h = int.tryParse(parts[0]);
  final m = int.tryParse(parts[1]);
  if (h == null || m == null) return null;
  return h * 60 + m;
}

String _formatTravelDate(DateTime d) {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return '${months[d.month - 1]} ${d.day}, ${d.year}';
}

String _departureLabel(List<String> times) {
  if (times.length < 2) return 'Departs ${times.join(', ')}';
  final mins = times.map(_minutesOfDay).whereType<int>().toList()..sort();
  if (mins.length < 2) return 'Departs ${times.join(', ')}';
  final gaps = <int>[for (var i = 1; i < mins.length; i++) mins[i] - mins[i - 1]];
  final allEqual = gaps.every((g) => g == gaps.first);
  if (allEqual) return 'Departs every ${gaps.first} min';
  return 'Departs ${times.join(', ')}';
}

/// Provider name, a "Verified" badge when applicable, and a tap-to-call icon shown only when the
/// backend sent a contact number (which it only does when the provider recorded consent).
class _ProviderLine extends StatelessWidget {
  const _ProviderLine({required this.step});
  final dynamic step;

  @override
  Widget build(BuildContext context) {
    final name = step.providerName as String?;
    final verified = step.providerVerified as bool;
    final phone = step.providerContactNumber as String?;
    if (name == null) return const SizedBox.shrink();
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(
          child: Text(
            name,
            style: TextStyle(fontSize: 10.5.sp, color: _Pal(context).sub),
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (verified) ...[
          SizedBox(width: 4.w),
          Icon(Icons.verified_rounded, size: 12.sp, color: AppColors.primary),
        ],
        if (phone != null) ...[
          SizedBox(width: 6.w),
          GestureDetector(
            onTap: () => launchUrl(Uri.parse('tel:$phone')),
            child: Icon(Icons.call_rounded, size: 13.sp, color: AppColors.success),
          ),
        ],
      ],
    );
  }
}

// ── Fare breakdown card ────────────────────────────────────────────────────────

class _FareBreakdownCard extends StatelessWidget {
  const _FareBreakdownCard({required this.route});
  final RouteOption route;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final steps = route.segments;
    return Container(
      decoration: BoxDecoration(
        color: _Pal(context).card,
        borderRadius: BorderRadius.circular(18.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 12.h),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [
                  AppColors.primary.withValues(alpha: 0.08),
                  AppColors.info.withValues(alpha: 0.05),
                ],
              ),
              borderRadius: BorderRadius.vertical(top: Radius.circular(18.r)),
            ),
            child: Row(
              children: [
                Icon(
                  Icons.receipt_long_rounded,
                  color: AppColors.primary,
                  size: 18.sp,
                ),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text(
                    l10n.itineraryFareBreakdown,
                    style: TextStyle(
                      fontSize: 14.sp,
                      fontWeight: FontWeight.w800,
                      color: _Pal(context).text,
                    ),
                  ),
                ),
              ],
            ),
          ),
          for (var i = 0; i < steps.length; i++) ...[
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h),
              child: Row(
                children: [
                  Container(
                    width: 30.r,
                    height: 30.r,
                    decoration: BoxDecoration(
                      color: steps[i].color.withValues(alpha: 0.12),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      steps[i].icon,
                      color: steps[i].color,
                      size: 15.sp,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          steps[i].routeLabel,
                          style: TextStyle(
                            fontSize: 12.sp,
                            fontWeight: FontWeight.w700,
                            color: _Pal(context).text,
                          ),
                        ),
                        Text(
                          [
                            transportLabel(steps[i], l10n),
                            formatDuration(l10n, steps[i].durationMinutes),
                          ].join(' · '),
                          style: TextStyle(
                            fontSize: 10.5.sp,
                            color: _Pal(context).sub,
                          ),
                        ),
                        if (steps[i].providerName != null)
                          Padding(
                            padding: EdgeInsets.only(top: 3.h),
                            child: _ProviderLine(step: steps[i]),
                          ),
                        if (steps[i].scheduleDepartureTimes != null &&
                            steps[i].scheduleDepartureTimes!.isNotEmpty)
                          Padding(
                            padding: EdgeInsets.only(top: 2.h),
                            child: Text(
                              _departureLabel(steps[i].scheduleDepartureTimes!),
                              style: TextStyle(fontSize: 10.sp, color: _Pal(context).sub),
                            ),
                          ),
                        if (steps[i].needsReview)
                          Padding(
                            padding: EdgeInsets.only(top: 2.h),
                            child: Text(
                              'Path not yet verified',
                              style: TextStyle(
                                fontSize: 10.sp,
                                fontWeight: FontWeight.w700,
                                color: AppColors.warning,
                              ),
                            ),
                          ),
                        if (steps[i].notes != null && steps[i].notes!.isNotEmpty)
                          Padding(
                            padding: EdgeInsets.only(top: 2.h),
                            child: Text(
                              steps[i].notes!,
                              style: TextStyle(
                                fontSize: 10.sp,
                                fontStyle: FontStyle.italic,
                                color: _Pal(context).sub,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        steps[i].fareLabel,
                        style: TextStyle(
                          fontSize: 14.sp,
                          fontWeight: FontWeight.w800,
                          color: AppColors.accent,
                        ),
                      ),
                      Text(
                        steps[i].perPerson
                            ? l10n.farePerPerson
                            : l10n.farePerTrip,
                        style: TextStyle(
                          fontSize: 9.sp,
                          color: _Pal(context).sub,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (i < steps.length - 1)
              Divider(height: 1, indent: 56.w, color: _Pal(context).line),
          ],
          Container(
            padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 16.h),
            decoration: BoxDecoration(
              color: AppColors.accent.withValues(alpha: 0.06),
              borderRadius: BorderRadius.vertical(
                bottom: Radius.circular(18.r),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        l10n.itineraryTotalCost,
                        style: TextStyle(
                          fontSize: 13.sp,
                          fontWeight: FontWeight.w700,
                          color: _Pal(context).text,
                        ),
                      ),
                    ),
                    Text(
                      route.totalFareLabel,
                      style: TextStyle(
                        fontSize: 18.sp,
                        fontWeight: FontWeight.w900,
                        color: AppColors.accent,
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 8.h),
                // Required on every route result (thesis spec): times and fares are averages.
                Text(
                  'Travel times and fares are average estimates, not guarantees; they vary with '
                  'traffic, weather, sea conditions, waiting time and negotiation.',
                  style: TextStyle(
                    fontSize: 10.sp,
                    fontStyle: FontStyle.italic,
                    color: _Pal(context).sub,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ── Timeline stop ──────────────────────────────────────────────────────────────

class _TimelineStop extends StatelessWidget {
  const _TimelineStop({required this.stop, required this.index});
  final _Stop stop;
  final int index;

  @override
  Widget build(BuildContext context) {
    final dotColor = stop.isFirst
        ? AppColors.success
        : stop.isLast
        ? AppColors.danger
        : AppColors.primary;

    return IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Time column (only when the backend provided departure text)
              if (stop.time.isNotEmpty) ...[
                ConstrainedBox(
                  constraints: BoxConstraints(minWidth: 56.w, maxWidth: 88.w),
                  child: Padding(
                    padding: EdgeInsets.only(top: 14.h),
                    child: Text(
                      stop.time,
                      textAlign: TextAlign.right,
                      style: TextStyle(
                        fontSize: 11.sp,
                        color: _Pal(context).sub,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
                SizedBox(width: 12.w),
              ],

              // Dot + line
              Column(
                children: [
                  Container(
                    width: 14.r,
                    height: 14.r,
                    margin: EdgeInsets.only(top: 14.h),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: dotColor,
                      border: Border.all(color: _Pal(context).card, width: 2),
                      boxShadow: [
                        BoxShadow(
                          color: dotColor.withValues(alpha: 0.30),
                          blurRadius: 6,
                        ),
                      ],
                    ),
                  ),
                  if (!stop.isLast)
                    Expanded(
                      child: Container(width: 2, color: _Pal(context).line),
                    ),
                ],
              ),

              SizedBox(width: 12.w),

              // Content card
              Expanded(
                child: Padding(
                  padding: EdgeInsets.only(bottom: 12.h),
                  child: Container(
                    padding: EdgeInsets.all(12.r),
                    decoration: BoxDecoration(
                      color: _Pal(context).card,
                      borderRadius: BorderRadius.circular(14.r),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.05),
                          blurRadius: 10,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          stop.landmark,
                          style: TextStyle(
                            fontSize: 13.sp,
                            fontWeight: FontWeight.w700,
                            color: _Pal(context).text,
                          ),
                        ),
                        if (stop.description.isNotEmpty) ...[
                          SizedBox(height: 4.h),
                          Text(
                            stop.description,
                            style: TextStyle(
                              fontSize: 11.sp,
                              color: _Pal(context).sub,
                            ),
                          ),
                        ],
                        if (stop.transport != null) ...[
                          SizedBox(height: 8.h),
                          Row(
                            children: [
                              Icon(
                                stop.transport!.icon,
                                size: 13.sp,
                                color: stop.transport!.color,
                              ),
                              SizedBox(width: 4.w),
                              Expanded(
                                child: Text(
                                  '${transportLabel(stop.transport!, AppLocalizations.of(context)!)}  ·  ${formatDuration(AppLocalizations.of(context)!, stop.transport!.durationMinutes)}',
                                  style: TextStyle(
                                    fontSize: 11.sp,
                                    color: _Pal(context).sub,
                                  ),
                                ),
                              ),
                              SizedBox(width: 8.w),
                              // Official fare badge
                              Container(
                                padding: EdgeInsets.symmetric(
                                  horizontal: 8.w,
                                  vertical: 3.h,
                                ),
                                decoration: BoxDecoration(
                                  color: AppColors.accent.withValues(
                                    alpha: 0.10,
                                  ),
                                  borderRadius: BorderRadius.circular(8.r),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.verified_rounded,
                                      size: 10.sp,
                                      color: AppColors.primary,
                                    ),
                                    SizedBox(width: 3.w),
                                    Text(
                                      stop.transport!.fareLabel,
                                      style: TextStyle(
                                        fontSize: 11.sp,
                                        fontWeight: FontWeight.w800,
                                        color: AppColors.accent,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        )
        .animate(delay: (350 + index * 55).ms)
        .fade(duration: 400.ms)
        .slideX(begin: 0.06, end: 0, curve: Curves.easeOutCubic);
  }
}

// ── Stat card ──────────────────────────────────────────────────────────────────

class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.icon,
    required this.iconColor,
    required this.label,
    required this.value,
    this.animIndex = 0,
  });
  final IconData icon;
  final Color iconColor;
  final String label;
  final String value;
  final int animIndex;

  @override
  Widget build(BuildContext context) {
    return Container(
          padding: EdgeInsets.all(12.r),
          decoration: BoxDecoration(
            color: _Pal(context).card,
            borderRadius: BorderRadius.circular(16.r),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.05),
                blurRadius: 12,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(icon, color: iconColor, size: 20.sp),
              SizedBox(height: 8.h),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(
                  value,
                  maxLines: 1,
                  style: TextStyle(
                    fontSize: 15.sp,
                    fontWeight: FontWeight.w800,
                    color: _Pal(context).text,
                  ),
                ),
              ),
              Text(
                label,
                style: TextStyle(fontSize: 11.sp, color: _Pal(context).sub),
              ),
            ],
          ),
        )
        .animate(delay: (200 + animIndex * 80).ms)
        .fade(duration: 400.ms)
        .slideY(begin: 0.1, end: 0);
  }
}

// ── Action button ──────────────────────────────────────────────────────────────

class _ActionButton extends StatelessWidget {
  const _ActionButton({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
    this.animIndex = 0,
  });
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;
  final int animIndex;

  @override
  Widget build(BuildContext context) {
    return Semantics(
          button: true,
          label: label,
          excludeSemantics: true,
          child: GestureDetector(
            onTap: onTap,
            child: Container(
              constraints: const BoxConstraints(minHeight: 48),
              padding: EdgeInsets.symmetric(vertical: 14.h),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(14.r),
                border: Border.all(color: color.withValues(alpha: 0.28)),
              ),
              child: Column(
                children: [
                  Icon(icon, color: color, size: 22.sp),
                  SizedBox(height: 4.h),
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 11.sp,
                      color: color,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ),
        )
        .animate(delay: (500 + animIndex * 70).ms)
        .fade(duration: 400.ms)
        .slideY(begin: 0.1, end: 0);
  }
}

// ── Success pulse ripple painter ───────────────────────────────────────────────

/// Draws an expanding green ripple ring that emanates from center on entrance.
class _SuccessPulsePainter extends CustomPainter {
  const _SuccessPulsePainter({required this.progress});
  final double progress;

  @override
  void paint(Canvas canvas, Size size) {
    if (progress <= 0.01 || progress >= 0.99) return;
    final center = Offset(size.width / 2, size.height / 2);
    final maxRadius = size.longestSide * 0.8;
    final radius = maxRadius * progress;
    final opacity = (1.0 - progress).clamp(0.0, 1.0) * 0.38;

    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..color = const Color(0xFF10B981).withValues(alpha: opacity)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5 + (8 * (1 - progress)),
    );

    if (progress > 0.15) {
      final r2 = maxRadius * (progress - 0.15);
      final o2 = (1.0 - (progress - 0.15)).clamp(0.0, 1.0) * 0.22;
      canvas.drawCircle(
        center,
        r2,
        Paint()
          ..color = const Color(0xFF6EE7B7).withValues(alpha: o2)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5,
      );
    }
  }

  @override
  bool shouldRepaint(_SuccessPulsePainter old) => old.progress != progress;
}
