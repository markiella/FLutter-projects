import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:maplibre_gl/maplibre_gl.dart' as maplibre;
import 'package:provider/provider.dart';

import '../../../core/constants/app_strings.dart';
import '../../../core/preferences/trip_options.dart';
import '../../../core/recent_searches/recent_search_store.dart';
import '../../../core/router/app_router.dart';
import '../../../core/services/location_service.dart';
import '../../../core/services/offline_network.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../core/transitions/transport_mode.dart';
import '../../../data/models/destination_model.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/getting_to_biliran_banner.dart';
import '../../../widgets/pick_tiles.dart';
import '../../../widgets/trip_options_bar.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../home/widgets/section_state_card.dart';
import '../../routes/models/starting_point_suggestion.dart';
import '../../routes/services/offline_starting_point_suggester.dart';
import '../../routes/services/route_api_service.dart';
import '../../routes/services/starting_point_resolver.dart';
import '../first_mile/getting_to_start_screen.dart';
import 'starting_point_map_sheet.dart';

/// Entry screen for finding a route: pick how you're traveling, where to, and (for Commute) where
/// from, when, and what to optimize for — then either see the real best-match recommended route,
/// or jump straight into live navigation (Personal Transpo).
///
/// Used two ways:
///  - As the "Routes" tab (`initialDestination`/`initialMode` both null): picks everything,
///    starting from "how are you traveling?".
///  - Pushed standalone from a destination's own "how are you traveling?" choice
///    (`startNavigationFlow`), already knowing the destination and that Commute was chosen — in
///    which case those two pickers are replaced with a locked summary instead of being asked again.
///
/// [navClearance] — extra bottom space so content clears the floating nav bar.
/// The back button is only rendered when the screen is pushed as a full route
/// (context.canPop() == true), not when it is embedded as a tab.
class PlanTripScreen extends StatefulWidget {
  const PlanTripScreen({
    super.key,
    this.navClearance = 0,
    this.initialDestination,
    this.initialMode,
    this.initialOrigin,
  });

  /// A starting point to begin from (e.g. where the "Getting to Biliran" guide arrives); counts as picked by the user.
  final String? initialOrigin;

  /// Bottom padding that clears the floating navigation bar.
  final double navClearance;

  /// Pre-chosen destination (from `startNavigationFlow`) — when set, the destination picker is
  /// replaced with a locked summary instead of asking again.
  final DestinationItem? initialDestination;

  /// Pre-chosen transport mode (always [TransportMode.commute] today — Personal Transpo
  /// short-circuits straight to the map before ever reaching this screen) — when set, the mode
  /// toggle is hidden instead of asking again.
  final TransportMode? initialMode;

  @override
  State<PlanTripScreen> createState() => _PlanTripScreenState();
}

class _PlanTripScreenState extends State<PlanTripScreen> {
  late TransportMode     _mode;
  DestinationItem?       _destination;
  DateTime               _travelDate = DateTime.now();

  /// Starting point. Resolved from the device's live GPS fix when possible; the manual chip
  /// picker (sourced from the real municipal starting points) is always available as a fallback —
  /// never defaulted to a hardcoded place.
  String?       _origin;
  List<String>? _origins;
  bool          _originsLoading = false;
  Object?       _originsError;

  /// Starting point name → its type (Main Terminal / Sub Terminal / Port / Waiting Shed), used to
  /// pick each manual-origin tile's icon. Best-effort: a tile without a known type just gets a
  /// generic pin icon.
  Map<String, String?> _originTypes = {};

  /// Set only when `_origin` was auto-resolved from the device's live GPS fix, not picked
  /// manually — drives the "Resolved from your location" banner. Cleared the moment the tourist
  /// picks a different origin.
  NearestStartingPointResult? _gpsResolved;
  bool                        _resolvingLocation = false;

  /// Algorithm 1 (F6): the up-to-5 candidates computed by [StartingPointResolver], shown for
  /// manual choice whenever nothing qualified for auto-suggest (nearest > 3km, or offline with
  /// no cached list at all).
  List<NearestStartingPointResult> _candidates = [];

  /// The backend's answer from the Starting-Point Suggestion Algorithm (thesis Algorithm 1) —
  /// null until a destination is chosen, or when the server can't be reached (then the offline
  /// straight-line [_candidates] list above applies). Every status has its own message.
  StartingPointSuggestion? _suggestion;

  /// The 4 alternatives to [_gpsResolved] from [_suggestion], nearest first.
  List<NearestStartingPointResult> _alternatives = [];

  /// True once the tourist picked a starting point themselves — a later re-run of the algorithm
  /// (new date, new destination) must not silently replace their choice.
  bool _originPickedByUser = false;

