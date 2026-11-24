import 'dart:async';
import 'dart:io' show Platform;
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show kDebugMode, kIsWeb, visibleForTesting;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderRepaintBoundary;
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
// Only used here for the plain LatLng value type still threaded through this screen's own
// route-geometry math (bearing, bounds-fitting) — the actual map rendering below is MapLibre,
// not Google Maps.
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:maplibre_gl/maplibre_gl.dart' as maplibre;
import 'package:geolocator/geolocator.dart';
import 'package:lottie/lottie.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/network/map_camera_utils.dart';
import '../../../core/network/map_style.dart';
import '../../../core/router/app_router.dart';
import '../../../core/saved/saved_destinations_notifier.dart';
import '../../../core/services/directions_service.dart';
import '../../../core/services/location_service.dart';
import '../../../core/services/offline_network.dart';
import '../../../core/services/personal_route_planner.dart';
import '../../../core/services/walking_route_planner.dart';
import '../../../widgets/getting_to_biliran_banner.dart';
import '../support/repositories/support_repository.dart';
import '../../../core/transitions/transport_mode.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../routes/services/offline_starting_point_suggester.dart';
import '../../../core/services/route_path_builder.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../data/models/destination_model.dart';
import '../../../data/transport/route_option.dart' show RouteOption;
import 'package:mobile_tourism_ai_app/core/preferences/trip_options.dart';
import 'package:mobile_tourism_ai_app/data/transport/journey.dart';
import 'package:mobile_tourism_ai_app/features/recommendations/services/recommendation_api_service.dart';
import 'package:mobile_tourism_ai_app/widgets/ride_steps_view.dart';
import 'package:mobile_tourism_ai_app/widgets/trip_options_bar.dart';
import 'package:mobile_tourism_ai_app/features/home/listing_tabs.dart';
import '../../../data/transport/transport_route.dart' show TransportType;
import '../../../widgets/login_required.dart';
import '../advisories/services/advisory_api_service.dart';
import '../destinations/repositories/destination_repository.dart';
import '../destinations/services/destination_api_service.dart';
import '../routes/services/route_api_service.dart';
import '../home/widgets/travel_advisory_section.dart' show TravelAdvisory;
import 'package:mobile_tourism_ai_app/core/widgets/app_toast.dart';


// ─────────────────────────────────────────────────────────────────────────────
// Data models
// ─────────────────────────────────────────────────────────────────────────────

/// What the map's filter dropdown (above the Locate button) narrows the view to. `all` means
/// "show everything" — every Go destination plus every Eat/Stay POI. Any other value hides
/// everything except that one listing type; Starting Points (terminals/ports/waiting sheds) stay
/// visible regardless — they're transit infrastructure, not a Go/Eat/Stay listing, so this filter
/// doesn't apply to them.
///
/// Deliberately NOT modeled as `_MapFilter?` with `null` meaning "all" — `PopupMenuButton`
/// internally treats a `null` selection result as "the menu was dismissed/canceled" and never
/// calls `onSelected` for it, which made an explicit "All" menu item (value: null) un-tappable.
enum _MapFilter {
  all,
  go,
  eat,
  stay,
  transport;

  String get label {
    switch (this) {
      case _MapFilter.all:       return 'All';
      case _MapFilter.go:        return 'Where to Go';
      case _MapFilter.eat:       return 'Where to Eat';
      case _MapFilter.stay:      return 'Where to Stay';
      case _MapFilter.transport: return 'Terminals & Ports';
    }
  }

  IconData get icon {
    switch (this) {
      case _MapFilter.all:       return Icons.layers_rounded;
      case _MapFilter.go:        return Icons.explore_rounded;
      case _MapFilter.eat:       return Icons.restaurant_rounded;
      case _MapFilter.stay:      return Icons.hotel_rounded;
      case _MapFilter.transport: return Icons.directions_bus_rounded;
    }
  }
}

enum _SpotCategory {
  beach,
  waterfall,
  island,
  mountain,
  culture,
  pools,
  highlandViews,
  hotSprings,
  hiking,
  // Where to Eat / Where to Stay — share this enum (and `_buildCustomMarker`) with the Go
  // categories above purely for marker-icon reuse; they're not "Go" spot categories.
  eat,
  stay,
  // Starting points (terminals/ports/waiting sheds) — also piggybacking on this enum for the
  // same reason: one marker-builder, one color/icon lookup, for every pin kind on this map.
  mainTerminal,
  subTerminal,
  waitingShed,
  port;

  String get label {
    switch (this) {
      case _SpotCategory.beach:         return 'Beach';
      case _SpotCategory.waterfall:     return 'Waterfall';
      case _SpotCategory.island:        return 'Island';
      case _SpotCategory.mountain:      return 'Mountain';
      case _SpotCategory.culture:       return 'Culture';
      case _SpotCategory.pools:         return 'Pools';
      case _SpotCategory.highlandViews: return 'Highland Views';
      case _SpotCategory.hotSprings:    return 'Hot Springs';
      case _SpotCategory.hiking:        return 'Hiking';
      case _SpotCategory.eat:           return 'Where to Eat';
      case _SpotCategory.stay:          return 'Where to Stay';
      case _SpotCategory.mainTerminal:  return 'Main Terminal';
      case _SpotCategory.subTerminal:   return 'Sub Terminal';
      case _SpotCategory.waitingShed:   return 'Waiting Shed';
      case _SpotCategory.port:          return 'Port';
    }
  }

  Color get color {
    switch (this) {
      case _SpotCategory.beach:         return const Color(0xFF3B82F6); // ocean blue
      case _SpotCategory.waterfall:     return const Color(0xFF06B6D4); // cyan
      case _SpotCategory.island:        return const Color(0xFF0D9488); // teal
      case _SpotCategory.mountain:      return const Color(0xFF10B981); // green
      case _SpotCategory.culture:       return const Color(0xFFF97316); // orange
      case _SpotCategory.pools:         return const Color(0xFF06B6D4); // cyan
      case _SpotCategory.highlandViews: return const Color(0xFF10B981); // green
      case _SpotCategory.hotSprings:    return const Color(0xFFEF4444); // red
      case _SpotCategory.hiking:        return const Color(0xFF84CC16); // lime
      case _SpotCategory.eat:           return const Color(0xFFFB923C); // orange
      case _SpotCategory.stay:          return const Color(0xFF8B5CF6); // violet
      case _SpotCategory.mainTerminal:  return const Color(0xFF1458D4); // royal blue
      case _SpotCategory.subTerminal:   return const Color(0xFF16A34A); // green
      case _SpotCategory.waitingShed:   return const Color(0xFFF59E0B); // amber
      case _SpotCategory.port:          return const Color(0xFF64748B); // slate
    }
  }

  IconData get icon {
    switch (this) {
      case _SpotCategory.beach:         return Icons.beach_access_rounded;
      case _SpotCategory.waterfall:     return Icons.water_rounded;
      case _SpotCategory.island:        return Icons.holiday_village_rounded;
      case _SpotCategory.mountain:      return Icons.terrain_rounded;
      case _SpotCategory.culture:       return Icons.museum_rounded;
      case _SpotCategory.pools:         return Icons.pool_rounded;
      case _SpotCategory.highlandViews: return Icons.landscape_rounded;
      case _SpotCategory.hotSprings:    return Icons.hot_tub_rounded;
      case _SpotCategory.hiking:        return Icons.hiking_rounded;
      case _SpotCategory.eat:           return Icons.restaurant_rounded;
      case _SpotCategory.stay:          return Icons.hotel_rounded;
      case _SpotCategory.mainTerminal:  return Icons.directions_bus_rounded;
      case _SpotCategory.subTerminal:   return Icons.two_wheeler_rounded;
      case _SpotCategory.waitingShed:   return Icons.holiday_village_outlined;
      case _SpotCategory.port:          return Icons.directions_boat_rounded;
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
    this.isTransport = false,
    this.listingType = 'Go',
    this.relatedIds = const [],
  });

  /// 'Go', 'Eat' or 'Stay'.
  final String         listingType;

  /// Backend ids of the same place's other listings ("Same place as…"): one pin on the map, chips on its card.
  final List<String>   relatedIds;

  /// True for terminals/ports/waiting sheds — they get the compact card (name, type, Preview on
  /// Map) instead of the full destination card.
  final bool           isTransport;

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

/// A lightweight map pin that isn't a full `_Destination` — Where-to-Eat/Where-to-Stay listings
/// and Starting Points (terminals/ports/waiting sheds). These skip the itinerary/booking pipeline
/// entirely (fare, sea-crossing, "plan a trip" — none of that applies to a restaurant visit or a
/// terminal pin); tapping one just shows a small info sheet via `_PoiInfoSheet`.
class _PointOfInterest {
  const _PointOfInterest({
    required this.id,
    required this.name,
    required this.subtitle,
    required this.municipality,
    required this.position,
    required this.category,
    this.imageAsset,
  });

  final String id;
  final String name;
  final String subtitle; // e.g. "Restaurant" / "Where to Eat" / "Main Terminal"
  final String municipality;
  final LatLng position;
  final _SpotCategory category;
  // Only set for Eat/Stay entries (a real destination's own cover photo) — Starting Points
  // (terminals/ports/waiting sheds) have no photo and stay plain icon pins, same as before.
  final String? imageAsset;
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
  });
  final String       id;
  final List<LatLng> points;
  final Color        color;
  final double       width;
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
/// One drawn stretch of the route, as on-device tests see it.
@visibleForTesting
class DrawnRouteSegment {
  const DrawnRouteSegment({required this.type, required this.approximate, required this.points});

  /// road, sea, walk, pakyaw or approach.
  final String type;

  /// Drawn dashed as not verified on the ground.
  final bool approximate;
  final List<LatLng> points;
}

/// On-device test hook (integration_test). Created only in debug builds — never in release — and only drives the
/// screen through its real handlers: the Commute/Personal switch, the pin tap and the "Show route" button.
@visibleForTesting
class MapRoutesTestHook {
  MapRoutesTestHook._(this._state);
  final _MapPreviewScreenState _state;

  bool get mapReady => _state._mapReady;
  bool get hasPosition => _state._userPosition != null;
  bool get drawing => _state._routeDrawingInProgress;
  bool get routeDrawn => _state._routeDrawnForSelection;

  /// How the drawn route was chosen (stored route id and label, network path, port route…), for the report.
  String? get routeSource => _state._debugRouteSource;

  /// Ids of every destination and Eat/Stay listing the map can select.
  Set<String> get selectableIds => {
        ..._state._activeDestinations.map((d) => d.id),
        ..._state._listingDestinations.values.map((d) => d.id),
      };

  /// The route on screen, or null when none is drawn.
  List<DrawnRouteSegment>? get route {
    final plan = _state._activePlan;
    if (plan == null || !_state._routeDrawnForSelection) return null;
    return [
      for (final g in plan.segs)
        DrawnRouteSegment(
          type: g.kind.name,
          approximate: g.unverified,
          points: plan.points.sublist(g.start, g.end + 1),
        ),
    ];
  }

  /// Selects destination [id] in [mode] and shows its route, exactly as a tourist would.
  Future<bool> select(String id, TransportMode mode) async {
    final s = _state;
    _Destination? dest;
    for (final d in [...s._activeDestinations, ...s._listingDestinations.values]) {
      if (d.id == id) {
        dest = d;
        break;
      }
    }
    if (dest == null || !s.mounted) return false;
    if (s._selectedDestination != null) s._clearSelection();
    if (s._mapMode != mode) await s._setMapMode(mode); // the card's Commute | Personal switch
    await s._selectDestination(dest); // the pin tap
    if (!s.mounted) return false;
    if (!s._routeDrawnForSelection) await s._drawRouteForSelected(); // the "Show route" button
    return true;
  }

  /// Only the pin tap: opens [id]'s card (fare, "See steps") without drawing the route. The camera first moves to
  /// the pin, as a tourist can only tap a pin they see (the card stays hidden while its pin is off screen, B-37).
  Future<bool> openCard(String id) async {
    final s = _state;
    final dest = [...s._activeDestinations, ...s._listingDestinations.values].where((d) => d.id == id).firstOrNull;
    if (dest == null || !s.mounted) return false;
    await s._flyTo(target: dest.position, zoom: 12.5);
    if (!s.mounted) return false;
    // As the map's own tap handler does: select straight away (no clear first).
    await s._selectDestination(dest);
    return s.mounted;
  }

  void clear() {
    if (_state.mounted && _state._selectedDestination != null) _state._clearSelection();
  }

  /// The selected destination's id, or null.
  String? get selectedId => _state._selectedDestination?.id;

  /// The Go / Eat / Stay chips the selected card shows (empty for a place listed once).
  List<String> get linkedChips {
    final sel = _state._selectedDestination;
    if (sel == null) return const [];
    final linked = _state._linkedOf(sel);
    return linked.length < 2 ? const [] : [for (final d in linked) d.listingType];
  }

  /// How many pins are drawn for places named [name] under the current filter (Go pins + Eat/Stay pins).
  int pinsNamed(String name) {
    final s = _state;
    final n = name.trim().toLowerCase();
    final goVisible = s._tabVisible('Go');
    final go = goVisible ? s._activeDestinations.where((d) => d.name.trim().toLowerCase() == n).length : 0;
    final pois = s._pointsOfInterest.where((p) => p.name.trim().toLowerCase() == n && s._poiPassesFilter(p)).length;
    return go + pois;
  }

  /// The selected place's id.
  String? get selectedListingType => _state._selectedDestination?.listingType;

  /// The card's state in one line, for test reports.
  String get cardState => 'selected=${_state._selectedDestination?.name} visible=${_state._destinationCardVisible} '
      'pinOffScreen=${_state._pinOffScreen} anchor=${_state._cardAnchor}';

  /// The destination card is on screen.
  bool get cardVisible =>
      _state._selectedDestination != null && _state._destinationCardVisible && !_state._pinOffScreen;

  /// Moves the camera far from Biliran's routes (the map's own camera move, like a tourist swiping away).
  Future<void> panAway() => _state._flyTo(target: const LatLng(11.80, 124.55), zoom: 13);

  /// Whether the visible map area contains the drawn route's first and last points.
  Future<bool> showsWholeRoute() async {
    final map = _state._mapController;
    final plan = _state._activePlan;
    if (map == null || plan == null || plan.points.isEmpty) return false;
    final r = await map.getVisibleRegion();
    bool inView(LatLng p) =>
        p.latitude >= r.southwest.latitude && p.latitude <= r.northeast.latitude &&
        p.longitude >= r.southwest.longitude && p.longitude <= r.northeast.longitude;
    return inView(plan.points.first) && inView(plan.points.last);
  }
}

class MapPreviewScreen extends StatefulWidget {
  const MapPreviewScreen({super.key, this.navClearance = 0, this.initialDestinationId});
  final double navClearance;

  /// Set while the map is open, in debug builds only (see [MapRoutesTestHook]).
  @visibleForTesting
  static MapRoutesTestHook? debugHook;

  /// When set, the matching destination is auto-selected the first time it appears in the loaded
  /// destination list — the same effect as the tourist tapping its marker, including the real
  /// OSRM driving route + flythrough. Used by Personal Transpo (PlanTripScreen) to jump straight
  /// into navigation for a destination chosen before the map even loaded, instead of requiring a
  /// manual tap once here.
  final String? initialDestinationId;

  @override
  State<MapPreviewScreen> createState() => _MapPreviewScreenState();
}

