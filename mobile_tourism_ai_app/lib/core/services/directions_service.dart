import 'package:dio/dio.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

/// DirectionsService
/// Fetches a REAL, road-following driving route between two points from the OSRM server the admin set
/// (starting value: the free public demo server `router.project-osrm.org`) — the instructor-specified routing engine, and the
/// only source of actual road geometry this app has (neither `google_maps_flutter` nor the
/// BiliRoute backend compute or store routable road geometry; the backend's `Route` documents
/// are pre-authored fare/time summaries, not geometry). No API key/token needed.
///
/// Driving distances come from that demo server, which only has the car profile loaded. Walking
/// distances come from the free OpenStreetMap (FOSSGIS) foot server, which really models footpaths
/// (a pedestrian never takes a one-way-street detour), so the two differ where they should. If
/// either server is unreachable the method returns null and callers fall back to the offline
/// straight-line estimate, labelled "straight-line distance", as the thesis requires.
///
/// Every method here is best-effort: on any failure (no network, no route found, an unparsable
/// response) it returns null rather than throwing, so callers can always fall back to the
/// existing straight-line polyline instead of breaking the map screen.
class DirectionsService {
  DirectionsService({Dio? dio}) : _dio = dio ?? Dio();

  /// The routing servers the app asks. These are the starting values; the admin's "Driving server" and "Walking
  /// server" (Recommendations → Algorithm parameters) replace them once the app has fetched the parameters, so a
  /// self-hosted OSRM needs no app release. [applyServers] is the only writer.
  static String drivingBaseUrl = 'https://router.project-osrm.org';
  static String drivingProfile = 'driving';
  static String walkingBaseUrl = 'https://routing.openstreetmap.de/routed-foot';
  static String walkingProfile = 'foot';

  /// Takes the `osrm` block of the public parameters; ignores anything that is not a web address.
  static void applyServers(Map<dynamic, dynamic> osrm) {
    String? url(String key) {
      final v = (osrm[key] as String?)?.trim().replaceAll(RegExp(r'/+$'), '');
      return v != null && (v.startsWith('http://') || v.startsWith('https://')) ? v : null;
    }

    String? word(String key) {
      final v = (osrm[key] as String?)?.trim();
      return v != null && v.isNotEmpty ? v : null;
    }

    drivingBaseUrl = url('drivingBaseUrl') ?? drivingBaseUrl;
    walkingBaseUrl = url('walkingBaseUrl') ?? walkingBaseUrl;
    drivingProfile = word('drivingProfile') ?? drivingProfile;
    walkingProfile = word('walkingProfile') ?? walkingProfile;
  }

  static String _routeUrl(bool walking, String coordsPath) => walking
      ? '$walkingBaseUrl/route/v1/$walkingProfile/$coordsPath'
      : '$drivingBaseUrl/route/v1/$drivingProfile/$coordsPath';

  static const _userAgent = 'BiliRoute-Thesis/1.0 (biliroute-api)'; // OSRM's fair-use ask

  final Dio _dio;

  /// Returns the full ordered list of [LatLng] points tracing a real driving road route from
  /// [origin] to [destination], or null if one couldn't be fetched for any reason.
  ///
  /// Only meaningful for land-reachable destinations — there is no "driving route" across open
  /// water, so callers must not use this for island/boat-only destinations (the existing
  /// straight + dashed sea-crossing styling already represents those honestly as an
  /// approximation, which this does not change).
  Future<List<LatLng>?> getDrivingRoute({
    required LatLng origin,
    required LatLng destination,
  }) async {
    try {
      final coordsPath =
          '${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}';
      final response = await _dio.get(
        _routeUrl(false, coordsPath),
        queryParameters: {
          'geometries': 'geojson', // plain [lng, lat] pairs — no polyline decoding needed
          'overview':   'full',    // the complete route shape, not a simplified one
        },
        options: Options(
          headers: {'User-Agent': _userAgent},
          sendTimeout: const Duration(seconds: 8),
          receiveTimeout: const Duration(seconds: 8),
        ),
      );

      final data = response.data;
      if (data is! Map) return null;
      final routes = data['routes'];
      if (routes is! List || routes.isEmpty) return null;
      final geometry = routes.first is Map ? (routes.first as Map)['geometry'] : null;
      final coordinates = geometry is Map ? geometry['coordinates'] : null;
      if (coordinates is! List || coordinates.length < 2) return null;

      final points = <LatLng>[];
      for (final c in coordinates) {
        if (c is! List || c.length < 2) continue;
        final lng = (c[0] as num?)?.toDouble();
        final lat = (c[1] as num?)?.toDouble();
        if (lng == null || lat == null) continue;
        points.add(LatLng(lat, lng)); // GeoJSON is [lng, lat] — never swap this
      }
      return points.length >= 2 ? points : null;
    } catch (_) {
      return null;
    }
  }