  /// The tourist's own live position at the moment [_gpsResolved] was resolved — needed
  /// separately for F8 (distance/time FROM here TO the starting point); [_gpsResolved]'s own
  /// lat/lng are the starting point's coordinates, not the tourist's.
  Position? _userPosition;

  /// First-mile guidance: within the admin's walking range W it reads as walkable, farther it suggests riding a
  /// trike/habal-habal. W comes from the algorithm parameters (the starting value is used until they are fetched).
  bool get _firstMileIsWalk => (_gpsResolved?.distanceKm ?? 0) * 1000 <= OfflineNetwork.walkingRangeMeters;

  String get _firstMileHint {
    final gps = _gpsResolved;
    if (gps == null) return '';
    return _firstMileIsWalk
        ? 'Walk to ${gps.name} — roughly ${(gps.distanceKm * 1000).round()} m away.'
        : 'Ride a trike/habal-habal to ${gps.name} — roughly ${gps.distanceKm.toStringAsFixed(1)} km away.';
  }

  final RouteApiService       _routeApi        = RouteApiService();
  final LocationService       _locationService = LocationService();
  final StartingPointResolver _resolver        = StartingPointResolver();

  bool get _isPrefilled => widget.initialDestination != null;

  @override
  void initState() {
    super.initState();
    final origin = widget.initialOrigin;
    if (origin != null && origin.isNotEmpty) {
      _origin = origin;
      _originPickedByUser = true;
    }
    _mode        = widget.initialMode ?? TransportMode.commute;
    _destination = widget.initialDestination;
    _loadOrigins();
    _resolveOriginFromGps();
  }

  /// Algorithm 1 (F6) in full: resolves the device's live GPS position to the top-5 nearest
  /// active starting points by Haversine distance, refines that order using real OSRM walking
  /// distance when online (falls back to the Haversine order, labelled "approx.", when offline
  /// or if the refinement fails), then auto-suggests the nearest only if it's within 3km —
  /// otherwise the tourist picks from the 5 candidates themselves (see `_buildOriginContent`).
  ///
  /// Deliberately ignores [_destination] entirely — the suggestion is a pure "this is right next
  /// to you" answer, never silently narrowed or swapped to a farther point just because it
  /// happens to have a route. If the suggested point turns out to have no route to the chosen
  /// destination, that's surfaced later as its own explicit "no route from here" recovery step
  /// (F6, `ItineraryResultScreen`), not papered over here. Silent, best-effort: any failure
  /// (service off, permission denied, nothing in range, network error) just leaves `_origin`
  /// null so the manual chip picker remains the fallback.
  Future<void> _resolveOriginFromGps() async {
    if (!mounted) return;
    setState(() => _resolvingLocation = true);
    try {
      final locationResult = await _locationService.getCurrentPosition();
      if (!locationResult.isSuccess || locationResult.position == null) {
        // No GPS: the server answers NO_POSITION with the available starting points to pick from.
        await _runSuggestion();
        return;
      }
      final pos = locationResult.position!;
      if (!mounted) return;
      setState(() => _userPosition = pos);
      // Preferred path: the backend runs the algorithm (reachability first, then the position).
      if (await _runSuggestion()) return;
      // No destination yet, or the server can't be reached: the straight-line fallback.
      final resolution = await _resolver.resolve(latitude: pos.latitude, longitude: pos.longitude);
      if (!mounted) return;
      setState(() {
        _candidates   = resolution.candidates;
        if (resolution.autoSuggested != null && !_originPickedByUser) {
          _gpsResolved = resolution.autoSuggested;
          _origin      = resolution.autoSuggested!.name;
        }
      });
    } catch (_) {
      // Swallow — manual origin selection remains fully available.
    } finally {
      if (mounted) setState(() => _resolvingLocation = false);
    }
  }

  /// Asks the backend for the suggested starting point + 4 alternatives for the chosen destination.
  /// Returns true when the server answered (with any status), false when it could not be asked —
  /// no destination yet, not Commute mode, or offline — so the caller keeps the fallback list.
  Future<bool> _runSuggestion() async {
    final backendId = _destination?.backendId;
    if (_mode != TransportMode.commute || backendId == null) return false;
    final pos = _userPosition;
    try {
      final result = await _routeApi.suggestStartingPoint(
        destinationId:  backendId,
        latitude:       pos?.latitude,
        longitude:      pos?.longitude,
        accuracyMeters: pos?.accuracy,
        fixTime:        pos?.timestamp,
        travelDate:     _travelDate,
      );
      if (!mounted) return true;
      setState(() => _applySuggestion(result));
      return true;
    } catch (_) {
      return _runOfflineSuggestion();
    }
  }