class _MapPreviewScreenState extends State<MapPreviewScreen>
    with TickerProviderStateMixin {

  maplibre.MapLibreMapController? _mapController;

  // Unlike Mapbox's separate `PointAnnotationManager` instances (one per logical group), MapLibre
  // keeps a single symbol manager per controller — `clearSymbols()`/`addSymbol()` act on ALL
  // symbols map-wide. To keep Eat/Stay/Starting-Point pins from being wiped every time a
  // Go-destination is selected (`_syncMarkers`/`_runMapAnimations` redraw those), this screen now
  // tracks each group's own symbols explicitly and removes only that group's list.
  final List<maplibre.Symbol> _destinationSymbols = [];
  int _markerSyncToken = 0; // see _syncMarkers
  final List<maplibre.Symbol> _poiSymbols = [];
  List<_PointOfInterest> _pointsOfInterest = [];
  // Eat/Stay listings as full destinations, keyed by their POI id — tapping their pin opens the
  // same floating card as a Go destination (`_selectDestination`).
  final Map<String, _Destination> _listingDestinations = {};
  // Raw starting-point list (name + coords) — kept alongside `_pointsOfInterest` so
  // `_drawRouteToDestination` can resolve a Route step's `fromName`/`toName` to real
  // coordinates without a second network round-trip.
  List<NearestStartingPointResult> _startingPoints = [];
  bool _poiDrawn = false;

  // Map filter (the dropdown above the Locate button) — null shows everything; a value narrows
  // the map to just that one listing type. See `_MapFilter`'s doc comment.
  _MapFilter _mapFilter = _MapFilter.all;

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
  maplibre.Symbol? _userAnnotation;
  static const _userMarkerIconId = 'user_location_icon';

  // Dynamic REST API destinations state (from TouristDestinationRepository / MongoDB)
  List<_Destination> _activeDestinations = [];

  // Selected destination (null = none)
  _Destination?     _selectedDestination;
  TransitionPayload? _pendingRoutePayload;

  // True once the card for `_selectedDestination` is ready to show. The route draw/flythrough is
  // no longer forced on every tap (see `_selectDestination`'s doc comment) — the card now appears
  // as soon as its screen anchor resolves, independent of whether a route is ever drawn.
  bool _destinationCardVisible = false;

  /// The selected pin is outside the screen: the card is hidden, but the selection and its route stay (B-37).
  bool _pinOffScreen = false;

  // Route-preview state for the selected destination — drawing the animated polyline + cinematic
  // flythrough (`_drawRouteToDestination`) is comparatively slow (a route fetch plus ~1.2s of
  // frame-by-frame reveal), so it's no longer run automatically on every marker tap. The tourist
  // opts into it from the card ("Show Route on Map"); these flags track that per-selection state.
  bool _routeDrawnForSelection    = false;
  bool _routeDrawingInProgress    = false;

  /// How the drawn route was chosen; read only by [MapRoutesTestHook].
  String? _debugRouteSource;

  // Screen-space position of the selected destination's marker (via `pixelForCoordinate`), used to
  // float the card directly above the actual pin — like a map callout. Kept live: refreshed on
  // every `onCameraChangeListener` tick (see `_refreshCardAnchor`) so it tracks the marker through
  // pan/zoom/rotate/tilt instead of freezing at wherever the marker was when first selected.
  Offset? _cardAnchor;
  // Guards against an older in-flight `pixelForCoordinate` call overwriting a newer one — these
  // fire rapid-fire during a drag/pinch gesture and don't resolve in strict order.
  int _cardAnchorToken = 0;

  // Current per-destination route points
  List<LatLng> _currentRoutePoints = [];
  // Just the sea-leg sub-slice of `_currentRoutePoints` (empty for a land-only route) — kept
  // separately so the dash-dot `LineLayer` can be re-added with the right points after a style
  // swap, instead of the whole land+sea route or none at all.
  List<List<LatLng>> _currentSeaLines = [];

  /// The dashed approach line currently drawn (see `_updateApproachLine`), kept for style reloads.
  List<List<LatLng>> _currentApproachLines = [];

  /// How the tourist chose to begin the trip (null = the automatic choice: the roadside when the starting
  /// point would be a detour, else the starting point), the plan on the map, and the "wait here" pin.
  BoardingKind? _boardingChoice;
  RoutePlan? _activePlan;

  /// How the tourist travels on the map: Commute draws the public-transport chain (starting point, main road,
  /// junction, spur); Personal drives the real streets from where they are, then walks the last stretch.
  /// Opened through "Personal transport" it is Personal; otherwise the last choice is remembered.
  TransportMode _mapMode = TransportMode.commute;
  PersonalRoute? _personalRoute;

  /// Commute, destination closer than the nearest terminal and within the walking range: the walk straight there
  /// (null when the transit chain is drawn instead).
  WalkingRoute? _walkingRoute;

  /// Set while the tourist is outside Biliran: the starting point (Biliran side) the drawn trip begins at, after
  /// they arrive. Null when the route starts at their own position.
  String? _afterArrivalAt;

  /// Where a journey into Biliran ends: the first published guide that names an arrival starting point (the
  /// phone keeps a copy, so this works offline). Null when no guide names one: nothing is assumed.
  Future<String?> _gatewayArrival() async {
    try {
      final loaded = await SupportRepository().gateways();
      for (final g in loaded.data) {
        if (g.arrivalStartingPoint.trim().isNotEmpty) return g.arrivalStartingPoint.trim();
      }
    } catch (_) {
      // no guide available
    }
    return null;
  }

  /// The starting-point pins in range of the commuter, for the Map's pin filter (null = show all).
  Set<String>? _stopsInRange;
  static const _mapModeKey = 'biliroute_map_mode';
  LatLng? _boardingPoint;
  maplibre.Circle? _boardingCircle;

  // Throttling state for `_reanchorRouteToUser` — the route line re-draws as the tourist's GPS
  // moves, but not on every single position tick (too many Directions API calls, too choppy).
  LatLng?   _lastRouteAnchorPosition;
  DateTime? _lastRouteAnchorTime;
  bool      _reanchoringRoute = false;
  static const _reanchorMinDistanceMeters = 25.0;
  static const _reanchorMinInterval       = Duration(seconds: 6);

  // F11 step 5 — "download the route as an image" (Personal Transpo only). Captured via
  // `RepaintBoundary` (see `_downloadRouteImage`) instead of a server-rendered static-map API,
  // which neither OSRM nor MapLibre provide for free.
  bool _downloadingRouteImage = false;
  final GlobalKey _mapCaptureKey = GlobalKey();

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
  // MapLibre has no `styleSourceExists`/`styleLayerExists` query API (unlike Mapbox) — tracked
  // locally instead, same pattern as `_registeredStyleImages`. Reset to false after a style swap
  // (`_onToggleHybridMode`), since that clears every custom source/layer natively.
  bool _seamarkLayerAdded = false;
  bool _seaRouteSourceAdded = false;
  bool _seaRouteLayerAdded = false;

  // Quick action active states
  bool _locateActive  = false;
  bool _routesActive  = false;  // starts clean (no full overview route)

  // Auto-select guard for `widget.initialDestinationId` (Personal Transpo deep-link) — fires once,
  // the first time the matching destination appears in the loaded list.
  bool _initialSelectionDone = false;

  // Animation controllers
  late final AnimationController _panelController;
  late final AnimationController _pulseController;     // marker pulse + sea glow
  late final AnimationController _waveController;      // sea wave shimmer

  static final _initialCamera = maplibre.CameraPosition(
    target:  maplibre.LatLng(11.5900, 124.3400),
    zoom:    11.2,
    tilt:    40.0,
    bearing: 10.0,
  );

  // MapLibre's `addImage` (unlike Mapbox's `addImage(id, scale, image)`) has no pixel-ratio
  // parameter — a raw bitmap renders 1 image-pixel = 1 DEVICE pixel, not 1 logical pixel, so on
  // a high-density phone a plain `iconSize: 1.0` symbol looks shrunk by roughly the screen's own
  // pixel ratio. Multiplying every custom-bitmap marker's `iconSize` by this restores the
  // original on-screen size regardless of device density.
  double _iconPixelRatio = 1.0;

  @override
  void initState() {
    super.initState();
    if (kDebugMode) MapPreviewScreen.debugHook = MapRoutesTestHook._(this);
    _iconPixelRatio = WidgetsBinding.instance.platformDispatcher.views.first.devicePixelRatio;
    _loadMapMode();

    _panelController = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 380),
    );

    _pulseController = AnimationController(
      vsync:    this,
      duration: const Duration(milliseconds: 1800),
    )..repeat(reverse: true);

    // Drive sea glow alpha from pulse controller
    _pulseController.addListener(_onPulse);

    _waveController = AnimationController(
      vsync:    this,
      duration: const Duration(seconds: 3),
    )..repeat();

    // Check & request phone location on init
    _initUserLocation();
    _fetchPointsOfInterest();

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
      _refreshStopRange();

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
        _refreshStopRange();
        _reanchorRouteToUser(position);
      },
      onError: (_) {},
    );
  }

  /// Quietly re-draws the currently selected destination's route from the tourist's NEW GPS
  /// position — no cinematic reveal/flythrough/camera move, just the line itself, so it keeps
  /// following as they walk/ride instead of staying frozen at wherever they were when they first
  /// tapped the destination. Throttled by distance (skip GPS jitter under
  /// `_reanchorMinDistanceMeters`) and time (skip redrawing faster than `_reanchorMinInterval` —
  /// each redraw can involve a real Directions API call), and guards against overlapping calls.
  Future<void> _reanchorRouteToUser(Position position) async {
    final dest = _selectedDestination;
    if (dest == null || _reanchoringRoute) return;

    final newPt = LatLng(position.latitude, position.longitude);
    final last = _lastRouteAnchorPosition;
    if (last != null) {
      final moved = _haversineMeters(last.latitude, last.longitude, newPt.latitude, newPt.longitude);
      if (moved < _reanchorMinDistanceMeters) return;
    }
    final lastTime = _lastRouteAnchorTime;
    if (lastTime != null && DateTime.now().difference(lastTime) < _reanchorMinInterval) return;

    _reanchoringRoute = true;
    try {
      final plan = await _computeRouteToDestination(dest, newPt);
      // Bail if the screen's gone, or the selection changed while this was in flight — never
      // overwrite a newer selection's route with a stale one.
      if (!mounted || plan == null || _selectedDestination != dest) return;

      _lastRouteAnchorPosition = newPt;
      _lastRouteAnchorTime     = DateTime.now();

      final seaLines = await _applyRoutePolylines(plan);
      if (!mounted) return;

      setState(() {
        _activePlan         = plan;
        _currentRoutePoints = List.from(plan.points);
        _currentSeaLines    = seaLines;
      });
      await _updateBoardingPin(plan.boarding == BoardingKind.roadside ? plan.boardingPoint : null);
    } catch (e, st) {
      debugPrint('[Map] _reanchorRouteToUser failed: $e\n$st');
    } finally {
      _reanchoringRoute = false;
    }
  }

  /// Loads Where-to-Eat, Where-to-Stay destinations and active Starting Points for the map's POI
  /// layer. Deliberately bypasses `TouristDestinationRepository` (shared with Home/Categories,
  /// which must stay Go-only by default — see `destination.controller.js`'s `listingType || 'Go'`
  /// fallback) and fetches directly instead. Failures here are swallowed: a map with no POI pins
  /// is a degraded experience, not a broken one, and the Go-destination pins this screen exists
  /// for still work regardless.
  Future<void> _fetchPointsOfInterest() async {
    final poi = <_PointOfInterest>[];
    try {
      final apiService = DestinationApiService();
      final results = await Future.wait([
        apiService.getPublishedDestinations(listingType: 'Eat'),
        apiService.getPublishedDestinations(listingType: 'Stay'),
      ]);
      for (final item in results[0]) {
        _listingDestinations['eat_${item.id}'] = _destinationFromItem(item, category: _SpotCategory.eat);
        poi.add(_PointOfInterest(
          id: 'eat_${item.id}',
          name: item.title,
          subtitle: '${item.category} · Where to Eat',
          municipality: item.municipality,
          position: LatLng(item.lat, item.lng),
          category: _SpotCategory.eat,
          imageAsset: item.imageAsset,
        ));
      }
      for (final item in results[1]) {
        _listingDestinations['stay_${item.id}'] = _destinationFromItem(item, category: _SpotCategory.stay);
        poi.add(_PointOfInterest(
          id: 'stay_${item.id}',
          name: item.title,
          subtitle: '${item.category} · Where to Stay',
          municipality: item.municipality,
          position: LatLng(item.lat, item.lng),
          category: _SpotCategory.stay,
          imageAsset: item.imageAsset,
        ));
      }
    } catch (e, st) {
      debugPrint('[Map] _fetchPointsOfInterest (Eat/Stay) failed: $e\n$st');
    }

    try {
      final points = await RouteApiService().getAllActiveStartingPointsWithCoords();
      _startingPoints = points;
      for (final p in points) {
        if (p.latitude == null || p.longitude == null) continue;
        _listingDestinations['sp_${p.name}'] = _Destination(
          id: 'sp_${p.name}',
          name: p.name,
          tagline: '${p.type ?? 'Starting Point'} · ${p.municipality}',
          description: '',
          position: LatLng(p.latitude!, p.longitude!),
          category: _parseStartingPointCategory(p.type),
          fare: '',
          duration: '',
          providers: 0,
          advisoryLevel: 0,
          isTransport: true,
        );
        poi.add(_PointOfInterest(
          id: 'sp_${p.name}',
          name: p.name,
          subtitle: p.type ?? 'Starting Point',
          municipality: p.municipality,
          position: LatLng(p.latitude!, p.longitude!),
          category: _parseStartingPointCategory(p.type),
        ));
      }
    } catch (e, st) {
      debugPrint('[Map] _fetchPointsOfInterest (Starting Points) failed: $e\n$st');
    }

    if (!mounted) return;
    _pointsOfInterest = poi;
    await _drawPointsOfInterest();
  }

  static _SpotCategory _parseStartingPointCategory(String? type) {
    switch (type) {
      case 'Main Terminal': return _SpotCategory.mainTerminal;
      case 'Sub Terminal':  return _SpotCategory.subTerminal;
      case 'Port':          return _SpotCategory.port;
      case 'Waiting Shed':
      default:              return _SpotCategory.waitingShed;
    }
  }

  /// Draws `_pointsOfInterest` onto `_poiPointManager` once (not staged/animated like the Go
  /// destination pins, and not re-drawn on every selection change the way `_syncMarkers` is).
  /// Safe to call before the map/manager is ready or before the fetch has completed — it's a
  /// no-op until both are true, and `_onMapCreated`/`_fetchPointsOfInterest` each call it once
  /// their own half becomes ready, covering either arrival order.
  Future<void> _drawPointsOfInterest() async {
    final map = _mapController;
    if (map == null || _pointsOfInterest.isEmpty || _poiDrawn) return;
    _poiDrawn = true;
    await _redrawPoiMarkers();
  }

  /// True when [poi] should currently be shown on the map, per the Go/Eat/Stay filter dropdown
  /// (`_mapFilter`). Starting Points (terminals/ports/waiting sheds) aren't a Go/Eat/Stay listing
  /// type, so they only show under "All" and are hidden when a specific Go/Eat/Stay filter is chosen.
  bool _poiPassesFilter(_PointOfInterest poi) {
    // Commuters only see the terminals, sheds and ports in range of where they are (admin: map starting-point
    // radius; the nearest one is always kept). No GPS yet, or Personal transport: no range applies here.
    if (_isTerminalCategory(poi.category) && _mapMode == TransportMode.commute) {
      final inRange = _stopsInRange;
      if (inRange != null && !inRange.contains(poi.name.trim().toLowerCase())) return false;
    }
    final listing = _listingDestinations[poi.id];
    if (listing != null && _drawnByLinkedListing(listing)) return false;
    switch (poi.category) {
      case _SpotCategory.eat:
        return _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.eat;
      case _SpotCategory.stay:
        return _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.stay;
      default:
        return _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.transport;
    }
  }

  /// True for Starting Points (terminals/ports/waiting sheds) — the only pins that stay
  /// plain icon-only (no photo), same as before. Every Go/Eat/Stay listing now gets its own real
  /// photo marker, matching how Go destinations already looked.
  static bool _isTerminalCategory(_SpotCategory cat) =>
      cat == _SpotCategory.mainTerminal ||
      cat == _SpotCategory.subTerminal ||
      cat == _SpotCategory.waitingShed ||
      cat == _SpotCategory.port;

  /// Clears and redraws every POI symbol per the current `_mapFilter` — called on initial load
  /// (`_drawPointsOfInterest`), after a filter change (`_applyMapFilter`), and after a hybrid-mode
  /// style swap (which wipes every custom annotation).
  /// While a route is drawn (or being drawn) for the selected destination, every other pin is hidden so none
  /// covers the line: only the selected place, the starting point the route uses, and the tourist stay.
  bool get _routeFocus => _selectedDestination != null && (_routeDrawnForSelection || _routeDrawingInProgress);

  bool _keepPoiInFocus(_PointOfInterest poi) {
    final sel = _selectedDestination;
    if (sel == null) return false;
    final listing = _listingDestinations[poi.id];
    if (listing != null && (identical(listing, sel) || listing.id == sel.id)) return true;
    final plan = _activePlan;
    if (plan == null) return false;
    final name = poi.name.trim().toLowerCase();
    return [plan.approachTo, plan.startingPointName, plan.boardingPlace]
        .any((n) => n != null && n.trim().toLowerCase() == name);
  }

  /// Hides or brings back the other pins when the route focus changes.
  Future<void> _applyRouteFocus() async {
    await _syncMarkers();
    await _redrawPoiMarkers();
  }

  Future<void> _redrawPoiMarkers() async {
    final map = _mapController;
    if (map == null) return;
    try {
      await map.removeSymbols(_poiSymbols);
      _poiSymbols.clear();
      final focus = _routeFocus;
      for (final poi in _pointsOfInterest) {
        if (!_poiPassesFilter(poi)) continue;
        if (focus && !_keepPoiInFocus(poi)) continue;
        // Eat/Stay get their own real photo (same look as Go destinations); terminals/ports/
        // waiting sheds stay plain icon pins — one shared icon per category is enough for those
        // since they have no per-item photo anyway.
        final isTerminal = _isTerminalCategory(poi.category);
        final photo = isTerminal ? null : await _loadMarkerPhoto(poi.imageAsset);
        final iconBytes = await _buildCustomMarker(poi.category, photo: photo);
        final iconId = await _registerIcon(isTerminal ? 'poi_${poi.category.name}' : 'poi_${poi.id}', iconBytes);
        final symbol = await map.addSymbol(maplibre.SymbolOptions(
          geometry: maplibre.LatLng(poi.position.latitude, poi.position.longitude),
          iconImage: iconId,
          iconAnchor: 'bottom',
          iconSize: 0.75 * _iconPixelRatio, // smaller than Go-destination pins, so extra points stay legible
          zIndex: -1, // below Go destination pins when they overlap
        ));
        _poiSymbols.add(symbol);
      }
    } catch (e, st) {
      debugPrint('[Map] _redrawPoiMarkers failed: $e\n$st');
    }
  }

  /// Applies a new map filter (from the dropdown above the Locate button) — redraws both the
  /// Go-destination markers and the POI markers to match.
  Future<void> _applyMapFilter(_MapFilter filter) async {
    if (_mapFilter == filter) return;
    HapticFeedback.selectionClick();
    setState(() => _mapFilter = filter);
    await _syncMarkers();
    await _redrawPoiMarkers();
  }

  /// Moves the dedicated user-location annotation in place. Deliberately does NOT touch
  /// `_markers`/`_syncMarkers()` — see the `_userAnnotation` field comment for why.
  Future<void> _updateUserMarker(Position position) async {
    final icon = _userLocationIcon;
    final map = _mapController;
    if (icon == null || map == null) return;
    try {
      final iconId = await _registerIcon(_userMarkerIconId, icon);
      final point = maplibre.LatLng(position.latitude, position.longitude);
      final existing = _userAnnotation;
      if (existing == null) {
        _userAnnotation = await map.addSymbol(maplibre.SymbolOptions(
          geometry: point,
          iconImage: iconId,
          iconAnchor: 'center',
          iconSize: _iconPixelRatio,
          zIndex: 10,
        ));
      } else {
        await map.updateSymbol(existing, maplibre.SymbolOptions(geometry: point));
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

  static _Destination _destinationFromItem(DestinationItem item, {_SpotCategory? category}) {
    return _Destination(
      id: item.id,
      name: item.title,
      tagline: '${item.category} · ${item.municipality}',
      description: item.description,
      position: LatLng(item.lat, item.lng),
      category: category ?? _parseSpotCategory(item.category),
      fare: item.estimatedFare > 0 ? '≈ ${peso(item.estimatedFare.toDouble())} (est.)' : 'Fare not yet available',
      duration: item.travelTime.isNotEmpty ? item.travelTime : '—',
      providers: 3,
      advisoryLevel: 0,
      isHiddenGem: !item.isFieldVerified,
      imageAsset: item.imageAsset,
      backendId: item.backendId,
      listingType: item.listingType,
      relatedIds: item.relatedListingIds,
    );
  }

  static const _tabOrder = ['Go', 'Eat', 'Stay'];

  /// Whether pins of [type] are shown under the current map filter.
  bool _tabVisible(String type) => switch (type) {
        'Eat' => _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.eat,
        'Stay' => _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.stay,
        _ => _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.go,
      };

  /// Every Go / Eat / Stay place on the map by backend id.
  Map<String, _Destination> get _placesByBackendId => {
        for (final d in [..._activeDestinations, ..._listingDestinations.values])
          if (d.backendId != null) d.backendId!: d,
      };

  /// The same place's listings (itself included) in tab order: Go, Eat, Stay.
  List<_Destination> _linkedOf(_Destination d) {
    if (d.relatedIds.isEmpty) return [d];
    final byId = _placesByBackendId;
    final all = [d, for (final id in d.relatedIds) ?byId[id]];
    all.sort((a, b) => _tabOrder.indexOf(a.listingType).compareTo(_tabOrder.indexOf(b.listingType)));
    return all;
  }

  /// One pin per place: a listing is not drawn when a linked listing of an earlier tab is shown (Mondelo's is one
  /// Go pin; with only "Where to Eat" on, its Eat listing has the pin).
  bool _drawnByLinkedListing(_Destination d) {
    if (d.relatedIds.isEmpty) return false;
    final mine = _tabOrder.indexOf(d.listingType);
    final byId = _placesByBackendId;
    return d.relatedIds.any((id) {
      final other = byId[id];
      return other != null && _tabOrder.indexOf(other.listingType) < mine && _tabVisible(other.listingType);
    });
  }

  static _SpotCategory _parseSpotCategory(String catStr) {
    switch (catStr.toLowerCase()) {
      case 'beach':
        return _SpotCategory.beach;
      case 'waterfall':
      case 'waterfalls':
      case 'falls':
        return _SpotCategory.waterfall;
      case 'island':
      case 'islands':
        return _SpotCategory.island;
      case 'pools':
      case 'pool':
        return _SpotCategory.pools;
      case 'highland views':
      case 'highland view':
      case 'mountain':
      case 'forest':
        return _SpotCategory.highlandViews;
      case 'hot springs':
      case 'hot spring':
        return _SpotCategory.hotSprings;
      case 'hiking':
        return _SpotCategory.hiking;
      case 'culture':
      case 'historical':
      default:
        return _SpotCategory.culture;
    }
  }

  /// Sea-glow pulse. Never touches a screen that is going away.
  void _onPulse() {
    if (!mounted || _currentRoutePoints.isEmpty) return;
    setState(() => _seaGlowAlpha = _pulseController.value);
  }

  @override
  void dispose() {
    if (kDebugMode && MapPreviewScreen.debugHook?._state == this) MapPreviewScreen.debugHook = null;
    // Everything that can call setState stops first: the animations and the GPS stream.
    _pulseController
      ..removeListener(_onPulse)
      ..dispose();
    _waveController.dispose();
    _panelController.dispose();
    _positionStreamSub?.cancel();
    _positionStreamSub = null;
    // The MapLibreMap widget owns its controller and disposes it when it is removed; disposing it here as well threw
    // "used after being disposed" and cut this method short (B-36). Only the reference is dropped.
    _mapController = null;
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

  void _onMapCreated(maplibre.MapLibreMapController c) {
    _mapController = c;
  }

  /// Runs once the style has actually finished loading — MapLibre only allows adding
  /// annotations/sources/layers after this point (unlike Mapbox, where `_onMapCreated` itself was
  /// soon enough). Also re-run after every hybrid-mode style swap (`_onToggleHybridMode`), since a
  /// style change wipes every custom source/layer/annotation, same as marker style images.
  /// MapLibre hides any symbol that collides with an already-placed one by default — and
  /// lower `zIndex` places FIRST, so a nearby Waiting Shed pin (zIndex -1) was winning the
  /// collision and hiding a destination's photo pin (e.g. Canaan Hills, 313 m from the "Uson"
  /// shed). Marker overlap is intentional on this map, so turn collision hiding off; draw order
  /// (higher `zIndex` on top) then puts destinations above POIs as designed.
  Future<void> _allowSymbolOverlap() async {
    final c = _mapController;
    if (c == null) return;
    try {
      await c.setSymbolIconAllowOverlap(true);
      await c.setSymbolIconIgnorePlacement(true);
    } catch (e) {
      debugPrint('[Map] _allowSymbolOverlap failed: $e');
    }
  }

  Future<void> _onStyleLoaded() async {
    final c = _mapController;
    if (c == null) return;
    await _allowSymbolOverlap();
    await c.animateCamera(maplibre.CameraUpdate.newCameraPosition(_initialCamera));
    if (!mounted) return;
    setState(() => _mapReady = true);
    // `_runMapAnimations` (not awaited — it stages destination pins in over several seconds)
    // recreates the user-location dot itself once it's done, from whatever `_userPosition`
    // already holds — calling `_updateUserMarker` again here too would race it against
    // `_runMapAnimations`'s own clear (see `_syncMarkers`'s doc comment on why that's unsafe).
    // Only kick off a fresh GPS fetch here when one isn't already in flight/done.
    _runMapAnimations();
    if (_userPosition == null) {
      _initUserLocation();
    }
    // Wrapped defensively — a failure here (or one just being slow) must never hold up the main
    // map becoming usable.
    try {
      await _drawPointsOfInterest();
    } catch (e, st) {
      debugPrint('[Map] POI drawing failed: $e\n$st');
    }
    await _addOpenSeaMapLayer();
  }

  static const _seamarkSourceId = 'openseamap-seamarks';
  static const _seamarkLayerId  = 'openseamap-seamarks-layer';

  /// Overlays OpenSeaMap's seamark tiles (buoys, lighthouses, depth/channel markers — real
  /// nautical chart symbology, https://wiki.openstreetmap.org/wiki/OpenSeaMap) on top of
  /// whichever Mapbox base style is active. Purely visual — OpenSeaMap has no routing/directions
  /// API, so this doesn't change how the sea-crossing lines themselves are drawn (see
  /// `_drawRouteToDestination`'s doc comment). Must be re-added after every `setStyleURI` call
  /// (style swaps clear all custom sources/layers, same as marker style images — see
  /// `_onToggleHybridMode`).
  Future<void> _addOpenSeaMapLayer() async {
    final map = _mapController;
    if (map == null || _seamarkLayerAdded) return;
    try {
      await map.addSource(
        _seamarkSourceId,
        const maplibre.RasterSourceProperties(
          tiles: ['https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 18,
          attribution: '© OpenSeaMap contributors',
        ),
      );
      await map.addRasterLayer(
        _seamarkSourceId,
        _seamarkLayerId,
        const maplibre.RasterLayerProperties(rasterOpacity: 0.9),
      );
      _seamarkLayerAdded = true;
    } catch (e, st) {
      debugPrint('[Map] _addOpenSeaMapLayer failed: $e\n$st');
    }
  }

  static const _seaRouteSourceId = 'sea-route-dashed';
  static const _seaRouteLayerId  = 'sea-route-dashed-layer';
  static final _emptyGeoJsonFeatureCollection = {'type': 'FeatureCollection', 'features': <dynamic>[]};

  /// The actual sea-crossing line, drawn as a real dash-dot `LineLayer` (not the simplified
  /// line-annotation API used for land routes — that has no dash-pattern support, see
  /// `_drawRouteToDestination`) so it reads the same way the charted sea lanes on the OpenSeaMap
  /// overlay already do, instead of a plain solid line. [points] empty/too-short clears it.
  Future<void> _updateSeaRouteLine(List<List<LatLng>> lines) async {
    final map = _mapController;
    if (map == null) return;
    try {
      final valid = lines.where((l) => l.length >= 2).toList();
      final geoJson = valid.isEmpty
          ? _emptyGeoJsonFeatureCollection
          : {
              'type': 'Feature',
              'properties': <String, dynamic>{},
              'geometry': {
                'type': 'MultiLineString',
                'coordinates': [
                  for (final l in valid) l.map((p) => [p.longitude, p.latitude]).toList(),
                ],
              },
            };

      if (!_seaRouteSourceAdded) {
        await map.addGeoJsonSource(_seaRouteSourceId, geoJson);
        _seaRouteSourceAdded = true;
      } else {
        await map.setGeoJsonSource(_seaRouteSourceId, geoJson);
      }
      if (!_seaRouteLayerAdded) {
        await map.addLineLayer(
          _seaRouteSourceId,
          _seaRouteLayerId,
          maplibre.LineLayerProperties(
            lineColor: _hexColor(const Color(0xFF06B6D4)),
            lineWidth: 4,
            lineCap: 'round',
            lineJoin: 'round',
            // Dash-dot: 4 on, 2 off, 1 (dot) on, 2 off — repeating. Units are line-widths, per the
            // style spec, so this scales with `lineWidth` above rather than fixed pixels.
            lineDasharray: const [4, 2, 1, 2],
          ),
        );
        _seaRouteLayerAdded = true;
      }
    } catch (e, st) {
      debugPrint('[Map] _updateSeaRouteLine failed: $e\n$st');
    }
  }

  static const _approachSourceId = 'approach-route-dashed';
  static const _approachLayerId  = 'approach-route-dashed-layer';
  bool _approachSourceAdded = false;
  bool _approachLayerAdded  = false;

  /// The straight dashed grey line from a tourist still far from Biliran's roads to the nearest
  /// starting point (see [OfflineNetwork.pathFromPosition]) — a direction, not a road. Same
  /// add-once / update-after pattern as [_updateSeaRouteLine]; empty [lines] clears it.
  Future<void> _updateApproachLine(List<List<LatLng>> lines) async {
    _currentApproachLines = lines;
    final map = _mapController;
    if (map == null) return;
    try {
      final valid = lines.where((l) => l.length >= 2).toList();
      final geoJson = valid.isEmpty
          ? _emptyGeoJsonFeatureCollection
          : {
              'type': 'Feature',
              'properties': <String, dynamic>{},
              'geometry': {
                'type': 'MultiLineString',
                'coordinates': [
                  for (final l in valid) l.map((p) => [p.longitude, p.latitude]).toList(),
                ],
              },
            };
      if (!_approachSourceAdded) {
        await map.addGeoJsonSource(_approachSourceId, geoJson);
        _approachSourceAdded = true;
      } else {
        await map.setGeoJsonSource(_approachSourceId, geoJson);
      }
      if (!_approachLayerAdded) {
        await map.addLineLayer(
          _approachSourceId,
          _approachLayerId,
          maplibre.LineLayerProperties(
            lineColor: _hexColor(const Color(0xFF64748B)),
            lineWidth: 3,
            lineCap: 'round',
            lineDasharray: const [2, 2],
          ),
        );
        _approachLayerAdded = true;
      }
    } catch (e, st) {
      debugPrint('[Map] _updateApproachLine failed: $e\n$st');
    }
  }

  /// The orange "wait here" pin where a tourist boards when waiting by the road; null removes it.
  Future<void> _updateBoardingPin(LatLng? point) async {
    _boardingPoint = point;
    final map = _mapController;
    if (map == null) return;
    try {
      final old = _boardingCircle;
      _boardingCircle = null;
      if (old != null) await map.removeCircle(old);
      if (point != null) {
        _boardingCircle = await map.addCircle(maplibre.CircleOptions(
          geometry: maplibre.LatLng(point.latitude, point.longitude),
          circleRadius: 9,
          circleColor: '#EA580C',
          circleStrokeWidth: 3,
          circleStrokeColor: '#FFFFFF',
        ));
      }
    } catch (e, st) {
      debugPrint('[Map] _updateBoardingPin failed: $e\n$st');
    }
  }

  /// Tells the tourist where the trip begins and what to do there (the paper's roadside advice and tips).
  void _announceBoarding(RoutePlan plan, String destinationName) {
    if (!mounted) return;
    String distance(double m) => m < 1000 ? '${m.round()} m' : '${(m / 1000).toStringAsFixed(1)} km';
    final String text;
    // Never a "null" in the message: a route without a named starting point says "the starting point".
    final startAt = plan.approachTo ?? 'the starting point';
    if (plan.departurePort != null) {
      text = 'Go to ${plan.departurePort} (solid line), then take the boat to $destinationName (dashed line).';
    } else if (plan.boarding == BoardingKind.roadside) {
      final where = plan.boardingPlace != null ? 'at ${plan.boardingPlace}' : 'at the marked spot';
      final spot = plan.boardingPlace != null
          ? '${plan.boardingPlace} is the known place nearest to the main road close to you'
          : 'The pin is the nearest point on the main road to you';
      text = 'Wait by the road $where. A bus, van, multicab, tricycle or habal-habal going toward '
          '$destinationName will pass.\n$spot — it is not a surveyed stop. Choose a safe place close to it:\n'
          '${OfflineStartingPointSuggester.roadsideTips.map((t) => '• $t').join('\n')}';
    } else if (plan.approachMeters <= 0) {
      text = 'You are at $startAt. The coloured route is the trip from here.';
    } else if (plan.approachMeters > 8000) {
      text = 'You are ${(plan.approachMeters / 1000).toStringAsFixed(0)} km from Biliran. The dashed line points to the '
          'nearest starting point, $startAt; the coloured route is the trip from there.';
    } else {
      text = 'Start at $startAt, ${distance(plan.approachMeters)} away. The dashed line is the way there; '
          'the coloured route is the trip.';
    }
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(text),
        duration: Duration(seconds: plan.boarding == BoardingKind.roadside ? 10 : 6),
      ));
  }

  /// The tourist picked the other way to begin the trip: redraw with it.
  Future<void> _chooseBoarding(BoardingKind kind) async {
    final dest = _selectedDestination;
    final pos = _userPosition;
    if (dest == null || pos == null || _activePlan?.boarding == kind) return;
    setState(() => _boardingChoice = kind);
    final plan = await _computeRouteToDestination(dest, LatLng(pos.latitude, pos.longitude));
    if (!mounted || plan == null || _selectedDestination != dest) return;
    final seaLines = await _applyRoutePolylines(plan);
    if (!mounted) return;
    setState(() {
      _activePlan = plan;
      _currentRoutePoints = List.from(plan.points);
      _currentSeaLines = seaLines;
    });
    await _updateBoardingPin(plan.boarding == BoardingKind.roadside ? plan.boardingPoint : null);
    _announceBoarding(plan, dest.name);
    await _flyToBounds(plan.points, padding: 80);
  }

  /// Two-option switch shown while a route with both ways to begin is on the map.
  Widget _boardingSwitch(RoutePlan plan) {
    final byRoad = plan.boarding == BoardingKind.roadside;
    Widget option(String label, IconData icon, bool selected, VoidCallback onTap) => Expanded(
          child: InkWell(
            borderRadius: BorderRadius.circular(10.r),
            onTap: onTap,
            child: Container(
              padding: EdgeInsets.symmetric(vertical: 9.h, horizontal: 8.w),
              decoration: BoxDecoration(
                color: selected ? AppColors.primary : Colors.transparent,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(icon, size: 15.sp, color: selected ? Colors.white : AppColors.primary),
                  SizedBox(width: 5.w),
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12.sp,
                        fontWeight: FontWeight.w700,
                        color: selected ? Colors.white : AppColors.primary,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
    return Material(
      color: Colors.white,
      elevation: 4,
      borderRadius: BorderRadius.circular(12.r),
      child: Padding(
        padding: EdgeInsets.all(4.r),
        child: Row(
          children: [
            option('Wait by the road', Icons.pin_drop_rounded, byRoad, () => _chooseBoarding(BoardingKind.roadside)),
            SizedBox(width: 4.w),
            option('Go to ${plan.startingPointName ?? 'the starting point'}', Icons.directions_walk_rounded, !byRoad,
                () => _chooseBoarding(BoardingKind.startingPoint)),
          ],
        ),
      ),
    );
  }

  static String _hexColor(Color c) =>
      '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

  // ── Mapbox sync/camera helpers ───────────────────────────────────────────────
  // Everything below replaces what used to be declarative `markers:`/`polylines:` widget props
  // (Google Maps) and `GoogleMapController.animateCamera(CameraUpdate...)` calls — Mapbox's
  // annotation API is imperative and its camera API uses `CameraOptions` + `flyTo`/`setCamera`
  // instead, so every camera move and every marker/polyline change is now an explicit call here.

  /// Registers [bytes] as a named style image (if not already registered) and returns its id.
  /// MapLibre references marker icons by a string id in the style, not by handing the bytes
  /// directly to each annotation the way `BitmapDescriptor` did.
  Future<String> _registerIcon(String id, Uint8List bytes) async {
    if (!_registeredStyleImages.contains(id)) {
      await _mapController?.addImage(id, bytes);
      _registeredStyleImages.add(id);
    }
    return id;
  }

  /// Pushes the current `_markers` set (destinations only — see `_userAnnotation`'s field comment
  /// for why the user-location dot is deliberately excluded, and `_destinationSymbols`' comment
  /// for why POI symbols are tracked and removed separately from these) onto the map.
  /// Remove-then-recreate is simple and correct for this screen's marker count (~20 destinations);
  /// a real diff/update pass would be more efficient but isn't needed at this scale.
  ///
  /// Removing only `_destinationSymbols` (not `clearSymbols()`, which is map-wide) leaves the
  /// user-location dot and POI pins untouched — `_userAnnotation` is cleared and recreated right
  /// after anyway, matching the old Mapbox behavior's net effect.
  ///
  /// Defensive by design: any single annotation failing to create (a bad geometry, a transient
  /// platform-channel hiccup, etc.) is caught and logged rather than left to propagate — an
  /// unhandled exception here would otherwise abort whoever called this mid-`await`
  /// (`_drawRouteToDestination`, `_selectDestination`...), silently skipping everything after it
  /// (the camera fly-through, the floating card reveal) with no visible error at all.
  Future<void> _syncMarkers() async {
    final map = _mapController;
    if (map == null) {
      debugPrint('[Map] _syncMarkers: no controller yet — skipped.');
      return;
    }
    // A newer sync (a quick clear-then-select) makes this one stop, so two syncs never interleave their pins.
    final token = ++_markerSyncToken;
    try {
      await map.removeSymbols(_destinationSymbols.toList());
      if (token != _markerSyncToken) return;
      _destinationSymbols.clear();
      _userAnnotation = null;
      // `_markers` are always Go-category destinations — hide them entirely when the map filter
      // is set to something else (Eat/Stay).
      if (_mapFilter != _MapFilter.all && _mapFilter != _MapFilter.go) {
        final pos = _userPosition;
        if (pos != null) await _updateUserMarker(pos);
        return;
      }
      final focus = _routeFocus;
      // A copy: `_markers` is replaced while this awaits (selecting restyles the pins), which crashed the loop with
      // "Concurrent modification during iteration" and left pins missing.
      for (final m in _markers.toList()) {
        if (token != _markerSyncToken) return;
        if (focus && m.id != _selectedDestination?.id) continue;
        final iconId = await _registerIcon(m.id, m.iconBytes);
        final symbol = await map.addSymbol(maplibre.SymbolOptions(
          geometry:   maplibre.LatLng(m.position.latitude, m.position.longitude),
          iconImage:  iconId,
          iconAnchor: 'bottom',
          iconSize: _iconPixelRatio,
          iconOpacity: m.alpha,
          zIndex: m.zIndex,
        ));
        if (token != _markerSyncToken) {
          await map.removeSymbol(symbol); // a newer sync already cleared the pins: do not leave a duplicate
          return;
        }
        _destinationSymbols.add(symbol);
      }
      final pos = _userPosition;
      if (pos != null) await _updateUserMarker(pos);
    } catch (e, st) {
      debugPrint('[Map] _syncMarkers failed: $e\n$st');
    }
  }

  /// Adds one marker annotation WITHOUT touching any existing ones (unlike `_syncMarkers`, which
  /// clears+recreates the whole set). Used by the marker-stagger animation in
  /// `_runMapAnimations` — calling `_syncMarkers()` per-marker there was wiping and redrawing
  /// every already-placed pin on each iteration, which is what caused the whole destination set
  /// to visibly blink when the map first opened.
  Future<void> _addMarkerAnnotation(_MarkerData m) async {
    final map = _mapController;
    // `_markers`/this staggered-add path are always Go-category destinations — skip entirely
    // when the map filter is narrowed to Eat or Stay.
    if (map == null || (_mapFilter != _MapFilter.all && _mapFilter != _MapFilter.go)) return;
    if (_routeFocus && m.id != _selectedDestination?.id) return;
    try {
      final iconId = await _registerIcon(m.id, m.iconBytes);
      final symbol = await map.addSymbol(maplibre.SymbolOptions(
        geometry:   maplibre.LatLng(m.position.latitude, m.position.longitude),
        iconImage:  iconId,
        iconAnchor: 'bottom',
        iconSize: _iconPixelRatio,
        iconOpacity: m.alpha,
        zIndex: m.zIndex,
      ));
      _destinationSymbols.add(symbol);
    } catch (e, st) {
      debugPrint('[Map] _addMarkerAnnotation failed: $e\n$st');
    }
  }

  // Tracks the route-polyline `Line` annotations so `_syncPolylines` can remove just these
  // (`removeLines`), not every line on the map — mirrors `_destinationSymbols`' reasoning.
  final List<maplibre.Line> _routeLines = [];

  /// Pushes the current `_polylines` list onto the map, in order (later entries draw on top).
  /// See `_syncMarkers`'s doc comment for why this is wrapped defensively.
  Future<void> _syncPolylines() async {
    final map = _mapController;
    if (map == null) {
      debugPrint('[Map] _syncPolylines: no controller yet — skipped.');
      return;
    }
    try {
      await map.removeLines(_routeLines);
      _routeLines.clear();
      for (final seg in _polylines) {
        if (seg.points.length < 2) continue;
        final line = await map.addLine(maplibre.LineOptions(
          geometry: seg.points.map((p) => maplibre.LatLng(p.latitude, p.longitude)).toList(),
          lineColor: _hexColor(seg.color),
          lineOpacity: seg.color.a,
          lineWidth: seg.width,
        ));
        _routeLines.add(line);
      }
    } catch (e, st) {
      debugPrint('[Map] _syncPolylines failed: $e\n$st');
    }
  }

  /// Handles a tap anywhere on the map, routed here via the `MapLibreMap` widget's `onMapClick`
  /// callback rather than a Flutter `GestureDetector` wrapping the map widget.
  ///
  /// A GestureDetector approach was tried first and never fired on a real device: this package
  /// renders the map via Android hybrid composition (confirmed in device logs — "Using hybrid
  /// composition for platform view"), and the embedded native view's own gesture recognizers (pan/
  /// zoom/its own internal tap handling) consume every touch before Flutter's gesture arena sees it,
  /// so a wrapping GestureDetector's onTapUp never ran regardless of hit-testing logic. MapLibre's
  /// `onMapClick` callback is dispatched natively inside the embedded map view itself, bypassing
  /// Flutter's touch pipeline entirely, same as Mapbox's `TapInteraction` did — which is why this
  /// is the reliable way to get taps at all.
  ///
  /// [coordinates] is already the tapped geographic coordinate (no pixel-unit conversion needed).
  /// Hit radius is scaled from the current zoom level (standard Web Mercator meters-per-pixel
  /// formula) so "tapped near the pin" feels the same whether zoomed in or far out.
  ///
  /// `featureTapsTriggersMapClick: true` on the `MapLibreMap` widget (needed so taps that land on
  /// a marker reach this handler at all — see that widget's doc comment) has a side effect: a tap
  /// that lands on a feature fires `onMapClick` TWICE natively — once for the feature tap, once
  /// for the generic map click — which otherwise ran this whole select/toggle flow twice in a row
  /// (select → immediate deselect), visible as the marker "blinking". Debounced below.
  DateTime? _lastTapHandledAt;

  Future<void> _handleMapTapAtPoint(maplibre.LatLng coordinates) async {
    final now = DateTime.now();
    final last = _lastTapHandledAt;
    if (last != null && now.difference(last) < const Duration(milliseconds: 400)) return;
    _lastTapHandledAt = now;

    final map = _mapController;
    if (map == null) return;
    try {
      final tapLat = coordinates.latitude;
      final tapLng = coordinates.longitude;

      final zoom = map.cameraPosition?.zoom ?? _initialCamera.zoom;
      final metersPerPixel = 156543.03392 * math.cos(tapLat * math.pi / 180) /
          math.pow(2, zoom);
      final hitRadiusMeters = metersPerPixel * 40; // ~40 logical px worth of tap tolerance

      // Respect the map filter — a destination hidden behind "Where to Eat"/"Where to Stay"
      // shouldn't still be tappable.
      final goVisible = _mapFilter == _MapFilter.all || _mapFilter == _MapFilter.go;
      _Destination? best;
      double bestDist = hitRadiusMeters;
      if (goVisible) {
        for (final dest in _activeDestinations) {
          final dist = _haversineMeters(tapLat, tapLng, dest.position.latitude, dest.position.longitude);
          if (dist < bestDist) {
            bestDist = dist;
            best = dest;
          }
        }
      }

      if (best != null) {
        debugPrint('[Map] tap at ($tapLat, $tapLng) → ${best.name}');
        if (!mounted) return;
        // Tapping the already-selected marker again toggles the card closed instead of
        // re-running the whole select/route-draw flow for no visible change.
        if (_selectedDestination?.id == best.id) {
          _clearSelection();
        } else {
          _selectDestination(best);
        }
        return;
      }

      // No Go-destination hit — check the lighter-weight Eat/Stay/Starting-Point layer before
      // giving up. These never go through `_selectDestination` (no itinerary/booking pipeline).
      _PointOfInterest? bestPoi;
      double bestPoiDist = hitRadiusMeters;
      for (final poi in _pointsOfInterest) {
        if (!_poiPassesFilter(poi)) continue;
        final dist = _haversineMeters(tapLat, tapLng, poi.position.latitude, poi.position.longitude);
        if (dist < bestPoiDist) {
          bestPoiDist = dist;
          bestPoi = poi;
        }
      }

      debugPrint('[Map] tap at ($tapLat, $tapLng) → ${bestPoi?.name ?? "no destination within $hitRadiusMeters m"}');
      if (!mounted) return;
      if (bestPoi != null) {
        final listing = _listingDestinations[bestPoi.id];
        if (listing != null) {
          if (_selectedDestination?.id == listing.id) {
            _clearSelection();
          } else {
            _selectDestination(listing);
          }
        } else {
          _showPoiInfoSheet(bestPoi);
        }
      } else {
        _clearSelection();
      }
    } catch (e, st) {
      debugPrint('[Map] _handleMapTapAtPoint failed: $e\n$st');
    }
  }

  /// Small bottom sheet for a tapped Eat/Stay/Starting-Point pin — name, category/type, and
  /// municipality only. No "plan a trip"/booking CTA: that pipeline is Go-destination-specific.
  void _showPoiInfoSheet(_PointOfInterest poi) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        margin: const EdgeInsets.all(16),
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: poi.category.color.withValues(alpha: 0.15),
                shape: BoxShape.circle,
              ),
              child: Icon(poi.category.icon, color: poi.category.color, size: 22),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    poi.name,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${poi.subtitle} · ${poi.municipality}',
                    style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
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
    final map = _mapController;
    if (map == null) return;
    final current = map.cameraPosition ?? _initialCamera;
    await map.animateCamera(
      maplibre.CameraUpdate.newCameraPosition(maplibre.CameraPosition(
        target:  maplibre.LatLng(target.latitude, target.longitude),
        zoom:    zoom    ?? current.zoom,
        tilt:    tilt    ?? current.tilt,
        bearing: bearing ?? current.bearing,
      )),
      duration: Duration(milliseconds: durationMs),
    );
  }

  Future<void> _flyToBounds(List<LatLng> points, {double padding = 60}) async {
    final map = _mapController;
    if (map == null || points.isEmpty) return;
    final coords = points
        .map((p) => maplibre.LatLng(p.latitude, p.longitude))
        .toList();
    await flyToBounds(map, coords, padding: padding, duration: const Duration(milliseconds: 600));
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
    await _mapController?.removeSymbols(_destinationSymbols);
    _destinationSymbols.clear();
    // Guard against the race where `_onStyleLoaded` already created the user-location dot just
    // before this ran — it isn't touched by the removal above, but this flag is also cleared
    // defensively in case a future change makes that no longer true.
    _userAnnotation = null;

    // Stagger markers. Each destination's own real photo (gallery cover / bundled asset) is
    // loaded and painted into its pin when available; falls back to the plain category
    // icon-glyph pin (built by _buildCustomMarker with photo: null) when it isn't.
    // Tap routing for these markers happens centrally via the map widget's `onMapClick`
    // callback (see `_handleMapTapAtPoint`'s doc comment).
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
      // A destination selected while the pins were still loading: this pin gets its selected or dimmed look now.
      final markerData = _markerFor(dest, _selectedDestination?.id);
      if (markerData == null) continue;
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

  /// Resolves a real multi-leg sea-crossing path for [dest]: GPS → nearest starting point that
  /// actually has a published Route to this destination (via `/starting-points/reachable`, no
  /// hard distance cutoff — "nearest reachable", not "nearest within 3km") → that Route's real
  /// steps (e.g. "Naval Port" → "Higatangan Port (Mabini)") → the destination itself.
  ///
  /// Returns null when [dest] doesn't need a sea crossing (per the backend's own
  /// `getSeaCrossingInfo`, the same check the sea-crossing info sheet already uses), or when no
  /// real route/step data could be resolved for this specific origin — callers fall back to the
  /// old straight-line approximation in that case rather than drawing nothing. Never throws.
  Future<RoutePlan?> _resolveSeaRoutePoints(_Destination dest, LatLng startPt) async {
    final backendId = dest.backendId;
    if (backendId == null) return null;
    try {
      // The server compares the tourist's island with the destination's: a boat only between two islands.
      final seaInfo = await DestinationApiService()
          .getSeaCrossingInfo(backendId, latitude: startPt.latitude, longitude: startPt.longitude);
      final needsBoat = seaInfo.requiresSeaCrossing;
      if (!needsBoat) return null;

      // Road to the port, then the boat leg's lane, landing on the island: never a straight line from where the
      // tourist stands. Built from the boat legs the server picked for the tourist's island, so no published route
      // from the nearest starting point is needed. Only ever used when [needsBoat].
      Future<RoutePlan?> viaPort() async {
        if (!needsBoat || seaInfo.legs.isEmpty) return null;
        final plan = await RoutePathBuilder(directions: _directionsService, startingPoints: _startingPoints).buildPersonalCrossing(
          start: startPt,
          crossing: [for (final l in seaInfo.legs) (from: l.fromName, to: l.toName)],
          destinationName: dest.name,
          destinationPosition: dest.position,
          isActive: () => mounted,
        );
        if (plan != null) {
          _debugRouteSource = 'port route: ${seaInfo.legs.map((l) => '${l.fromName} > ${l.toName}').join(', ')}';
        }
        return plan;
      }

      // Personal transport has no boat timetable to follow: always this.
      if (_mapMode == TransportMode.personal) {
        final plan = await viaPort();
        if (plan != null) {
          _personalRoute = null;
          return plan;
        }
      }

      final nearest = await RouteApiService().getReachableStartingPoints(
        latitude: startPt.latitude,
        longitude: startPt.longitude,
        destinationId: backendId,
        limit: 1,
      );
      if (nearest.isEmpty) return viaPort();
      final origin = nearest.first;
      if (origin.latitude == null || origin.longitude == null) return null;
      final originPt = LatLng(origin.latitude!, origin.longitude!);

      final routes = await RouteApiService().getRoutesForDestination(
        destinationId: backendId,
        originName: origin.name,
      );
      if (routes.isEmpty) return viaPort();

      // Several published routes can share the same origin → destination (e.g. a direct boat
      // charter and a via-Maripipi ferry chain). The map previews ONE of them, so prefer the one
      // it can draw most accurately: fewest sea legs still lacking a traced lane, then the
      // shortest trip. (Previously it used whichever route the database returned first, which
      // could be an untraced one and drew a straight sea line even though a traced route existed.)
      const seaTypes = {TransportType.boat, TransportType.boatCharter, TransportType.ferry};
      int untracedSeaLegs(RouteOption r) => r.segments
          .where((s) => seaTypes.contains(s.type) && (s.customPolylineCoordinates?.length ?? 0) < 2)
          .length;
      final candidates = routes.where((r) => r.segments.isNotEmpty).toList()
        ..sort((a, b) {
          final byTrace = untracedSeaLegs(a).compareTo(untracedSeaLegs(b));
          if (byTrace != 0) return byTrace;
          return (a.backendTotalDuration ?? 1 << 30).compareTo(b.backendTotalDuration ?? 1 << 30);
        });
      if (candidates.isEmpty) return viaPort();
      final steps = candidates.first.segments;
      _debugRouteSource = 'stored route ${candidates.first.id} (${candidates.first.label.name}) from ${origin.name}';

      // Built leg by leg in the admin's step order (shared with the result screen's "View map"):
      // traced legs as traced, other road legs via OSRM, untraced sea legs as a straight line.
      final plan = await RoutePathBuilder(directions: _directionsService, startingPoints: _startingPoints).build(
        start: startPt,
        originPoint: originPt,
        originMunicipality: origin.municipality,
        steps: steps,
        destinationName: dest.name,
        destinationPosition: dest.position,
        isActive: () => mounted,
      );
      // A land-only route: no boat on this trip, so the normal road route is drawn (the caller's land path).
      if (plan == null || !plan.hasSea) return null;
      // The chosen route has a boat step, but its line leaves the tourist straight across the water (no road leg was
      // drawn): road to the port instead.
      if (plan.segs.first.isSea) return await viaPort() ?? plan;
      return plan;
    } catch (e, st) {
      debugPrint('[Map] _resolveSeaRoutePoints failed: $e\n$st');
      return null;
    }
  }

  /// Recomputes which starting points are in range of the commuter's live position and redraws the pins when the
  /// set changes. Quiet: it runs on every GPS tick but only redraws on a real change.
  Future<void> _refreshStopRange() async {
    final pos = _userPosition;
    Set<String>? next;
    if (pos != null) {
      try {
        final net = await OfflineNetwork.load();
        next = {
          for (final p in net.startingPointsNear(LatLng(pos.latitude, pos.longitude))) p.name.trim().toLowerCase(),
        };
      } catch (_) {
        next = null;
      }
    }
    if (!mounted) return;
    final old = _stopsInRange;
    final same = (old == null && next == null) || (old != null && next != null && old.length == next.length && old.containsAll(next));
    _stopsInRange = next;
    if (!same && !_routeFocus) await _redrawPoiMarkers();
  }

  /// Top edge of the right-hand quick actions and the legend: just under the map's compass, at the upper right.
  double get _controlsTop => MediaQuery.of(context).padding.top + 58.h;

  /// The line kinds of the route on the map now (so the legend can mark them); empty when no route is drawn.
  Set<RouteLineKind> _legendKinds() {
    final plan = _activePlan;
    if (plan == null || !_routeDrawnForSelection) return const {};
    return {for (final g in plan.segs) g.kind};
  }

  Future<void> _loadMapMode() async {
    if (widget.initialDestinationId != null) {
      _mapMode = TransportMode.personal; // came through "Personal transport"
      return;
    }
    try {
      final saved = (await SharedPreferences.getInstance()).getString(_mapModeKey);
      if (saved == TransportMode.personal.name && mounted) setState(() => _mapMode = TransportMode.personal);
    } catch (_) {
      // keep Commute
    }
  }

  /// The Commute | Personal switch on the destination card: remembers the choice and redraws a shown route.
  Future<void> _setMapMode(TransportMode mode) async {
    if (mode == _mapMode) return;
    HapticFeedback.selectionClick();
    final wasDrawn = _routeDrawnForSelection;
    setState(() {
      _mapMode = mode;
      _boardingChoice = null;
    });
    try {
      await (await SharedPreferences.getInstance()).setString(_mapModeKey, mode.name);
    } catch (_) {}
    if (!_routeFocus) await _redrawPoiMarkers(); // the range only applies to commuters
    if (wasDrawn) {
      await _drawRouteForSelected(); // clears the old line
      if (mounted) await _drawRouteForSelected(); // draws it in the new mode
    }
  }

  /// Personal transport: drive on the real streets (OSRM) from the tourist to where a vehicle has to stop, then
  /// walk. Offline, the bundled road network stands in and the tourist is told it is approximate.
  Future<RoutePlan?> _computePersonalRoute(_Destination dest, LatLng startPt) async {
    OfflineNetwork? network;
    try {
      network = await OfflineNetwork.load();
    } catch (_) {
      network = null;
    }
    final route = await PersonalRoutePlanner(directions: _directionsService, network: network)
        .plan(start: startPt, destinationName: dest.name, destination: dest.position);
    if (!mounted) return null;
    _personalRoute = route;
    _debugRouteSource = route == null ? 'personal: no route' : 'personal: drive${route.approximate ? ' (offline network, approximate)' : ' (OSRM)'}';
    if (route != null) return route.plan;
    // Nothing known at all: the street router's line straight to the pin, or a straight line.
    final real = await _directionsService.getDrivingRoute(origin: startPt, destination: dest.position);
    if (!mounted) return null;
    final pts = real ?? [startPt, dest.position];
    return RoutePlan(pts, [RouteSegment(0, pts.length - 1, false, unverified: real == null)]);
  }

  void _announceNoArrivalPoint() {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: const Text("You're not in Biliran yet. Open the Getting to Biliran guide to plan your way here."),
        duration: const Duration(seconds: 8),
        action: SnackBarAction(label: 'How to get here', onPressed: () => context.push(AppRouter.gettingToBiliran)),
      ));
  }

  void _announceAfterArrival(String destinationName) {
    final at = _afterArrivalAt;
    if (!mounted || at == null) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text("You're not in Biliran yet. The line to $destinationName starts at $at, where the trip into "
            'Biliran ends. Open the guide to see how to get there.'),
        duration: const Duration(seconds: 9),
        action: SnackBarAction(label: 'How to get here', onPressed: () => context.push(AppRouter.gettingToBiliran)),
      ));
  }

  void _announceWalk(String destinationName) {
    final w = _walkingRoute;
    if (!mounted || w == null) return;
    String distance(double m) => m < 1000 ? '${m.round()} m' : '${(m / 1000).toStringAsFixed(1)} km';
    final note = w.approximate ? '\nNo connection to the walking router: this is a straight line, not the real path.' : '';
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text('Walk ${distance(w.meters)} · ~${w.minutes} min straight to $destinationName (green line). '
            'It is closer than the nearest terminal, ${w.nearestName} (${distance(w.nearestMeters)}), so no ride is needed.$note'),
        duration: const Duration(seconds: 8),
      ));
  }

  void _announcePersonal(String destinationName) {
    final r = _personalRoute;
    if (!mounted || r == null) return;
    String distance(double m) => m < 1000 ? '${m.round()} m' : '${(m / 1000).toStringAsFixed(1)} km';
    String minutes(double s) => s <= 0 ? '' : ' · ~${math.max(1, (s / 60).round())} min';
    final parts = <String>['Drive ${distance(r.driveMeters)}${minutes(r.driveSeconds)}'];
    if (r.walkMeters > 0) {
      final where = r.parkNear != null ? ' from ${r.parkNear}' : '';
      parts.add('then walk ${distance(r.walkMeters)}${minutes(r.walkSeconds)}$where (green line)');
    }
    final note = r.approximate
        ? '\nNo connection to the street router: this is the approximate road line from the offline map.'
        : '';
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text('To $destinationName: ${parts.join(', ')}.$note'),
        duration: const Duration(seconds: 7),
      ));
  }

  /// Pure route-resolution — no camera moves, no animation, no map state mutation. Shared by
  /// `_drawRouteToDestination` (the initial animated reveal) and `_reanchorRouteToUser` (a quiet
  /// re-draw as the tourist's GPS moves). Returns null only when the screen was disposed
  /// mid-await.
  Future<RoutePlan?> _computeRouteToDestination(_Destination dest, LatLng startPt) async {
    _debugRouteSource = null;
    final seaPlan = await _resolveSeaRoutePoints(dest, startPt);
    if (!mounted) return null;
    if (seaPlan != null) return seaPlan;

    if (dest.category == _SpotCategory.island) {
      // No real route/step data for this origin — straight-line approximation, drawn as a sea
      // line rather than showing nothing.
      return RoutePlan([startPt, dest.position], const [RouteSegment(0, 1, true)]);
    }

    if (_mapMode == TransportMode.personal) return _computePersonalRoute(dest, startPt);
    _walkingRoute = null;

    // Destinations in the bundled road network: join Biliran's main road at the nearest spot and
    // follow it to the junction, then the spur — offline-safe and never a line across the land.
    // From far away (off the island) a dashed approach line leads to the nearest starting point.
    try {
      final network = await OfflineNetwork.load();
      if (!mounted) return null;
      _afterArrivalAt = null;
      // Still outside Biliran (Leyte, Cebu, Manila…): no line across the sea to a terminal. The trip is drawn from
      // where the journey into Biliran ends (the guide's arrival point), labelled as starting after they arrive.
      if (network.isOutsideBiliran(startPt)) {
        final arrival = await _gatewayArrival();
        if (!mounted) return null;
        if (arrival == null) {
          _announceNoArrivalPoint();
          return null;
        }
        final path = network.pathBetween(arrival, dest.name, toPosition: dest.position);
        if (path != null) {
          _afterArrivalAt = arrival;
          return RoutePlan.fromNetwork(path);
        }
      }
      // A destination within walking range that is closer than the nearest terminal or shed needs no transport:
      // a green walking path along the pedestrian route (a highway or a one-way street included — people walk there).
      final walk = network.walkInstead(startPt, dest.position);
      if (walk != null) {
        final route = await WalkingRoutePlanner(directions: _directionsService).plan(
          start: startPt,
          destination: dest.position,
          nearestName: walk.nearest.name,
          nearestMeters: walk.nearestM,
        );
        if (!mounted) return null;
        _walkingRoute = route;
        _debugRouteSource = 'walk to the destination';
        return route.plan;
      }
      final trips = network.tripsFromPosition(startPt, dest.name, toPosition: dest.position);
      if (!mounted) return null;
      final choice = _boardingChoice ?? trips.recommended;
      final path = choice == BoardingKind.roadside
          ? (trips.roadside ?? trips.viaStartingPoint)
          : (trips.viaStartingPoint ?? trips.roadside);
      if (path != null) {
        _debugRouteSource = 'network path, boarding ${choice?.name ?? 'default'} at ${path.junctionName ?? trips.viaStartingPoint?.boardingPlace ?? '-'}';
        var plan = RoutePlan.fromNetwork(
          path,
          canSwitchBoarding: trips.viaStartingPoint != null && trips.roadside != null,
          startingPointName: trips.viaStartingPoint?.boardingPlace,
        );
        // The way to the starting point follows real roads when it is near enough for a road route to mean
        // anything (the same road server "Getting to the starting point" uses); otherwise it stays a straight
        // dashed direction.
        if (plan.segs.isNotEmpty && plan.segs.first.kind == RouteLineKind.approach && plan.approachMeters <= 8000) {
          final target = plan.points[plan.segs.first.end];
          final road = await _directionsService.getDrivingRoute(origin: startPt, destination: target);
          if (!mounted) return null;
          if (road != null) plan = plan.withApproachLine(road);
        }
        return plan;
      }
    } catch (e, st) {
      debugPrint('[Map] offline network path failed: $e\n$st');
    }

    var pts = [startPt, dest.position];
    final real = await _directionsService.getDrivingRoute(origin: startPt, destination: dest.position);
    if (!mounted) return null;
    if (real != null) pts = real;
    return RoutePlan(pts, [RouteSegment(0, pts.length - 1, false)]);
  }

  /// Draws [plan] (or just its first [visibleLen] points, for the reveal animation) — road
  /// segments as glow + solid line, sea segments as glow + the dashed line. Returns the sea lines.
  Future<List<List<LatLng>>> _applyRoutePolylines(RoutePlan plan, {int? visibleLen}) async {
    final n = visibleLen ?? plan.points.length;
    _polylines.clear();
    final seaLines = <List<LatLng>>[];
    final approachLines = <List<LatLng>>[];
    var i = 0;
    for (final seg in plan.segs) {
      final end = math.min(seg.end + 1, n);
      if (end - seg.start < 2) continue;
      final pts = plan.points.sublist(seg.start, end);
      if (seg.kind == RouteLineKind.approach) {
        approachLines.add(pts);
      } else if (seg.isSea) {
        seaLines.add(pts);
        _polylines.add(_PolylineData(
          id: 'sea_glow_${i++}', points: pts,
          color: const Color(0xFF06B6D4).withValues(alpha: 0.12 + _seaGlowAlpha * 0.22), width: 18,
        ));
      } else {
        _polylines.add(_PolylineData(
          id: 'land_glow_${i++}', points: pts,
          color: const Color(0xFF3B82F6).withValues(alpha: 0.22), width: 14,
        ));
        _polylines.add(_PolylineData(
          id: 'land_${i++}', points: pts,
          color: switch (seg.kind) {
            RouteLineKind.walk => const Color(0xFF16A34A),
            RouteLineKind.pakyaw => const Color(0xFFEA580C),
            _ => const Color(0xFF1E40AF),
          },
          width: 6,
        ));
      }
    }
    await _syncPolylines();
    await _updateSeaRouteLine(seaLines);
    await _updateApproachLine(approachLines);
    return seaLines;
  }

  /// Animates route polyline from user position / origin → [dest], then flies camera to fit.
  Future<void> _drawRouteToDestination(_Destination dest) async {
    debugPrint('[Map] _drawRouteToDestination(${dest.name}) — GPS known: ${_userPosition != null}, '
        'mapController ready: ${_mapController != null}');

    if (_userPosition == null) {
      // No GPS: just bring the destination into view, without inventing a route.
      debugPrint('[Map] No GPS fix yet — skipping the route line, just centering on the destination.');
      await _flyTo(target: dest.position, zoom: 13);
      return;
    }
    final startPt = LatLng(_userPosition!.latitude, _userPosition!.longitude);

    final plan = await _computeRouteToDestination(dest, startPt);
    if (!mounted || plan == null) return;
    _activePlan = plan;
    await _updateBoardingPin(plan.boarding == BoardingKind.roadside ? plan.boardingPoint : null);
    if (_mapMode == TransportMode.personal && _personalRoute != null) {
      _announcePersonal(dest.name);
    } else if (_mapMode == TransportMode.commute && _afterArrivalAt != null) {
      _announceAfterArrival(dest.name);
    } else if (_mapMode == TransportMode.commute && _walkingRoute != null) {
      _announceWalk(dest.name);
    } else {
      _announceBoarding(plan, dest.name);
    }
    final routePoints = plan.points;
    debugPrint('[Map] Drawing ${routePoints.length}-point route (${plan.segs.length} segment(s), '
        '${plan.segs.where((g) => g.isSea).length} sea).');

    // The reveal animation steps through the route point-by-point; cap the number of animation
    // frames (NOT the polyline's actual fidelity — the final line still uses every real point).
    const maxFrames = 48;
    final frameIndices = routePoints.length <= maxFrames
        ? List<int>.generate(routePoints.length, (i) => i + 1)
        : List<int>.generate(
            maxFrames, (i) => (((i + 1) * routePoints.length) / maxFrames).ceil());

    setState(() {
      _polylines.clear();
      _currentRoutePoints = [];
    });

    // Step 1 — cinematic zoom to the route midpoint
    final from = _afterArrivalAt != null ? routePoints.first : startPt;
    final bear = _bearing(from, dest.position);
    await _flyTo(
      target: LatLng(
        (from.latitude  + dest.position.latitude)  / 2,
        (from.longitude + dest.position.longitude) / 2,
      ),
      zoom: 11.5,
      tilt: 45.0,
      bearing: bear,
    );

    // Step 2 — animate the route into view, frame by frame.
    final frameDelayMs = (1200 / frameIndices.length).round().clamp(20, 90);
    for (final targetLen in frameIndices) {
      await Future.delayed(Duration(milliseconds: frameDelayMs));
      if (!mounted) return;
      await _applyRoutePolylines(plan, visibleLen: targetLen);
    }

    if (!mounted) return;

    // Settle the camera on the route's bounds once, on the finished route.
    await Future.delayed(const Duration(milliseconds: 350));
    if (!mounted) return;
    await _flyToBounds(routePoints, padding: 80);

    setState(() {
      _currentRoutePoints = List.from(routePoints);
      _currentSeaLines = [
        for (final g in plan.segs)
          if (g.isSea) routePoints.sublist(g.start, g.end + 1),
      ];
    });
  }

  // ── Destination selection ────────────────────────────────────────────────────

  /// The pin for [dest] in the current selection state ([selectedId] selected, the others dimmed), or null while its
  /// icon is still being built — the loading loop in [_runMapAnimations] adds it, in the same state, once it is.
  _MarkerData? _markerFor(_Destination dest, String? selectedId) {
    final isSelected = dest.id == selectedId;
    final icon = isSelected ? (_selectedIcons[dest.id] ?? _normalIcons[dest.id]) : _normalIcons[dest.id];
    if (icon == null) return null;
    return _MarkerData(
      id:        dest.id,
      position:  dest.position,
      iconBytes: icon,
      // Dim non-selected markers when one is active
      alpha:     selectedId != null && !isSelected ? 0.38 : 1.0,
      zIndex:    isSelected ? 1 : 0,
    );
  }

  /// Rebuilds the marker set with [dest.id] shown in selected state. Pins whose icons are still loading are skipped
  /// (B-38); they appear in the right state when they are built.
  void _applySelectedMarkerState(String? selectedId) {
    if (_normalIcons.isEmpty) return;
    setState(() {
      _markers.clear();
      for (final dest in _activeDestinations) {
        final marker = _markerFor(dest, selectedId);
        if (marker != null) _markers.add(marker);
      }
    });
    _syncMarkers();
  }

  /// Selects a destination and shows its info card right away — the route draw/flythrough
  /// (`_drawRouteForSelected`) is a separate, opt-in step from the card now (see that method's doc
  /// comment), so a plain "what is this place" tap no longer pays for a route fetch + ~1.2s
  /// cinematic reveal it may not even want.
  Future<void> _selectDestination(_Destination dest) async {
    HapticFeedback.mediumImpact();
    _applySelectedMarkerState(dest.id);
    setState(() {
      _selectedDestination    = dest;
      _boardingChoice         = null;
      _activePlan             = null;
      _destinationCardVisible = false;
      _pinOffScreen           = false;
      _cardAnchor             = null;
      _routeDrawnForSelection = false;
      _routeDrawingInProgress = false;
    });
    // New destination — any throttle state from the previous one no longer applies.
    _lastRouteAnchorPosition = _userPosition != null
        ? LatLng(_userPosition!.latitude, _userPosition!.longitude)
        : null;
    _lastRouteAnchorTime = DateTime.now();

    // Build shared-transition payload for the hero image flow
    final payload = TransitionPayload.fromDestination(
      id:         dest.id,
      name:       dest.name,
      imageAsset: dest.imageAsset,
    );
    _pendingRoutePayload = payload;

    // Resolve the marker's current on-screen position so the card can float directly above the
    // pin instead of a fixed screen spot. `onCameraChangeListener` (wired on the MapWidget) keeps
    // this live from here on, tracking every subsequent pan/zoom/rotate/tilt.
    await _refreshCardAnchor();
    if (!mounted || _selectedDestination?.id != dest.id) return; // selection changed meanwhile

    // Shown as a compact floating card (see `build()`'s Stack, `_destinationCardVisible`) — not a
    // full-screen dialog, so the map stays visible around it. Tapping the map elsewhere (GoogleMap's
    // onTap) or the card's own close button calls _clearSelection() to dismiss it — there is no
    // dialog route to pop.
    setState(() => _destinationCardVisible = true);

    // F11 (Personal Transportation): only for the destination this screen was deep-linked to
    // navigate to (not every ordinary map tap) — checks for a sea crossing and, if one exists,
    // shows the boat leg's real fare/schedule plus EVERY advisory for this destination unfiltered
    // (blocking or not — Personal mode has no alternative route to switch to, so hiding a
    // blocking one here would be actively misleading instead of protective). This deep-link case
    // still wants to see the route immediately, so draw it too.
    if (widget.initialDestinationId == dest.id) {
      _maybeShowSeaCrossingInfo(dest);
      _drawRouteForSelected();
    }
  }

  /// Opt-in route preview, triggered from the card's "Show Route on Map" button instead of
  /// running on every single marker tap. Toggles: a second tap while a route is already drawn for
  /// the current selection clears it again (without deselecting the destination), rather than
  /// re-running the fetch + animation for no visible change.
  Future<void> _drawRouteForSelected() async {
    final dest = _selectedDestination;
    if (dest == null || _routeDrawingInProgress) return;

    if (_routeDrawnForSelection) {
      setState(() {
        _polylines.clear();
        _currentRoutePoints    = [];
        _currentSeaLines       = [];
        _routeDrawnForSelection = false;
      });
      _syncPolylines();
      _updateSeaRouteLine(const []);
      _updateApproachLine(const []);
      _updateBoardingPin(null);
      _activePlan = null;
      _applyRouteFocus(); // route hidden: bring the other pins back
      return;
    }

    setState(() => _routeDrawingInProgress = true);
    unawaited(_applyRouteFocus()); // hide the other pins so they don't cover the line
    await _drawRouteToDestination(dest);
    if (!mounted || _selectedDestination?.id != dest.id) return; // selection changed meanwhile
    setState(() {
      _routeDrawingInProgress = false;
      _routeDrawnForSelection = true;
    });
    await _redrawPoiMarkers(); // the starting point the route uses stays visible
    // The flythrough re-framed the camera — resync the card's anchor to the marker's new
    // screen position instead of waiting on the next organic camera-change tick.
    await _refreshCardAnchor();
  }

  Future<void> _maybeShowSeaCrossingInfo(_Destination dest) async {
    if (dest.backendId == null) return;
    try {
      // Without a GPS fix no position is sent: the server then decides from the destination alone.
      final pos = _userPosition;
      final seaInfo = await DestinationApiService()
          .getSeaCrossingInfo(dest.backendId!, latitude: pos?.latitude, longitude: pos?.longitude);
      if (!seaInfo.requiresSeaCrossing || !mounted) return;
      final advisories = await AdvisoryApiService().getActiveAdvisories(destinationId: dest.backendId);
      if (!mounted || _selectedDestination?.id != dest.id) return;
      _showSeaCrossingSheet(seaInfo, advisories);
    } catch (_) {
      // Best-effort — Personal mode still works without this panel if the fetch fails.
    }
  }

  /// F11 step 5: screenshots the live map (via the `RepaintBoundary` wrapping the whole screen,
  /// keyed by `_mapCaptureKey`) and opens the OS share sheet so the tourist can save it to
  /// Photos/Files themselves — no gallery-write permission needed, and the sheet works the same
  /// on Android and iOS.
  ///
  /// Replaces the old Mapbox Static Images API call — neither OSRM nor MapLibre offer a free
  /// server-rendered static-map equivalent, so this captures the actual rendered screen instead.
  /// CAVEAT: Android can render the map via "hybrid composition" for platform views (confirmed in
  /// this app's own device logs elsewhere), and a hybrid-composition platform view's pixels are
  /// not always guaranteed to be included in a `RenderRepaintBoundary.toImage()` capture on every
  /// Flutter/Android version — if the shared image ever comes back with a blank map area, that's
  /// the platform-view compositing boundary, not a bug in this method's own logic.
  Future<void> _downloadRouteImage() async {
    if (_currentRoutePoints.length < 2 || _downloadingRouteImage) return;
    setState(() => _downloadingRouteImage = true);
    try {
      final boundary = _mapCaptureKey.currentContext?.findRenderObject();
      Uint8List? bytes;
      if (boundary is RenderRepaintBoundary) {
        final image = await boundary.toImage(pixelRatio: 2.0);
        final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
        bytes = byteData?.buffer.asUint8List();
      }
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

  /// The journey the map card shows for [dest]: the best ranked route from the starting point nearest the tourist
  /// that reaches it (Naval when the location is unknown), priced and timed by the server for the current trip
  /// options — the same journey route selection and the itinerary show.
  Future<MapCardJourney?> _journeyFor(_Destination dest) async {
    final backendId = dest.backendId;
    if (backendId == null || dest.isTransport) return null;
    var origin = 'Naval';
    final pos = _userPosition;
    if (pos != null) {
      final reachable = await RouteApiService().getReachableStartingPoints(
        latitude: pos.latitude,
        longitude: pos.longitude,
        destinationId: backendId,
        limit: 1,
      );
      if (reachable.isNotEmpty) origin = reachable.first.name;
    }
    final routes = await RecommendationApiService().getRankedRoutes(originName: origin, destinationId: backendId);
    return MapCardJourney(origin: origin, route: routes.isEmpty ? null : routes.first);
  }

  void _viewRoutesForSelected() {
    final payload = _pendingRoutePayload;
    if (payload == null) return;
    _clearSelection();
    context.push(AppRouter.routeSelection, extra: payload);
  }

  void _clearSelection() {
    final hadFocus = _routeFocus;
    _applySelectedMarkerState(null);
    _cardAnchorToken++; // discard any in-flight pixelForCoordinate resolve for the old selection
    setState(() {
      _selectedDestination    = null;
      _destinationCardVisible = false;
      _pinOffScreen           = false;
      _cardAnchor             = null;
      _pendingRoutePayload    = null;
      _polylines.clear();
      _currentRoutePoints     = [];
      _currentSeaLines        = [];
      _routeDrawnForSelection = false;
      _routeDrawingInProgress = false;
    });
    _lastRouteAnchorPosition = null;
    _lastRouteAnchorTime     = null;
    _syncPolylines();
    _updateSeaRouteLine(const []);
    _updateApproachLine(const []);
    _updateBoardingPin(null);
    _activePlan = null;
    if (hadFocus) _applyRouteFocus(); // route gone with the selection: bring every pin back
  }

  /// Coalesces any number of `onCameraChangeListener` ticks within one rendered frame into a
  /// single `_refreshCardAnchor` call (a drag/pinch gesture can fire the listener many times per
  /// frame) — the spec's "throttle to the animation frame" requirement.
  bool _anchorRefreshScheduled = false;

  void _scheduleCardAnchorRefresh() {
    if (_anchorRefreshScheduled || _selectedDestination == null) return;
    _anchorRefreshScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _anchorRefreshScheduled = false;
      _refreshCardAnchor();
    });
  }

  /// Recomputes `_cardAnchor` for the current selection's marker screen position. Called once
  /// right before the card first appears, then repeatedly via `_scheduleCardAnchorRefresh` (wired
  /// to `onCameraChangeListener`) to keep it tracking the marker through every subsequent
  /// pan/zoom/rotate/tilt. Token-guarded: the underlying async platform calls can resolve out of
  /// order, so a stale result must never overwrite a newer one.
  /// Hysteresis band (logical px) for hiding/showing the card when its pin crosses the screen edge.
  static const double _cardEdgeBand = 24;

  Future<void> _refreshCardAnchor() async {
    final dest = _selectedDestination;
    final map  = _mapController;
    if (dest == null || map == null) return;

    final token = ++_cardAnchorToken;
    try {
      final px = await map.toScreenLocation(
        maplibre.LatLng(dest.position.latitude, dest.position.longitude),
      );
      if (!mounted || token != _cardAnchorToken || _selectedDestination?.id != dest.id) return;

      // MapLibre's native Android `toScreenLocation` (confirmed by reading the plugin's own
      // Android source, `MapLibreMapController.java`) returns raw PHYSICAL pixels from
      // `Projection.toScreenLocation`, not Flutter's logical/dp pixels — everything else here
      // (`MediaQuery.sizeOf`, `Positioned`, `Offset`) is in logical pixels. Left unconverted, the
      // coordinate comes out ~`devicePixelRatio`x too large on both axes, which made the
      // off-screen check below ALWAYS fire right after a destination was selected (closing the
      // card the instant it opened — the "blink"). iOS's equivalent (`mapView.convert`) already
      // returns UIKit points, which are logical pixels already — no conversion needed there.
      final dpr = !kIsWeb && Platform.isAndroid ? _iconPixelRatio : 1.0;
      final anchorX = px.x.toDouble() / dpr;
      final anchorY = px.y.toDouble() / dpr;

      // The pin is outside the screen: hide the card only. The selection and its route stay — they never depend on
      // where the card could be drawn (B-37). A 24-px band around the edge keeps the card from blinking on and
      // off while the camera moves: it hides only once the pin is that far outside, and comes back only once the pin
      // is that far inside.
      final screenSize = MediaQuery.sizeOf(context);
      final w = screenSize.width, h = screenSize.height;
      final outside = anchorX < -_cardEdgeBand || anchorX > w + _cardEdgeBand ||
          anchorY < -_cardEdgeBand || anchorY > h + _cardEdgeBand;
      final inside = anchorX >= _cardEdgeBand && anchorX <= w - _cardEdgeBand &&
          anchorY >= _cardEdgeBand && anchorY <= h - _cardEdgeBand;
      if (outside) {
        if (!_pinOffScreen) setState(() { _pinOffScreen = true; _cardAnchor = null; });
        return;
      }
      if (_pinOffScreen && !inside) return; // still near the edge: stays hidden until clearly back on screen

      setState(() { _pinOffScreen = false; _cardAnchor = Offset(anchorX, anchorY); });
    } catch (_) {
      // Leave the previous anchor in place — a single failed resolve shouldn't yank the card
      // to the fixed-position fallback mid-gesture.
    }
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
        setState(() {
          _polylines.clear();
          _currentSeaLines = [];
        });
        await _syncPolylines();
        await _updateSeaRouteLine(const []);
      }
    }
  }

  /// "Routes" overview: the real network from the bundled road map — the main road legs revealed
  /// one by one, then every spur from its junction to its destination (green = walk, orange =
  /// tricycle / habal-habal). Each trip is one of these chains: starting point → main road →
  /// junction → spur → destination. (This used to join the user and every destination in list
  /// order with straight lines, which looked like routes but followed no road.)
  Future<void> _animateRouteLines() async {
    final OfflineNetwork network;
    try {
      network = await OfflineNetwork.load();
    } catch (e, st) {
      debugPrint('[Map] _animateRouteLines: network unavailable: $e\n$st');
      return;
    }
    if (!mounted) return;

    _PolylineData line(NetworkSegment s, int i) => _PolylineData(
          id: 'overview_${s.legIds.join('_')}_$i',
          points: s.points,
          color: switch (s.kind) {
            NetworkLegKind.mainRoad => const Color(0xFF1E40AF),
            _ when s.isWalking => const Color(0xFF16A34A),
            _ => const Color(0xFFEA580C),
          },
          width: s.kind == NetworkLegKind.mainRoad ? 5 : 3.5,
        );

    final lines = network.overviewLines;
    final main = lines.where((s) => s.kind == NetworkLegKind.mainRoad).toList();
    final spurs = lines.where((s) => s.kind != NetworkLegKind.mainRoad).toList();
    _polylines.clear();
    for (var i = 0; i < main.length; i++) {
      await Future.delayed(const Duration(milliseconds: 180));
      if (!mounted || !_showRoutes) return;
      _polylines.add(line(main[i], i));
      await _syncPolylines();
    }
    await Future.delayed(const Duration(milliseconds: 180));
    if (!mounted || !_showRoutes) return;
    for (var i = 0; i < spurs.length; i++) {
      _polylines.add(line(spurs[i], i));
    }
    await _syncPolylines();

    // Sea: the boat legs the system's routes use (dashed), each along the lane traced in the admin
    // ("Trace on map"), or port to port until one is traced.
    final seaLegs = await RouteApiService().getSeaLegs();
    if (!mounted || !_showRoutes) return;
    final seaLines = [for (final leg in seaLegs) leg.lane ?? [leg.from, leg.to]];
    _currentSeaLines = seaLines;
    await _updateSeaRouteLine(seaLines);
  }

  // ── Hybrid / Real View mode toggle ──────────────────────────────────────

  Future<void> _onToggleHybridMode() async {
    HapticFeedback.mediumImpact();

    final goingHybrid = !_hybridMode;
    setState(() => _hybridMode = goingHybrid);
    await _mapController?.setStyle(
      goingHybrid ? MapStyle.satelliteOnly : MapStyle.standard,
    );
    // Re-register marker style images — a style change clears custom style images, so the next
    // sync after a style swap needs to re-add them instead of assuming they still exist. Same
    // for every custom source/layer (OpenSeaMap, sea-route) and every existing symbol/line
    // annotation (destinations, POIs, user location, route lines) — all wiped by the swap, so the
    // Dart-side tracking lists must be cleared too or later removes would target stale ids.
    await _allowSymbolOverlap();
    _registeredStyleImages.clear();
    _seamarkLayerAdded = false;
    _seaRouteSourceAdded = false;
    _seaRouteLayerAdded = false;
    _approachSourceAdded = false;
    _approachLayerAdded = false;
    _destinationSymbols.clear();
    _poiSymbols.clear();
    _routeLines.clear();
    _userAnnotation = null;
    await _syncMarkers();
    await _syncPolylines();
    await _addOpenSeaMapLayer();
    await _updateSeaRouteLine(_currentSeaLines);
    await _updateApproachLine(_currentApproachLines);
    _boardingCircle = null; // the style swap wiped it
    await _updateBoardingPin(_boardingPoint);
    _poiDrawn = false;
    await _drawPointsOfInterest();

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
      await _mapController?.animateCamera(
        maplibre.CameraUpdate.newCameraPosition(_initialCamera),
        duration: const Duration(milliseconds: 600),
      );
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

  /// Builds the floating destination card as a screen-space overlay anchored to the tapped
  /// marker's real screen position (`_cardAnchor`, resolved via `pixelForCoordinate` and kept live
  /// by `_refreshCardAnchor`/`onCameraChangeListener`) — NOT a map-space/annotation element, so its
  /// size never scales with zoom. A small triangular tail points at the marker; the whole card
  /// flips to sit below the marker (tail pointing up) instead of above it when there isn't enough
  /// room above to show it without clipping under the status bar.
  List<Widget> _buildDestinationCardWidgets(BuildContext context) {
    final dest = _selectedDestination;
    if (dest == null) return const [];

    final card = _DestinationModal(
      destination:       dest,
      onViewRoutes:      _viewRoutesForSelected,
      onClose:           _clearSelection,
      onDrawRoute:       _drawRouteForSelected,
      routeDrawn:        _routeDrawnForSelection,
      routeDrawing:      _routeDrawingInProgress,
      mapMode:           _mapMode,
      onMapModeChanged:  _setMapMode,
      loadJourney:       _journeyFor,
      linked:            _linkedOf(dest),
      onSwitchListing:   (other) {
        if (other.id != dest.id) _selectDestination(other);
      },
    );

    final anchor = _cardAnchor;
    if (anchor == null) {
      // Fallback: couldn't resolve the marker's screen position — same fixed spot the card
      // always used before anchoring existed.
      return [
        Positioned(left: 14.w, right: 14.w, top: 128.h, child: card),
      ];
    }

    final screenSize = MediaQuery.sizeOf(context);
    // Fixed card footprint — independent of zoom level by construction (this is a Flutter overlay
    // widget positioned in screen pixels, not a Mapbox annotation, so there's nothing tying its
    // size to the map's scale in the first place).
    final cardWidth = math.min(280.w, screenSize.width * 0.85);

    const topSafeMargin         = 100.0;  // below the status bar + back button
    const bottomSafeMargin      = 110.0;  // above the quick-action buttons
    const minCardHeight         = 160.0;
    const maxCardHeightCap      = 360.0;
    const markerVisualHalfSpan  = 34.0;   // approx. half the pin icon's rendered height
    const calloutGap            = 10.0;   // gap between the marker's edge and the tail tip

    final left = (anchor.dx - cardWidth / 2)
        .clamp(14.w, math.max(14.w, screenSize.width - cardWidth - 14.w))
        .toDouble();
    final tailLeft = (anchor.dx - 9.w).clamp(left + 10.w, left + cardWidth - 28.w).toDouble();

    final markerTopY    = anchor.dy - markerVisualHalfSpan.h;
    final markerBottomY = anchor.dy + markerVisualHalfSpan.h;
    final roomAbove      = markerTopY - topSafeMargin.h;
    final placeBelow     = roomAbove < minCardHeight.h;

    if (!placeBelow) {
      // ── Default: card above the marker, tail pointing down ──────────────────
      final bottomMax = screenSize.height - topSafeMargin.h - minCardHeight.h;
      final bottom = (screenSize.height - markerTopY + calloutGap.h)
          .clamp(bottomSafeMargin.h, math.max(bottomSafeMargin.h, bottomMax))
          .toDouble();
      final maxCardHeight = math.min(maxCardHeightCap.h, screenSize.height - bottom - topSafeMargin.h);

      return [
        Positioned(
          left: left,
          width: cardWidth,
          bottom: bottom,
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: maxCardHeight),
            child: SingleChildScrollView(child: card),
          ),
        ),
        Positioned(
          left:   tailLeft,
          bottom: bottom - 8.h,
          child: CustomPaint(size: Size(18.w, 9.h), painter: _CalloutTailPainter()),
        ),
      ];
    }

    // ── Flipped: not enough room above — card below the marker, tail pointing up ──
    final topMax = screenSize.height - bottomSafeMargin.h - minCardHeight.h;
    final top = (markerBottomY + calloutGap.h)
        .clamp(topSafeMargin.h, math.max(topSafeMargin.h, topMax))
        .toDouble();
    final maxCardHeight = math.min(maxCardHeightCap.h, screenSize.height - top - bottomSafeMargin.h);

    return [
      Positioned(
        left: left,
        width: cardWidth,
        top: top,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: maxCardHeight),
          child: SingleChildScrollView(child: card),
        ),
      ),
      Positioned(
        left: tailLeft,
        top:  top - 8.h,
        child: Transform.rotate(
          angle: math.pi,
          child: CustomPaint(size: Size(18.w, 9.h), painter: _CalloutTailPainter()),
        ),
      ),
    ];
  }

  // ── Build ────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final canPop = context.canPop();

    return PopScope(
      // Back with a destination selected (card shown or hidden) deselects it and removes its route; the next back
      // leaves the map.
      canPop: _selectedDestination == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _selectedDestination != null) _clearSelection();
      },
      child: Scaffold(
      body: RepaintBoundary(
        key: _mapCaptureKey,
        child: Stack(
        children: [
          // ── 1. MapLibre Map ──────────────────────────────────────────────────
          AnimatedOpacity(
            opacity:  _mapReady ? 1.0 : 0.0,
            duration: const Duration(milliseconds: 800),
            // Tap handling is wired natively via `onMapClick` below, not a Flutter
            // GestureDetector here — see `_handleMapTapAtPoint`'s doc comment for why.
            child: maplibre.MapLibreMap(
              styleString: MapStyle.standard,
              initialCameraPosition: _initialCamera,
              onMapCreated: _onMapCreated,
              onStyleLoadedCallback: _onStyleLoaded,
              onMapClick: (_, coordinates) => _handleMapTapAtPoint(coordinates),
              // `onMapClick` is suppressed by default for taps that land on a feature (a marker
              // symbol) — only an internal feature-tap event fires. This screen does its own
              // manual Haversine hit-testing in `_handleMapTapAtPoint` for every tap (markers
              // included), so it needs `onMapClick` to fire unconditionally, not just on empty
              // map area.
              featureTapsTriggersMapClick: true,
              // `trackCameraPosition` makes `onCameraMove` fire continuously during a gesture
              // (not just once it ends) — keeps the floating destination card's anchor glued to
              // its marker's real screen position through every pan/zoom/rotate/tilt. Without
              // it, the card would stay frozen where the marker *used* to be.
              trackCameraPosition: true,
              onCameraMove: (_) => _scheduleCardAnchorRefresh(),
            ),
          ),

          // ── 2. Loading / error overlay ─────────────────────────────────────
          if (!_mapReady)
            _LoadingOverlay(hasError: _mapError),

          // ── 3. Top gradient fade + header ──────────────────────────────────
          Positioned(
            top: 0, left: 0, right: 0,
            child: _TopBar(canPop: canPop),
          ),

          // ── 4. Legend of the line colours (top left, collapsible) ─────────────────────
          Positioned(
            top: _controlsTop,
            left: 12.w,
            child: _RouteLegend(activeKinds: _legendKinds()),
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

          // ── 6. Floating quick-action buttons (right side) ──────────────────
          Positioned(
            right:  12.w,
            top:    _controlsTop,
            child: _QuickActions(
              locateActive: _locateActive,
              routesActive: _routesActive,
              hybridActive: _hybridMode,
              mapFilter:    _mapFilter,
              onLocate:     _onLocateMe,
              onRoutes:     _onToggleRoutes,
              onExplore:    _onExploreTap,
              onHybrid:     _onToggleHybridMode,
              onFilterSelected: _applyMapFilter,
            ),
          ),

          // ── 6a. Bottom centre: how to begin the trip (wait by the road / starting point), and — when the phone is
          //        outside Biliran — how to get here. The banner takes no space when it does not apply.
          Positioned(
            left: 14.w,
            right: 14.w,
            bottom: widget.navClearance + 14.h,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_routeDrawnForSelection && (_activePlan?.canSwitchBoarding ?? false)) ...[
                  _boardingSwitch(_activePlan!),
                  SizedBox(height: 8.h),
                ],
                GettingToBiliranBanner(
                  position: _userPosition == null ? null : LatLng(_userPosition!.latitude, _userPosition!.longitude),
                ),
              ],
            ),
          ),

          // ── 6b. F11 step 5 — download the drawn route as an image (Personal Transpo only) ──
          if (widget.initialDestinationId != null && _currentRoutePoints.length >= 2)
            Positioned(
              right: 12.w,
              top:   _controlsTop + 5 * 56.h, // stack below _QuickActions' 5 buttons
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

          // ── 7b. Floating destination card — anchored directly above the tapped marker,
          //        like a map callout, instead of a fixed spot regardless of where the
          //        marker is. Waits for `_destinationCardVisible` (set once the route draw
          //        finishes — see `_selectDestination`) instead of showing the instant a
          //        destination is picked.
          if (_selectedDestination != null && _destinationCardVisible && !_pinOffScreen)
            ..._buildDestinationCardWidgets(context),
        ],
        ),
      ),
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

