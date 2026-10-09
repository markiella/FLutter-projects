import '../../../core/network/api_client.dart';
import '../../../data/transport/route_option.dart';

/// RouteApiService
/// Communicates with Node.js Express route endpoints (`/api/v1/routes/*`).
class RouteApiService {
  final ApiClient _apiClient;

  RouteApiService({ApiClient? apiClient}) : _apiClient = apiClient ?? ApiClient();

  /// GET /api/v1/routes?destinationId=
  Future<List<RouteOption>> getRoutesForDestination({required String destinationId, String? originName}) async {
    final Map<String, dynamic> queryParams = {
      'destinationId': destinationId,
    };
    if (originName != null && originName.isNotEmpty) {
      queryParams['originName'] = originName;
    }

    final response = await _apiClient.get(
      '/routes',
      queryParameters: queryParams,
    );

    if (response is List) {
      return response
          .map((item) => RouteOption.fromJson(item as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// Names of all active municipal starting points (the 8 Biliran municipalities, from the real
  /// `StartingPoint` collection) — the full list of origins a tourist can pick from, regardless
  /// of whether a published `Route` exists yet for wherever they're headed.
  ///
  /// Earlier this read distinct `originName` values off `/routes` instead, which meant the picker
  /// could only ever show origins that already had an authored route — in practice just "Naval"
  /// — silently hiding every other real starting point. That was more conservative (never shows a
  /// dead-end pick) but misleading (looked like the other 7 municipalities didn't exist). Showing
  /// the full real list and letting "no route found for this origin" do its job when a pair truly
  /// has no data yet is the more honest tradeoff — it reflects what's actually in the database.
  Future<List<String>> getAvailableOrigins() async {
    // `GET /starting-points` responds `{success, count, data: [...]}`; ApiClient already unwraps
    // the envelope (`data['data'] ?? data`), so what lands here is the plain array itself.
    final response = await _apiClient.get('/starting-points');
    if (response is! List) return [];
    final origins = <String>{};
    for (final item in response) {
      if (item is Map<String, dynamic> && item['status'] == 'active') {
        final name = (item['name'] as String?)?.trim();
        if (name != null && name.isNotEmpty) origins.add(name);
      }
    }
    return origins.toList()..sort();
  }

  /// GET /api/v1/starting-points — the full active list, WITH coordinates (unlike
  /// [getAvailableOrigins], which only keeps the names for the manual chip picker). Used to
  /// populate [StartingPointsCache] for Algorithm 1's offline Haversine fallback.
  Future<List<NearestStartingPointResult>> getAllActiveStartingPointsWithCoords() async {
    final response = await _apiClient.get('/starting-points');
    if (response is! List) return [];
    final results = <NearestStartingPointResult>[];
    for (final item in response) {
      if (item is! Map<String, dynamic> || item['status'] != 'active') continue;
      final name = (item['name'] as String?)?.trim();
      if (name == null || name.isEmpty) continue;
      double? lat, lng;
      final geoJson = item['geoJson'];
      if (geoJson is Map<String, dynamic>) {
        final coords = geoJson['coordinates'];
        if (coords is List && coords.length == 2) {
          lng = (coords[0] as num?)?.toDouble();
          lat = (coords[1] as num?)?.toDouble();
        }
      }
      if (lat == null || lng == null) continue; // no coordinates yet — not a usable candidate
      results.add(NearestStartingPointResult(
        name: name,
        municipality: (item['municipality'] as String?)?.trim() ?? '',
        distanceKm: 0, // not known yet — caller computes this locally
        latitude: lat,
        longitude: lng,
      ));
    }
    return results;
  }

  /// GET /api/v1/routes/:id
  Future<RouteOption?> getRouteById(String id) async {
    final response = await _apiClient.get('/routes/$id');
    if (response is Map<String, dynamic>) {
      return RouteOption.fromJson(response);
    }
    return null;
  }

  /// GET /api/v1/starting-points/nearest?lat=&lng=&destinationId=
  ///
  /// Resolves a live GPS fix to the nearest active municipal starting point, within a server-side
  /// cutoff (the backend never silently snaps to something far away). Returns null — not a thrown
  /// error — when nothing is in range; that is an expected, displayable outcome, not a failure.
  ///
  /// When [destinationId] is given, the backend narrows candidates to starting points that
  /// actually have a published route to that destination — "nearest" otherwise ignores the
  /// destination and can resolve to a terminal with no way to get where the tourist is going.
  Future<NearestStartingPointResult?> getNearestStartingPoint({
    required double latitude,
    required double longitude,
    String? destinationId,
  }) async {
    final queryParams = <String, dynamic>{'lat': latitude, 'lng': longitude};
    if (destinationId != null) queryParams['destinationId'] = destinationId;
    final response = await _apiClient.get(
      '/starting-points/nearest',
      queryParameters: queryParams,
    );
    if (response is! Map<String, dynamic>) return null;
    final pointJson = response['point'];
    if (pointJson is! Map<String, dynamic>) return null;
    final distance = (response['distanceKm'] as num?)?.toDouble();
    if (distance == null) return null;
    final geoJson = pointJson['geoJson'];
    double? lat, lng;
    if (geoJson is Map<String, dynamic>) {
      final coords = geoJson['coordinates'];
      if (coords is List && coords.length == 2) {
        // GeoJSON is [longitude, latitude] — never swap this.
        lng = (coords[0] as num?)?.toDouble();
        lat = (coords[1] as num?)?.toDouble();
      }
    }
    return NearestStartingPointResult(
      name: pointJson['name'] as String? ?? '',
      municipality: pointJson['municipality'] as String? ?? '',
      distanceKm: distance,
      latitude: lat,
      longitude: lng,
    );
  }

  /// GET /api/v1/starting-points/candidates?lat=&lng=&limit=
  ///
  /// Algorithm 1 (F6), steps 1-3: the top [limit] active starting points by straight-line
  /// (Haversine) distance alone — no destination filter, no 3km cutoff. The caller is
  /// responsible for the online/offline refinement step and the cutoff decision; this is just
  /// the raw candidate set.
  Future<List<NearestStartingPointResult>> getNearestCandidates({
    required double latitude,
    required double longitude,
    int limit = 5,
  }) async {
    final response = await _apiClient.get(
      '/starting-points/candidates',
      queryParameters: {'lat': latitude, 'lng': longitude, 'limit': limit},
    );
    if (response is! List) return [];
    final results = <NearestStartingPointResult>[];
    for (final entry in response) {
      if (entry is! Map<String, dynamic>) continue;
      final parsed = _parseCandidate(entry);
      if (parsed != null) results.add(parsed);
    }
    return results;
  }

  static NearestStartingPointResult? _parseCandidate(Map<String, dynamic> entry) {
    final pointJson = entry['point'];
    if (pointJson is! Map<String, dynamic>) return null;
    final distance = (entry['distanceKm'] as num?)?.toDouble();
    if (distance == null) return null;
    double? lat, lng;
    final geoJson = pointJson['geoJson'];
    if (geoJson is Map<String, dynamic>) {
      final coords = geoJson['coordinates'];
      if (coords is List && coords.length == 2) {
        lng = (coords[0] as num?)?.toDouble();
        lat = (coords[1] as num?)?.toDouble();
      }
    }
    return NearestStartingPointResult(
      name: pointJson['name'] as String? ?? '',
      municipality: pointJson['municipality'] as String? ?? '',
      distanceKm: distance,
      latitude: lat,
      longitude: lng,
    );
  }

  /// GET /api/v1/starting-points/reachable?lat=&lng=&destinationId=&limit=
  ///
  /// F6's "no route from {start} to {destination}" recovery list: active starting points that
  /// actually have a route to [destinationId], nearest first. Used when the tourist's chosen
  /// starting point turns out to have no route to where they're going — the app never auto-
  /// switches their origin for them; this just gives them real alternatives to pick from.
  Future<List<NearestStartingPointResult>> getReachableStartingPoints({
    required double latitude,
    required double longitude,
    required String destinationId,
    int limit = 5,
  }) async {
    final response = await _apiClient.get(
      '/starting-points/reachable',
      queryParameters: {
        'lat': latitude,
        'lng': longitude,
        'destinationId': destinationId,
        'limit': limit,
      },
    );
    if (response is! List) return [];
    final results = <NearestStartingPointResult>[];
    for (final entry in response) {
      if (entry is! Map<String, dynamic>) continue;
      final pointJson = entry['point'];
      if (pointJson is! Map<String, dynamic>) continue;
      final distance = (entry['distanceKm'] as num?)?.toDouble();
      if (distance == null) continue;
      double? lat, lng;
      final geoJson = pointJson['geoJson'];
      if (geoJson is Map<String, dynamic>) {
        final coords = geoJson['coordinates'];
        if (coords is List && coords.length == 2) {
          lng = (coords[0] as num?)?.toDouble();
          lat = (coords[1] as num?)?.toDouble();
        }
      }
      results.add(NearestStartingPointResult(
        name: pointJson['name'] as String? ?? '',
        municipality: pointJson['municipality'] as String? ?? '',
        distanceKm: distance,
        latitude: lat,
        longitude: lng,
      ));
    }
    return results;
  }
}

/// A GPS-resolved municipal starting point, plus how far the tourist currently is from it.
class NearestStartingPointResult {
  const NearestStartingPointResult({
    required this.name,
    required this.municipality,
    required this.distanceKm,
    this.latitude,
    this.longitude,
    this.isApprox = false,
  });

  /// Matches a real `Route.originName` string (e.g. "Naval") — safe to use directly as the Commute
  /// origin filter.
  final String name;
  final String municipality;
  final double distanceKm;

  /// The starting point's own coordinates, for drawing a live-location-to-starting-point polyline.
  /// Always present today (the backend only ever resolves to a point that HAS coordinates — see
  /// findNearestStartingPoint's `geoJson: { $ne: null }` filter) but kept nullable defensively.
  final double? latitude;
  final double? longitude;

  /// Algorithm 1 (F6): true when [distanceKm] is still straight-line (Haversine) because the
  /// online Mapbox walking-distance refinement wasn't attempted or failed — the UI labels this
  /// "approx." rather than presenting it as a precise walking distance.
  final bool isApprox;

  NearestStartingPointResult copyWith({double? distanceKm, bool? isApprox}) =>
      NearestStartingPointResult(
        name: name,
        municipality: municipality,
        distanceKm: distanceKm ?? this.distanceKm,
        latitude: latitude,
        longitude: longitude,
        isApprox: isApprox ?? this.isApprox,
      );
}