  /// The server couldn't be reached: the same algorithm on the phone, over the bundled road
  /// network and the admin parameters saved on the last online run. Only for destinations in that
  /// network — false otherwise, so the caller keeps the straight-line fallback list.
  Future<bool> _runOfflineSuggestion() async {
    final dest = _destination;
    if (dest == null) return false;
    try {
      final network = await OfflineNetwork.load();
      final params = await _routeApi.cachedAlgorithmParameters();
      final pos = _userPosition;
      final result = OfflineStartingPointSuggester(network, parameters: params).suggest(
        destinationName: dest.title,
        destinationPosition: (dest.lat == 0 && dest.lng == 0) ? null : LatLng(dest.lat, dest.lng),
        position: pos == null ? null : LatLng(pos.latitude, pos.longitude),
        accuracyMeters: pos?.accuracy,
        fixTime: pos?.timestamp,
      );
      if (result == null) return false;
      if (!mounted) return true;
      setState(() => _applySuggestion(result));
      return true;
    } catch (_) {
      return false;
    }
  }

  void _applySuggestion(StartingPointSuggestion s) {
    _suggestion   = s;
    _alternatives = [];
    _candidates   = [];
    if (s.status == SuggestionStatus.ok && s.suggested != null) {
      _alternatives = [for (final a in s.alternatives) a.toResult()];
      if (!_originPickedByUser) {
        _gpsResolved = s.suggested!.toResult();
        _origin      = _gpsResolved!.name;
      }
      return;
    }
    if (s.status == SuggestionStatus.noPosition) {
      _candidates = [for (final p in s.availablePoints) p.toResult()];
    }
    if (!_originPickedByUser) {
      _gpsResolved = null;
      _origin      = null;
    }
  }

  Future<void> _loadOrigins() async {
    setState(() { _originsLoading = true; _originsError = null; });
    try {
      final o = await _routeApi.getAvailableOrigins();
      var types = <String, String?>{};
      try {
        final withCoords = await _routeApi.getAllActiveStartingPointsWithCoords();
        types = {for (final p in withCoords) p.name: p.type};
      } catch (_) {
        // Icons are a nicety — tiles fall back to a generic pin without type info.
      }
      if (!mounted) return;
      setState(() { _origins = o; _originTypes = types; _originsLoading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() { _originsError = e; _originsLoading = false; });
    }
  }

  void _onDestinationSelected(DestinationItem? d) {
    setState(() {
      _destination = d;
      _suggestion  = null;
    });
    _runSuggestion();
  }

  void _selectOrigin(String? o) {
    setState(() {
      _origin = o;
      // A manual pick overrides/clears any GPS auto-resolution.
      if (o != _gpsResolved?.name) _gpsResolved = null;
      _originPickedByUser = o != null;
      // "Change": offer the suggested point and its 4 alternatives again to pick from.
      final s = _suggestion;
      if (o == null && s != null && s.status == SuggestionStatus.ok && s.suggested != null) {
        _candidates = [s.suggested!.toResult(), ..._alternatives];
      }
    });
  }

  /// "View on map": every starting point as a pin, the system's short list highlighted; a tapped pin is chosen.
  Future<void> _openStartingPointMap() async {
    List<NearestStartingPointResult> all;
    try {
      all = await _routeApi.getAllActiveStartingPointsWithCoords();
    } catch (_) {
      return;
    }
    if (!mounted) return;
    final s = _suggestion;
    final dest = _destination;
    final chosen = await Navigator.of(context).push<NearestStartingPointResult>(MaterialPageRoute(
      builder: (_) => StartingPointMapScreen(
        points: all,
        shortlist: [if (s?.suggested != null) s!.suggested!.toResult(), ..._alternatives],
        destination: dest != null && (dest.lat != 0 || dest.lng != 0)
            ? maplibre.LatLng(dest.lat, dest.lng)
            : null,
        destinationName: dest?.title,
      ),
    ));
    if (chosen != null && mounted) _chooseCandidate(chosen);
  }

  void _chooseCandidate(NearestStartingPointResult c) {
    setState(() {
      _gpsResolved        = c;
      _origin             = c.name;
      _originPickedByUser = true;
    });
  }

  /// F7: default today, past dates not selectable.
  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _travelDate.isBefore(now) ? now : _travelDate,
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (picked != null && mounted) {
      setState(() => _travelDate = picked);
      TripOptions.instance.setDay(picked);
      _runSuggestion(); // boat schedules depend on the day of travel
    }
  }

  bool get _canProceed => _mode == TransportMode.commute
      ? (_origin != null && _destination != null)
      : (_destination != null);