/// Minimal floating top bar — just the back button. Used to show a "Biliran Island Map" title
/// pill (static branding text, not derived from anything) and a perpetually-cycling "status chip"
/// with its own spinner (simulated/fake activity, not tied to real loading state) — both removed
/// as unnecessary chrome that read as the screen being stuck loading.
/// Legend of the line colours the map draws, collapsed to a small chip. The kinds in the route on the map now are
/// marked so the tourist can tell which colour is which at a glance.
class _RouteLegend extends StatefulWidget {
  const _RouteLegend({required this.activeKinds});
  final Set<RouteLineKind> activeKinds;

  @override
  State<_RouteLegend> createState() => _RouteLegendState();
}

class _RouteLegendState extends State<_RouteLegend> {
  bool _open = false;

  static const _entries = <({RouteLineKind kind, Color color, bool dashed, String label})>[
    (kind: RouteLineKind.road, color: Color(0xFF1E40AF), dashed: false, label: 'Road (bus, van, multicab, car)'),
    (kind: RouteLineKind.walk, color: Color(0xFF16A34A), dashed: false, label: 'Walking'),
    (kind: RouteLineKind.pakyaw, color: Color(0xFFEA580C), dashed: false, label: 'Tricycle / habal-habal (pakyaw)'),
    (kind: RouteLineKind.sea, color: Color(0xFF06B6D4), dashed: true, label: 'Sea (boat)'),
    (kind: RouteLineKind.approach, color: Color(0xFF64748B), dashed: true, label: 'Way to the starting point'),
  ];