  /// The road-following line from [origin] to [destination] with its length and time: by car on the OSRM demo
  /// server (follows real streets and one-way rules), or on foot on the OpenStreetMap foot server when
  /// [walking]. Null on any failure (offline, no route), so callers fall back to an approximate line.
  Future<DirectionsRoute?> getRouteLine({
    required LatLng origin,
    required LatLng destination,
    bool walking = false,
  }) async {
    try {
      final coordsPath =
          '${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}';
      final response = await _dio.get(
        _routeUrl(walking, coordsPath),
        queryParameters: {'geometries': 'geojson', 'overview': 'full'},
        options: Options(
          headers: {'User-Agent': _userAgent},
          sendTimeout: const Duration(seconds: 8),
          receiveTimeout: const Duration(seconds: 8),
        ),
      );
      final data = response.data;
      if (data is! Map) return null;
      final routes = data['routes'];
      if (routes is! List || routes.isEmpty || routes.first is! Map) return null;
      final route = routes.first as Map;
      final geometry = route['geometry'];
      final coordinates = geometry is Map ? geometry['coordinates'] : null;
      if (coordinates is! List) return null;
      final points = <LatLng>[];
      for (final c in coordinates) {
        if (c is! List || c.length < 2) continue;
        final lng = (c[0] as num?)?.toDouble();
        final lat = (c[1] as num?)?.toDouble();
        if (lng == null || lat == null) continue;
        points.add(LatLng(lat, lng)); // GeoJSON is [lng, lat]
      }
      if (points.length < 2) return null;
      return DirectionsRoute(
        points: points,
        distanceMeters: (route['distance'] as num?)?.toDouble() ?? 0,
        durationSeconds: (route['duration'] as num?)?.toDouble() ?? 0,
      );
    } catch (_) {
      return null;
    }
  }

  /// Real distance + travel time between [origin] and [destination] for a given profile
  /// ('walking' or 'driving') — used by F8's "getting to the starting point" picker. Returns null
  /// on any failure (offline, no route found) so callers fall back to the straight-line estimate
  /// instead of breaking the picker. Only the distance is meant to be used: the thesis computes
  /// time as distance ÷ the mode's speed v(m), not from the server's own duration.
  Future<DirectionsSummary?> getRouteSummary({
    required LatLng origin,
    required LatLng destination,
    required String profile,
  }) async {
    final walking = profile == 'walking';

    try {
      final coordsPath =
          '${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}';
      final response = await _dio.get(
        _routeUrl(walking, coordsPath),
        queryParameters: {
          'overview': 'false', // only need distance/duration, not the geometry
        },
        options: Options(
          headers: {'User-Agent': _userAgent},
          sendTimeout: const Duration(seconds: 8),
          receiveTimeout: const Duration(seconds: 8),
        ),
      );

      final data = response.data;
      if (data is! Map) return null;
      final routes = data['routes'];
      if (routes is! List || routes.isEmpty) return null;
      final route = routes.first;
      if (route is! Map) return null;
      final distance = (route['distance'] as num?)?.toDouble();
      final duration = (route['duration'] as num?)?.toDouble();
      if (distance == null || duration == null) return null;
      return DirectionsSummary(distanceMeters: distance, durationSeconds: duration);
    } catch (_) {
      return null;
    }
  }
}

/// A road-following line with its length and travel time, from [DirectionsService.getRouteLine].
class DirectionsRoute {
  const DirectionsRoute({required this.points, required this.distanceMeters, required this.durationSeconds});
  final List<LatLng> points;
  final double distanceMeters;
  final double durationSeconds;
}

/// Plain distance + travel time result from [DirectionsService.getRouteSummary].
class DirectionsSummary {
  const DirectionsSummary({required this.distanceMeters, required this.durationSeconds});
  final double distanceMeters;
  final double durationSeconds;
}