  void _onProceed() {
    final dest = _destination;
    if (dest == null) return;

    if (_mode == TransportMode.personal) {
      // Skip the Commute route flow entirely — go straight to live navigation (the real OSRM
      // driving route from wherever the tourist is right now to this destination).
      context.push(AppRouter.mapPreview, extra: dest.id);
      return;
    }

    final origin = _origin;
    if (origin == null) return;
    final gps = (_gpsResolved?.name == origin) ? _gpsResolved : null;

    // F17 — record this origin/destination/date combination so it can be re-run later from
    // the Recent Searches list. Device-local only, never sent to the backend.
    context.read<RecentSearchesStore>().record(RecentSearch(
          originName: origin,
          destinationName: dest.title,
          travelDate: _travelDate,
        ));

    final payload = TransitionPayload.fromDestination(
      id:         dest.id,
      name:       dest.title,
      imageAsset: dest.imageAsset,
    ).copyWith(
      originName:          origin,
      originResolvedByGps: gps != null,
      originLatitude:      gps?.latitude,
      originLongitude:     gps?.longitude,
      useDirectRoute:      true,
      travelDate:          _travelDate,
    );

    // F8: only meaningful when the starting point was GPS-resolved — a manually-picked origin
    // has no live tourist position to measure "getting there" distance/time from, so that case
    // skips straight to F9 exactly as before.
    final userPos = _userPosition;
    if (gps != null && userPos != null && gps.latitude != null && gps.longitude != null) {
      context.push(
        AppRouter.gettingToStart,
        extra: GettingToStartArgs(
          payload:     payload,
          userLatLng:  LatLng(userPos.latitude, userPos.longitude),
          startLatLng: LatLng(gps.latitude!, gps.longitude!),
          startName:   gps.name,
        ),
      );
      return;
    }
    // Straight to the single most direct route — no preference scoring, no ranking, no
    // intermediate "browse multiple route cards" step. See TransitionPayload.useDirectRoute.
    context.push(AppRouter.generating, extra: payload);
  }

  @override
  Widget build(BuildContext context) {
    final canPop = context.canPop();
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final l10n   = AppLocalizations.of(context)!;
    final recentSearches = context.watch<RecentSearchesStore>().searches;
    return Scaffold(
      backgroundColor: isDark ? DarkColors.background : AppColors.backgroundStart,
      appBar: _buildAppBar(context, showBack: canPop),
      body: CustomScrollView(
        physics: const BouncingScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.fromLTRB(20.w, 8.h, 20.w, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // ── Recent searches (F17; only on the general "Routes tab" entry point) ──
                  if (!_isPrefilled && recentSearches.isNotEmpty) ...[
                    _SectionCard(animIndex: 0, child: _buildRecentSearches(recentSearches)),
                    SizedBox(height: 14.h),
                  ],

                  // ── How are you traveling? (hidden once already chosen) ───
                  if (!_isPrefilled) ...[
                    _SectionCard(animIndex: 0, child: _buildTransportMode()),
                    SizedBox(height: 14.h),
                  ],

                  // ── Destination ──────────────────────────────────────────
                  _SectionCard(
                    animIndex: 1,
                    child: _isPrefilled
                        ? _buildDestinationSummary(widget.initialDestination!)
                        : _buildDestinationPicker(l10n),
                  ),

                  SizedBox(height: 14.h),

                  // ── Starting point (Commute only) ────────────────────────
                  if (_mode == TransportMode.commute) ...[
                    _SectionCard(animIndex: 2, child: _buildStartingPoint(l10n)),
                    SizedBox(height: 14.h),

                    // ── Travel date ─────────────────────────────────────────
                    _SectionCard(animIndex: 3, child: _buildDate()),
                    SizedBox(height: 14.h),

                    // ── Passengers, fare basis, departure time ─────────────
                    _SectionCard(
                      animIndex: 4,
                      child: _FormSection(
                        icon: Icons.payments_rounded,
                        iconColor: AppColors.accent,
                        label: 'Passengers and departure',
                        child: const TripOptionsBar(key: Key('plan-trip-options')),
                      ),
                    ),
                    SizedBox(height: 14.h),
                  ],

                  SizedBox(height: 6.h),

                  // ── Proceed button (inline, not bottomSheet) ─────────────
                  _buildProceedButton(context),

                  // ── Clearance for floating nav bar ─────────────────────
                  SizedBox(height: widget.navClearance + 20.h),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// F17: re-runs a past origin/destination/date combination exactly, skipping straight to the
  /// result — matches the spec's "tapping one re-runs the search." Silently does nothing if the
  /// destination it refers to no longer exists (never substitutes another one).
  void _runRecentSearch(RecentSearch search) {
    final dest = context.read<TouristDestinationRepository>().findByName(search.destinationName);
    if (dest == null) return;
    final payload = TransitionPayload.fromDestination(
      id:         dest.id,
      name:       dest.title,
      imageAsset: dest.imageAsset,
    ).copyWith(
      originName:     search.originName,
      useDirectRoute: true,
      travelDate:     search.travelDate,
    );
    context.push(AppRouter.generating, extra: payload);
  }

  Widget _buildRecentSearches(List<RecentSearch> searches) {
    final repo = context.read<TouristDestinationRepository>();
    return _FormSection(
      icon: Icons.history_rounded,
      iconColor: AppColors.textSecondary,
      label: 'Recent searches',
      child: SizedBox(
        height: 118.h,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          physics: const BouncingScrollPhysics(),
          itemCount: searches.length,
          separatorBuilder: (_, _) => SizedBox(width: 10.w),
          itemBuilder: (_, i) {
            final s = searches[i];
            final dest = repo.findByName(s.destinationName);
            return SizedBox(
              width: 150.w,
              child: PickImageTile(
                imagePath: dest?.imageAsset,
                title:     s.destinationName,
                subtitle:  'from ${s.originName}',
                badge:     dest?.category,
                onTap:     () => _runRecentSearch(s),
              ),
            );
          },
        ),
      ),
    );
  }

  // ── AppBar ───────────────────────────────────────────────────────
  PreferredSizeWidget _buildAppBar(BuildContext context, {bool showBack = false}) {
    return AppBar(
      backgroundColor: Colors.transparent,
      elevation: 0,
      // Back button only shown when pushed as a full-screen route
      automaticallyImplyLeading: false,
      leading: showBack
          ? IconButton(
              icon: Container(
                width: 38.r,
                height: 38.r,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12.r),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.06),
                      blurRadius: 10,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: Icon(
                  Icons.arrow_back_ios_new_rounded,
                  size: 16.sp,
                  color: AppColors.textPrimary,
                ),
              ),
              onPressed: () => context.pop(),
            )
          : null,
      title: Text(
        AppStrings.planTripTitle,
        style: Theme.of(context).textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w700,
              color: AppColors.textPrimary,
            ),
      ),
      centerTitle: true,
    );
  }