  @override
  Widget build(BuildContext context) {
    final shown = widget.activeKinds;
    return Material(
      color: Colors.white,
      elevation: 3,
      borderRadius: BorderRadius.circular(14.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(14.r),
        onTap: () => setState(() => _open = !_open),
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.format_list_bulleted_rounded, size: 16.sp, color: AppColors.primary),
                  SizedBox(width: 6.w),
                  Text('Legend', style: TextStyle(fontSize: 11.5.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
                  SizedBox(width: 4.w),
                  Icon(_open ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 16.sp, color: AppColors.textSecondary),
                ],
              ),
              if (_open) ...[
                SizedBox(height: 6.h),
                for (final e in _entries)
                  Padding(
                    padding: EdgeInsets.only(bottom: 5.h),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: 30.w,
                          height: 6.h,
                          child: CustomPaint(painter: _LegendLinePainter(color: e.color, dashed: e.dashed)),
                        ),
                        SizedBox(width: 8.w),
                        Text(
                          e.label,
                          style: TextStyle(
                            fontSize: 10.5.sp,
                            fontWeight: shown.contains(e.kind) ? FontWeight.w800 : FontWeight.w500,
                            color: shown.contains(e.kind) ? AppColors.textPrimary : AppColors.textSecondary,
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
    );
  }
}

class _LegendLinePainter extends CustomPainter {
  const _LegendLinePainter({required this.color, required this.dashed});
  final Color color;
  final bool dashed;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = size.height * 0.75
      ..strokeCap = StrokeCap.round;
    final y = size.height / 2;
    if (!dashed) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), paint);
      return;
    }
    var x = 0.0;
    while (x < size.width) {
      canvas.drawLine(Offset(x, y), Offset((x + 5).clamp(0, size.width), y), paint);
      x += 9;
    }
  }

  @override
  bool shouldRepaint(_LegendLinePainter old) => old.color != color || old.dashed != dashed;
}

