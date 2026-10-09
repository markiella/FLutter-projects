import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

import '../network/mapbox_config.dart';

/// DirectionsService
/// Fetches a REAL, road-following driving route between two points from the Mapbox Directions
/// API — the only source of actual road geometry this app has (neither `google_maps_flutter`
/// nor the BiliRoute backend compute or store routable road geometry; the backend's `Route`
/// documents are pre-authored fare/time summaries, not geometry).
///
/// Every method here is best-effort: on any failure (no token configured, no network, no route
/// found, an unparsable response) it returns null rather than throwing, so callers can always
/// fall back to the existing straight-line polyline instead of breaking the map screen.
class DirectionsService {
  DirectionsService({Dio? dio}) : _dio = dio ?? Dio();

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
    if (!MapboxConfig.isConfigured) return null;

    try {
      final coordsPath =
          '${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}';
      final response = await _dio.get(
        'https://api.mapbox.com/directions/v5/mapbox/driving/$coordsPath',
        queryParameters: {
          'geometries': 'geojson', // plain [lng, lat] pairs — no polyline decoding needed
          'overview':   'full',    // the complete route shape, not a simplified one
          'access_token': MapboxConfig.accessToken,
        },
        options: Options(sendTimeout: const Duration(seconds: 8), receiveTimeout: const Duration(seconds: 8)),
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

  /// Real distance + travel time between [origin] and [destination] for a given Mapbox profile
  /// ('walking' or 'driving') — used by F8's "getting to the starting point" picker. Returns null
  /// on any failure (no token, offline, no route found), so callers fall back to the straight-
  /// line × detour-factor estimate instead of breaking the picker.
  Future<DirectionsSummary?> getRouteSummary({
    required LatLng origin,
    required LatLng destination,
    required String profile,
  }) async {
    if (!MapboxConfig.isConfigured) return null;

    try {
      final coordsPath =
          '${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}';
      final response = await _dio.get(
        'https://api.mapbox.com/directions/v5/mapbox/$profile/$coordsPath',
        queryParameters: {
          'overview': 'false', // only need distance/duration, not the geometry
          'access_token': MapboxConfig.accessToken,
        },
        options: Options(sendTimeout: const Duration(seconds: 8), receiveTimeout: const Duration(seconds: 8)),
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
  /// F11 step 5: "the tourist can download the route as an image." Fetches a Mapbox Static
  /// Images API snapshot of [points] (a driving route or a straight sea-crossing line — either
  /// works, this just draws whatever points it's given) as PNG bytes, or null on any failure.
  ///
  /// The polyline is downsampled to [maxOverlayPoints] before encoding — Mapbox's static-image
  /// URL has a practical length limit, and a real driving route can have hundreds of points.
  Future<Uint8List?> getStaticRouteImage({
    required List<LatLng> points,
    int width = 600,
    int height = 400,
    int maxOverlayPoints = 100,
  }) async {
    if (!MapboxConfig.isConfigured || points.length < 2) return null;

    try {
      final sampled = _downsample(points, maxOverlayPoints);
      final encoded = Uri.encodeComponent(_encodePolyline(sampled));
      final overlay = 'path-4+1E40AF-0.9($encoded)';
      final url = 'https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/'
          '$overlay/auto/${width}x$height@2x';

      final response = await _dio.get<List<int>>(
        url,
        queryParameters: {'access_token': MapboxConfig.accessToken, 'padding': 40},
        options: Options(
          responseType: ResponseType.bytes,
          sendTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 10),
        ),
      );
      final data = response.data;
      if (data == null || data.isEmpty) return null;
      return Uint8List.fromList(data);
    } catch (_) {
      return null;
    }
  }

  static List<LatLng> _downsample(List<LatLng> points, int maxPoints) {
    if (points.length <= maxPoints) return points;
    final step = points.length / maxPoints;
    final result = <LatLng>[];
    for (var i = 0.0; i < points.length; i += step) {
      result.add(points[i.floor()]);
    }
    if (result.last != points.last) result.add(points.last);
    return result;
  }

  /// Standard Google/Mapbox polyline encoding (precision 5) — `points` in (lat, lng) order.
  static String _encodePolyline(List<LatLng> points) {
    final buffer = StringBuffer();
    var prevLat = 0, prevLng = 0;
    for (final p in points) {
      final lat = (p.latitude * 1e5).round();
      final lng = (p.longitude * 1e5).round();
      _encodeValue(lat - prevLat, buffer);
      _encodeValue(lng - prevLng, buffer);
      prevLat = lat;
      prevLng = lng;
    }
    return buffer.toString();
  }

  static void _encodeValue(int value, StringBuffer buffer) {
    var v = value < 0 ? ~(value << 1) : (value << 1);
    while (v >= 0x20) {
      buffer.writeCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    buffer.writeCharCode(v + 63);
  }
}

/// Plain distance + travel time result from [DirectionsService.getRouteSummary].
class DirectionsSummary {
  const DirectionsSummary({required this.distanceMeters, required this.durationSeconds});
  final double distanceMeters;
  final double durationSeconds;
}