  // ── Section: transport mode toggle ─────────────────────────────────────────
  Widget _buildTransportMode() {
    return _FormSection(
      icon: Icons.compare_arrows_rounded,
      iconColor: AppColors.primary,
      label: 'How are you traveling?',
      child: Row(
        children: [
          Expanded(
            child: _ModeButton(
              icon:     Icons.commute_rounded,
              label:    'Commute',
              selected: _mode == TransportMode.commute,
              onTap:    () => setState(() => _mode = TransportMode.commute),
            ),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: _ModeButton(
              icon:     Icons.directions_car_filled_rounded,
              label:    'Personal Transpo',
              selected: _mode == TransportMode.personal,
              onTap:    () => setState(() => _mode = TransportMode.personal),
            ),
          ),
        ],
      ),
    );
  }

  // ── Section: destination picker ────────────────────────────────────────────
  Widget _buildDestinationPicker(AppLocalizations l10n) {
    final repo = context.watch<TouristDestinationRepository>();

    Widget content;
    if (repo.isLoading && repo.destinations.isEmpty) {
      content = SectionStateCard(message: l10n.loading, isLoading: true);
    } else if (repo.destinations.isEmpty) {
      content = SectionStateCard(
          icon: Icons.location_off_outlined, message: l10n.noDestinationsAvailable);
    } else {
      content = PickGrid<DestinationItem>(
        items:       repo.destinations,
        selected:    _destination,
        keyOf:       (d) => d.id,
        labelOf:     (d) => '${d.title} ${d.category} ${d.municipality}',
        sheetTitle:  'Where do you want to go?',
        onSelected:  (d) => _onDestinationSelected(d.id == _destination?.id ? null : d),
        tileBuilder: (d, selected, onTap) => PickImageTile(
          imagePath: d.imageAsset,
          title:     d.title,
          badge:     d.category,
          selected:  selected,
          onTap:     onTap,
        ),
      );
    }

    return _FormSection(
      icon: Icons.location_on_rounded,
      iconColor: AppColors.accentSoft,
      label: 'Where do you want to go?',
      child: content,
    );
  }