class _TopBar extends StatelessWidget {
  const _TopBar({required this.canPop});
  final bool canPop;

  @override
  Widget build(BuildContext context) {
    if (!canPop) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 50.h, 14.w, 0),
      child: Align(
        alignment: Alignment.topLeft,
        child: GestureDetector(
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
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Callout tail — small triangle pointing from the floating destination card down to its marker
// ─────────────────────────────────────────────────────────────────────────────

class _CalloutTailPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width / 2, size.height)
      ..close();

    // Soft shadow first (matches the card's own drop shadow) so the tail reads as part of the
    // same floating surface, not a separate decal.
    canvas.drawPath(
      path.shift(const Offset(0, 1.5)),
      Paint()
        ..color = Colors.black.withValues(alpha: 0.18)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2),
    );
    canvas.drawPath(path, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_CalloutTailPainter oldDelegate) => false;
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
// Quick actions panel
// ─────────────────────────────────────────────────────────────────────────────

class _QuickActions extends StatelessWidget {
  const _QuickActions({
    required this.locateActive,
    required this.routesActive,
    required this.hybridActive,
    required this.mapFilter,
    required this.onLocate,
    required this.onRoutes,
    required this.onExplore,
    required this.onHybrid,
    required this.onFilterSelected,
  });

  final bool         locateActive;
  final bool         routesActive;
  final bool         hybridActive;
  final _MapFilter   mapFilter;
  final VoidCallback onLocate;
  final VoidCallback onRoutes;
  final VoidCallback onExplore;
  final VoidCallback onHybrid;
  final ValueChanged<_MapFilter> onFilterSelected;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _MapFilterBtn(
          selected: mapFilter,
          onSelected: onFilterSelected,
        ),
        SizedBox(height: 8.h),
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

/// The Go/Eat/Stay filter dropdown, styled to match `_QuickBtn`'s square buttons. Shows the
/// currently selected listing type's icon (or a generic "layers" icon when showing everything)
/// and opens a menu to switch.
class _MapFilterBtn extends StatelessWidget {
  const _MapFilterBtn({required this.selected, required this.onSelected});