  /// Locked, read-only confirmation of the destination already chosen on the previous screen —
  /// go back (the AppBar's back button) to pick a different one instead of re-picking here.
  Widget _buildDestinationSummary(DestinationItem dest) {
    return _FormSection(
      icon: Icons.location_on_rounded,
      iconColor: AppColors.accentSoft,
      label: 'Where do you want to go?',
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(10.r),
            child: SizedBox(
              width: 44.r, height: 44.r,
              child: dest.imageAsset.startsWith('http')
                  ? Image.network(dest.imageAsset, fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => Container(color: AppColors.backgroundStart))
                  : Image.asset(dest.imageAsset, fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => Container(color: AppColors.backgroundStart)),
            ),
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(dest.title,
                    style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
                Text(dest.municipality,
                    style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ── Section: starting point ────────────────────────────────────────────────
  Widget _buildStartingPoint(AppLocalizations l10n) {
    return _FormSection(
      icon: Icons.my_location_rounded,
      iconColor: AppColors.primary,
      label: AppStrings.startingPoint,
      child: _buildOriginContent(l10n),
    );
  }

  Widget _buildOriginContent(AppLocalizations l10n) {
    final here = _userPosition;
    final children = <Widget>[
      // Still outside Biliran: the way to get here matters more than a starting point 100 km away.
      if (here != null)
        GettingToBiliranBanner(
          position: LatLng(here.latitude, here.longitude),
          padding: EdgeInsets.only(bottom: 10.h),
        ),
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
      ..._buildSuggestionNotices(),
      if (_gpsResolved != null && _origin == _gpsResolved!.name) ...[
        Container(
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color:        AppColors.success.withValues(alpha: 0.07),
            borderRadius: BorderRadius.circular(12.r),
            border:       Border.all(color: AppColors.success.withValues(alpha: 0.25)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.my_location_rounded, color: AppColors.success, size: 15.sp),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text.rich(
                      TextSpan(
                        style: TextStyle(fontSize: 12.sp, color: AppColors.textPrimary),
                        children: [
                          TextSpan(text: _suggestion != null ? 'Suggested starting point: ' : 'Resolved from your location: '),
                          TextSpan(
                            text: _gpsResolved!.name,
                            style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.success),
                          ),
                          TextSpan(
                            text: ' · ${_gpsResolved!.distanceKm.toStringAsFixed(1)} km away'
                                '${_gpsResolved!.isApprox ? ' (straight-line distance)' : ''}',
                          ),
                        ],
                      ),
                    ),
                  ),
                  TextButton(
                    onPressed: () => _selectOrigin(null),
                    style: TextButton.styleFrom(
                        padding: EdgeInsets.symmetric(horizontal: 6.w), minimumSize: Size.zero),
                    child: Text('Change', style: TextStyle(fontSize: 11.sp, fontWeight: FontWeight.w700)),
                  ),
                ],
              ),
              SizedBox(height: 6.h),
              // First-mile guidance — a rough mode hint derived from distance, not real routing
              // data, so the wording stays hedged ("roughly") rather than presenting it as
              // precise turn-by-turn navigation.
              Padding(
                padding: EdgeInsets.only(left: 23.w),
                child: Row(
                  children: [
                    Icon(
                      _firstMileIsWalk ? Icons.directions_walk_rounded : Icons.two_wheeler_rounded,
                      color: AppColors.textSecondary,
                      size: 13.sp,
                    ),
                    SizedBox(width: 6.w),
                    Expanded(
                      child: Text(
                        _firstMileHint,
                        style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        SizedBox(height: 10.h),
      ],
      // The 4 alternatives from the algorithm — the tourist decides, the app only suggests.
      if (_gpsResolved != null && _alternatives.isNotEmpty) ...[
        _buildCandidateList(
          title: 'Other starting points near you:',
          items: _alternatives,
        ),
        SizedBox(height: 10.h),
      ],
      // No suggestion could be made (no GPS, or offline): the straight-line candidates, or the
      // available starting points sorted by name.
      if (_gpsResolved == null && _candidates.isNotEmpty) ...[
        _buildCandidateList(
          title: _suggestion?.status == SuggestionStatus.noPosition
              ? 'Choose a starting point:'
              : 'Pick a starting point:',
          items: _candidates,
          showDistance: _suggestion?.status != SuggestionStatus.noPosition,
        ),
        SizedBox(height: 10.h),
      ],
      if (_suggestion?.estimateNote != null) ...[
        Text(
          _suggestion!.estimateNote!,
          style: TextStyle(fontSize: 10.5.sp, color: AppColors.textSecondary, fontStyle: FontStyle.italic),
        ),
        SizedBox(height: 10.h),
      ],
      _buildOriginChips(l10n),
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }

  Widget _buildCandidateList({
    required String title,
    required List<NearestStartingPointResult> items,
    bool showDistance = true,
  }) {
    return Container(
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(
        color: AppColors.backgroundStart,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: AppColors.divider),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(fontSize: 11.5.sp, fontWeight: FontWeight.w700, color: AppColors.textSecondary),
          ),
          SizedBox(height: 8.h),
          for (final c in items)
            Padding(
              padding: EdgeInsets.only(bottom: c == items.last ? 0 : 6.h),
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  borderRadius: BorderRadius.circular(8.r),
                  onTap: () => _chooseCandidate(c),
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 6.h, horizontal: 6.w),
                    child: Row(
                      children: [
                        Icon(Icons.place_outlined, size: 15.sp, color: AppColors.primary),
                        SizedBox(width: 8.w),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(c.name, style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w600)),
                              Text(
                                [c.type, c.municipality].whereType<String>().where((t) => t.isNotEmpty).join(' · '),
                                style: TextStyle(fontSize: 10.5.sp, color: AppColors.textSecondary),
                              ),
                            ],
                          ),
                        ),
                        if (showDistance)
                          Text(
                            '${c.distanceKm.toStringAsFixed(1)} km${c.isApprox ? ' (straight-line)' : ''}',
                            style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary),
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

  /// One message card per algorithm outcome, with the wording the spec requires: no supported
  /// route, route blocked (with each closed leg and why), no position, refresh location, and the
  /// far / roadside-waiting / closed-leg notices that come with an otherwise successful suggestion.
  List<Widget> _buildSuggestionNotices() {
    final s = _suggestion;
    if (s == null) return const [];
    Widget card({
      required IconData icon,
      required Color color,
      required List<String> lines,
      List<String> tips = const [],
      Widget? action,
    }) {
      return Padding(
        padding: EdgeInsets.only(bottom: 10.h),
        child: Container(
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color:        color.withValues(alpha: 0.08),
            borderRadius: BorderRadius.circular(12.r),
            border:       Border.all(color: color.withValues(alpha: 0.3)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(icon, color: color, size: 16.sp),
              SizedBox(width: 8.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final line in lines)
                      Padding(
                        padding: EdgeInsets.only(bottom: 3.h),
                        child: Text(line, style: TextStyle(fontSize: 11.5.sp, color: AppColors.textPrimary)),
                      ),
                    for (final tip in tips)
                      Padding(
                        padding: EdgeInsets.only(left: 6.w, bottom: 2.h),
                        child: Text('• $tip', style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                      ),
                    ?action,
                  ],
                ),
              ),
            ],
          ),
        ),
      );
    }

    switch (s.status) {
      case SuggestionStatus.noSupportedRoute:
        return [card(icon: Icons.route_outlined, color: AppColors.warning, lines: [s.message ?? ''])];
      case SuggestionStatus.routeBlocked:
        return [card(icon: Icons.block_rounded, color: AppColors.danger, lines: [s.message ?? '', ...s.details])];
      case SuggestionStatus.noPosition:
        return [card(icon: Icons.location_off_rounded, color: AppColors.warning, lines: [s.message ?? ''])];
      case SuggestionStatus.refreshLocation:
        return [
          card(
            icon: Icons.gps_not_fixed_rounded,
            color: AppColors.warning,
            lines: [s.message ?? ''],
            action: TextButton.icon(
              onPressed: _resolvingLocation ? null : _resolveOriginFromGps,
              icon: Icon(Icons.refresh_rounded, size: 15.sp),
              label: Text('Refresh location', style: TextStyle(fontSize: 11.5.sp, fontWeight: FontWeight.w700)),
              style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: Size.zero, alignment: Alignment.centerLeft),
            ),
          ),
        ];
      case SuggestionStatus.ok:
        final lines = [...s.messages, ...s.skippedDetails];
        if (lines.isEmpty) return const [];
        return [
          card(
            icon: Icons.info_outline_rounded,
            color: AppColors.warning,
            lines: lines,
            tips: s.isFar ? (s.suggested?.roadsideTips ?? const []) : const [],
          ),
        ];
    }
  }

  Widget _buildOriginChips(AppLocalizations l10n) {
    if (_originsLoading && _origin == null) {
      return const LinearProgressIndicator();
    }
    if (_originsError != null && _origins == null) {
      return SectionStateCard(
          isError: true, message: l10n.serverUnreachable, onRetry: _loadOrigins);
    }
    if (_origins == null || _origins!.isEmpty) {
      return Text(
        _origin == null ? '' : '${l10n.routeStartingFrom}: $_origin',
        style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700),
      );
    }
    // With a system suggestion only its short list is offered (the card + alternatives above); every other
    // starting point is one tap away on the map. Without one, the full list stays so the tourist can still choose.
    if (_suggestion?.status == SuggestionStatus.ok && _suggestion?.suggested != null) {
      return Align(
        alignment: Alignment.centerLeft,
        child: OutlinedButton.icon(
          onPressed: _openStartingPointMap,
          icon: Icon(Icons.map_rounded, size: 16.sp),
          label: Text('View on map', style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700)),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(l10n.routeStartingFrom,
            style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700)),
        SizedBox(height: 6.h),
        PickGrid<String>(
          items:       {..._origins!, ?_origin}.toList(),
          selected:    _origin,
          keyOf:       (o) => o,
          labelOf:     (o) => '$o ${_originTypes[o] ?? ''}',
          sheetTitle:  l10n.routeStartingFrom,
          mainAxisExtent: 112.h,
          onSelected:  (o) => _selectOrigin(o == _origin ? null : o),
          tileBuilder: (o, selected, onTap) => PickOriginTile(
            name:     o,
            type:     _originTypes[o],
            selected: selected,
            onTap:    onTap,
          ),
        ),
      ],
    );
  }