  final _MapFilter selected;
  final ValueChanged<_MapFilter> onSelected;

  static const _color = Color(0xFFE11D48); // rose — distinct from the other quick-action colors

  @override
  Widget build(BuildContext context) {
    final active = selected != _MapFilter.all;
    return PopupMenuButton<_MapFilter>(
      tooltip: 'Filter map',
      position: PopupMenuPosition.under,
      offset: const Offset(-8, 8),
      onSelected: onSelected,
      itemBuilder: (context) => _MapFilter.values.map(_filterMenuItem).toList(),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        width:  50.r,
        height: 50.r,
        decoration: BoxDecoration(
          color:        active ? _color : Colors.white,
          borderRadius: BorderRadius.circular(14.r),
          boxShadow: [
            BoxShadow(
              color:      active
                  ? _color.withValues(alpha: 0.38)
                  : Colors.black.withValues(alpha: 0.10),
              blurRadius: active ? 16 : 10,
              offset:     const Offset(0, 4),
            ),
          ],
          border: Border.all(color: active ? _color : Colors.white, width: 1.5),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(selected.icon, color: active ? Colors.white : _color, size: 18.sp),
            SizedBox(height: 2.h),
            Text(active ? selected.label.replaceFirst('Where to ', '') : 'Filter',
                style: TextStyle(
                  color:      active ? Colors.white : AppColors.textSecondary,
                  fontSize:   7.5.sp,
                  fontWeight: FontWeight.w700,
                )),
          ],
        ),
      ),
    ).animate(delay: 440.ms).fade(duration: 350.ms).slideX(begin: 0.2, end: 0);
  }

  PopupMenuItem<_MapFilter> _filterMenuItem(_MapFilter value) {
    final isSelected = value == selected;
    return PopupMenuItem<_MapFilter>(
      value: value,
      child: Row(
        children: [
          Icon(value.icon, size: 18, color: isSelected ? _color : AppColors.textSecondary),
          const SizedBox(width: 10),
          Text(value.label,
              style: TextStyle(
                fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                color:      isSelected ? _color : AppColors.textPrimary,
              )),
        ],
      ),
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
///   • "Preview on Map" (quick on-map polyline) and "Plan My Trip" (full itinerary) CTAs
class _DestinationModal extends StatefulWidget {
  const _DestinationModal({
    required this.destination,
    required this.onViewRoutes,
    required this.onClose,
    required this.onDrawRoute,
    required this.routeDrawn,
    required this.routeDrawing,
    this.mapMode = TransportMode.commute,
    this.onMapModeChanged,
    this.loadJourney,
    this.linked = const [],
    this.onSwitchListing,
  });
  final _Destination destination;

  /// The same place's listings (Go / Eat / Stay, this one included); chips switch the card between them.
  final List<_Destination> linked;
  final ValueChanged<_Destination>? onSwitchListing;

  /// Loads the journey behind the card's fare and "See steps" (null in tests / for transport stops).
  final Future<MapCardJourney?> Function(_Destination destination)? loadJourney;

  /// Commute (public-transport chain) or Personal (own vehicle on the real streets) for "Preview on Map".
  final TransportMode mapMode;
  final ValueChanged<TransportMode>? onMapModeChanged;
  final VoidCallback  onViewRoutes;
  final VoidCallback  onClose;
  // Opt-in on-map route preview (see `_drawRouteForSelected`'s doc comment) — kept separate from
  // `onViewRoutes` (which pushes to the full itinerary/booking flow on another screen).
  final VoidCallback  onDrawRoute;
  final bool          routeDrawn;
  final bool          routeDrawing;

  @override
  State<_DestinationModal> createState() => _DestinationModalState();
}

class _DestinationModalState extends State<_DestinationModal>
    with SingleTickerProviderStateMixin {

  // Real favourite state (account-backed, same store as every other heart in the app) — this
  // card used to keep a local, never-persisted flag that reset every time it reopened.
  bool get _saved => context.watch<SavedDestinationsNotifier>().isSaved(_dest.id);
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
    _journey = _startJourney();
    TripOptions.instance.addListener(_reloadJourney);
  }

  Future<MapCardJourney?>? _journey;

  Future<MapCardJourney?>? _startJourney() {
    final load = widget.loadJourney;
    return load?.call(widget.destination).catchError((Object _) => null);
  }

  /// Passengers / basis changed, or another destination: price again.
  void _reloadJourney() {
    if (!mounted) return;
    final next = _startJourney();
    setState(() {
      _journey = next;
    });
  }

  @override
  void didUpdateWidget(covariant _DestinationModal old) {
    super.didUpdateWidget(old);
    if (old.destination.id != widget.destination.id) _reloadJourney();
  }

  @override
  void dispose() {
    TripOptions.instance.removeListener(_reloadJourney);
    _heartCtrl.dispose();
    super.dispose();
  }

  void _showSteps(RouteOption route) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.75,
        maxChildSize: 0.95,
        builder: (ctx, controller) => SingleChildScrollView(
          controller: controller,
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: RideStepsView(
            key: const Key('map-card-steps'),
            journey: route.journeyFor(),
            destinationName: _dest.name,
          ),
        ),
      ),
    );
  }

  /// The fare for the tourist's passengers and basis, the trip's time, the controls, and "See steps".
  Widget _buildJourney() {
    return FutureBuilder<MapCardJourney?>(
      future: _journey,
      builder: (context, snap) {
        final j = snap.data;
        final loading = _journey != null && snap.connectionState != ConnectionState.done;
        final route = j?.route;
        final journey = route?.journeyFor();
        final String fare;
        if (loading) {
          fare = 'Pricing…';
        } else if (journey != null) {
          fare = journey.total.text;
        } else if (j != null) {
          fare = 'Fare not yet available'; // no route from this starting point yet
        } else {
          fare = _dest.fare;
        }
        final minutes = journey?.totalMinutes;
        final String? from;
        if (journey != null) {
          final start = journey.steps.isNotEmpty ? journey.steps.first.from : j!.origin;
          final who = '${journey.passengers} ${journey.passengers == 1 ? 'person' : 'people'}';
          from = 'From $start · $who, ${journey.basis == 'per_trip' ? 'per trip' : 'per head'}';
        } else if (j != null) {
          from = 'No route from ${j.origin} yet';
        } else {
          from = null;
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: _InfoTile(
                  key:   const Key('map-card-fare'),
                  icon:  Icons.payments_rounded,
                  label: 'Total fare',
                  value: fare,
                  color: AppColors.accent,
                )),
                SizedBox(width: 10.w),
                Expanded(child: _InfoTile(
                  icon:  Icons.access_time_rounded,
                  label: 'Travel Time',
                  value: minutes != null ? durationText(minutes) : _dest.duration,
                  color: AppColors.primary,
                )),
              ],
            ),
            if (from != null) ...[
              SizedBox(height: 6.h),
              Text(
                from,
                key: const Key('map-card-fare-from'),
                style: TextStyle(fontSize: 10.5.sp, color: AppColors.textSecondary),
              ),
            ],
            SizedBox(height: 8.h),
            const TripOptionsBar(key: Key('map-card-trip-options'), compact: true, showTime: false),
            if (route != null && journey != null)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: const Key('map-card-see-steps'),
                  onPressed: () => _showSteps(route),
                  icon: const Icon(Icons.format_list_numbered_rounded, size: 18),
                  label: Text('See steps · ${journey.rides} ride${journey.rides == 1 ? '' : 's'}'),
                ),
              ),
          ],
        );
      },
    );
  }

  Future<void> _toggleSave() async {
    if (!await requireLogin(context, action: 'save destinations to your favourites')) return;
    if (!mounted) return;
    HapticFeedback.selectionClick();
    final messenger = ScaffoldMessenger.maybeOf(context);
    try {
      final nowSaved = await context.read<SavedDestinationsNotifier>().toggle(_dest.id);
      if (messenger != null) {
        AppToast.successOn(messenger, nowSaved ? 'Saved to your favourites.' : 'Removed from your favourites.');
      }
    } catch (_) {
      if (messenger != null) AppToast.errorOn(messenger, 'Could not update your favourites. Check your connection and try again.');
    }
    if (!mounted) return;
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
              // "Higatangan Island · ≈ ₱200.00": the trip total on the always-visible row, from the same journey as the
              // fare tile, so it follows passengers and Per head / Per trip. The name gives way first when space is short.
              child: LayoutBuilder(
                builder: (context, box) => Row(
                key: const Key('map-card-title'),
                children: [
                  Flexible(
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
                  if (widget.loadJourney != null)
                    // The total takes what it needs, up to 60% of the row; the name has the rest.
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6),
                      child: FutureBuilder<MapCardJourney?>(
                      future: _journey,
                      builder: (context, snap) {
                        final done = snap.connectionState == ConnectionState.done;
                        final j = snap.data;
                        final total = !done
                            ? null
                            : j?.route?.journeyFor().total.text ?? (j != null ? 'Fare not yet available' : null);
                        if (total == null) return const SizedBox.shrink();
                        return Text(
                          ' · $total',
                          key: const Key('map-card-title-fare'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize:   12.5.sp,
                            fontWeight: FontWeight.w800,
                            color:      AppColors.accent,
                          ),
                        );
                      },
                      ),
                    ),
                ],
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

  /// Commute | Personal: how "Preview on Map" draws the way there.
  Widget _modeSwitch() {
    Widget option(TransportMode mode, IconData icon, String label, String hint) {
      final selected = widget.mapMode == mode;
      return Expanded(
        child: Semantics(
          button: true,
          selected: selected,
          hint: hint,
          child: GestureDetector(
            onTap: widget.onMapModeChanged == null ? null : () => widget.onMapModeChanged!(mode),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              padding: EdgeInsets.symmetric(vertical: 9.h),
              decoration: BoxDecoration(
                color: selected ? AppColors.primary : Colors.transparent,
                borderRadius: BorderRadius.circular(12.r),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(icon, size: 16.sp, color: selected ? Colors.white : AppColors.textSecondary),
                  SizedBox(width: 6.w),
                  Text(label,
                      style: TextStyle(
                        fontSize: 12.sp,
                        fontWeight: FontWeight.w700,
                        color: selected ? Colors.white : AppColors.textSecondary,
                      )),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      padding: EdgeInsets.all(3.r),
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppColors.divider),
      ),
      child: Row(
        children: [
          option(TransportMode.commute, Icons.directions_bus_rounded, 'Commute',
              'Public transport: starting point, main road, junction and spur'),
          option(TransportMode.personal, Icons.directions_car_rounded, 'Personal',
              'Own vehicle: the real streets from where you are, then the walk'),
        ],
      ),
    );
  }

  /// Compact card for terminals/ports/waiting sheds: just the name, its type and the opt-in
  /// "Preview on Map" button — no photo, description, fare or booking.
  Widget _buildTransportCard() {
    return Material(
      type: MaterialType.transparency,
      child: Container(
        padding: EdgeInsets.fromLTRB(16.w, 14.h, 12.w, 16.h),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(24.r),
          boxShadow: [
            BoxShadow(color: Colors.black.withValues(alpha: 0.30), blurRadius: 28, offset: const Offset(0, 10)),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 40.r,
                  height: 40.r,
                  decoration: BoxDecoration(color: _cat.color.withValues(alpha: 0.15), shape: BoxShape.circle),
                  child: Icon(_cat.icon, color: _cat.color, size: 20.sp),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_dest.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
                      SizedBox(height: 2.h),
                      Text(_dest.tagline,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                    ],
                  ),
                ),
                GestureDetector(
                  onTap: widget.onClose,
                  child: Padding(
                    padding: EdgeInsets.all(6.r),
                    child: Icon(Icons.close_rounded, size: 18.sp, color: AppColors.textSecondary),
                  ),
                ),
              ],
            ),
            SizedBox(height: 12.h),
            _modeSwitch(),
            SizedBox(height: 10.h),
            GestureDetector(
              onTap: widget.routeDrawing ? null : widget.onDrawRoute,
              child: Container(
                height: 46.h,
                margin: EdgeInsets.only(right: 4.w),
                decoration: BoxDecoration(
                  color: widget.routeDrawn ? AppColors.primary.withValues(alpha: 0.10) : AppColors.primary,
                  borderRadius: BorderRadius.circular(14.r),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (widget.routeDrawing)
                      SizedBox(
                        width: 16.sp,
                        height: 16.sp,
                        child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    else
                      Icon(widget.routeDrawn ? Icons.layers_clear_rounded : Icons.alt_route_rounded,
                          color: widget.routeDrawn ? AppColors.primary : Colors.white, size: 18.sp),
                    SizedBox(width: 8.w),
                    Text(
                      widget.routeDrawing
                          ? 'Drawing preview…'
                          : widget.routeDrawn
                              ? 'Hide Map Preview'
                              : 'Preview on Map',
                      style: TextStyle(
                        color: widget.routeDrawn ? AppColors.primary : Colors.white,
                        fontSize: 13.sp,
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
    );
  }

  @override
  Widget build(BuildContext context) {
    // Positioned by the parent (left/right insets, a fixed `top`) — this just needs to cap its own
    // HEIGHT so most of the map (and the route polyline on it) stays visible below the card; width
    // comes entirely from the parent's constraints.
    final maxHeight = MediaQuery.of(context).size.height * 0.40;

    if (_dest.isTransport) return _buildTransportCard();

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
              key:        const Key('map-card-body'),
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

              // ── One place, several listings: Go / Eat / Stay chips switch the card ─────────
              if (widget.linked.length > 1) ...[
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  child: Wrap(
                    key: const Key('map-linked-chips'),
                    spacing: 8.w,
                    children: [
                      for (final l in widget.linked)
                        ChoiceChip(
                          key: Key('map-linked-${l.listingType}'),
                          avatar: Icon(ListingTabs.icon(l.listingType), size: 16.sp,
                              color: l.id == _dest.id ? Colors.white : AppColors.primary),
                          label: Text(ListingTabs.short(l.listingType)),
                          selected: l.id == _dest.id,
                          showCheckmark: false,
                          selectedColor: AppColors.primary,
                          labelStyle: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: l.id == _dest.id ? Colors.white : AppColors.textPrimary,
                          ),
                          onSelected: (_) => widget.onSwitchListing?.call(l),
                        ),
                    ],
                  ),
                ),
                SizedBox(height: 12.h),
              ],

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

              // ── The trip: total fare, time, passengers, See steps ─────────────
              // Above the description, so the total shows without scrolling the card (a long description
              // pushed it out of view, where the lazy list did not even build it).
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                child: _buildJourney(),
              ),

              SizedBox(height: 16.h),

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
                    _modeSwitch(),
                    SizedBox(height: 10.h),
                    // Opt-in: Preview on Map — draws the animated on-map polyline preview only when
                    // the tourist actually wants it, instead of on every tap (see
                    // `_drawRouteForSelected`). Distinct from "Plan My Trip" below, which opens the
                    // full itinerary/transport-option screen.
                    GestureDetector(
                      onTap: widget.routeDrawing ? null : widget.onDrawRoute,
                      child: Container(
                        width:  double.infinity,
                        height: 48.h,
                        margin: EdgeInsets.only(bottom: 10.h),
                        decoration: BoxDecoration(
                          color: widget.routeDrawn
                              ? AppColors.primary.withValues(alpha: 0.10)
                              : Colors.white,
                          borderRadius: BorderRadius.circular(16.r),
                          border: Border.all(
                            color: widget.routeDrawn
                                ? AppColors.primary.withValues(alpha: 0.40)
                                : AppColors.divider,
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            if (widget.routeDrawing)
                              SizedBox(
                                width:  16.sp,
                                height: 16.sp,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: AppColors.primary,
                                ),
                              )
                            else
                              Icon(
                                widget.routeDrawn
                                    ? Icons.layers_clear_rounded
                                    : Icons.alt_route_rounded,
                                color: AppColors.primary,
                                size: 18.sp,
                              ),
                            SizedBox(width: 8.w),
                            Text(
                              widget.routeDrawing
                                  ? 'Drawing preview…'
                                  : widget.routeDrawn
                                      ? 'Hide Map Preview'
                                      : 'Preview on Map',
                              style: TextStyle(
                                color:      AppColors.primary,
                                fontSize:   13.sp,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),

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
                            Text('Plan My Trip',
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
    super.key,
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

/// What the map card shows: the starting point used and its best route (null when none reaches the destination).
class MapCardJourney {
  const MapCardJourney({required this.origin, required this.route});
  final String origin;
  final RouteOption? route;
}