  // ── Section: travel date ───────────────────────────────────────────────────
  Widget _buildDate() {
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    final label = '${months[_travelDate.month - 1]} ${_travelDate.day}, ${_travelDate.year}';
    return _FormSection(
      icon: Icons.event_rounded,
      iconColor: AppColors.info,
      label: 'When are you traveling?',
      child: GestureDetector(
        onTap: _pickDate,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
          decoration: BoxDecoration(
            color: AppColors.backgroundStart,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(color: AppColors.divider),
          ),
          child: Row(
            children: [
              Icon(Icons.calendar_today_rounded, size: 16.sp, color: AppColors.textSecondary),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(label,
                    style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w600, color: AppColors.textPrimary)),
              ),
              Icon(Icons.keyboard_arrow_down_rounded, size: 18.sp, color: AppColors.textSecondary),
            ],
          ),
        ),
      ),
    );
  }

  // ── Proceed button (inline inside scroll content) ──────────────────────
  Widget _buildProceedButton(BuildContext context) {
    final enabled = _canProceed;
    final label = _mode == TransportMode.personal ? 'Start Navigation' : 'Find Best Route';
    return AnimatedOpacity(
      duration: const Duration(milliseconds: 250),
      opacity: enabled ? 1.0 : 0.45,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16.r),
          onTap: enabled ? _onProceed : null,
          child: Ink(
            padding: EdgeInsets.symmetric(vertical: 18.h),
            decoration: BoxDecoration(
              gradient: AppColors.primaryGradient,
              borderRadius: BorderRadius.circular(16.r),
              boxShadow: [
                BoxShadow(
                  color: AppColors.primary.withValues(alpha: 0.30),
                  blurRadius: 18,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  _mode == TransportMode.personal
                      ? Icons.navigation_rounded
                      : Icons.route_rounded,
                  color: Colors.white,
                  size: 20.sp,
                ),
                SizedBox(width: 10.w),
                Text(
                  label,
                  style: Theme.of(context).textTheme.labelLarge?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                        fontSize: 16.sp,
                      ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ── Private sub-widgets ───────────────────────────────────────────────────────

/// White rounded card wrapper for each form section with entry animation.
class _SectionCard extends StatelessWidget {
  const _SectionCard({required this.child, this.animIndex = 0});
  final Widget child;
  final int    animIndex;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: EdgeInsets.all(16.r),
      decoration: BoxDecoration(
        color: isDark ? DarkColors.card : Colors.white,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isDark ? 0.20 : 0.05),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
        border: isDark ? Border.all(color: DarkColors.border, width: 1) : null,
      ),
      child: child,
    )
        .animate(delay: (100 + animIndex * 60).ms)
        .fade(duration: 400.ms)
        .slideY(begin: 0.08, end: 0, curve: Curves.easeOutCubic);
  }
}

/// Icon + label row header inside a form section.
class _FormSection extends StatelessWidget {
  const _FormSection({
    required this.icon,
    required this.iconColor,
    required this.label,
    required this.child,
  });

  final IconData icon;
  final Color    iconColor;
  final String   label;
  final Widget   child;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Container(
              width: 32.r,
              height: 32.r,
              decoration: BoxDecoration(
                color: iconColor.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(9.r),
              ),
              child: Icon(icon, color: iconColor, size: 17.sp),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: Text(
                label,
                style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: isDark ? DarkColors.text : AppColors.textPrimary,
                    ),
              ),
            ),
          ],
        ),
        SizedBox(height: 12.h),
        child,
      ],
    );
  }
}

/// Segmented toggle button for Commute vs. Personal Transpo.
class _ModeButton extends StatelessWidget {
  const _ModeButton({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });
  final IconData     icon;
  final String       label;
  final bool         selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: EdgeInsets.symmetric(vertical: 12.h),
        decoration: BoxDecoration(
          color: selected ? AppColors.primary : AppColors.backgroundStart,
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(
            color: selected ? AppColors.primary : AppColors.divider,
          ),
        ),
        child: Column(
          children: [
            Icon(
              icon,
              size: 20.sp,
              color: selected ? Colors.white : AppColors.textSecondary,
            ),
            SizedBox(height: 4.h),
            Text(
              label,
              style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: selected ? Colors.white : AppColors.textSecondary,
                    fontWeight: FontWeight.w600,
                  ),
            ),
          ],
        ),
      ),
    );
  }
}
