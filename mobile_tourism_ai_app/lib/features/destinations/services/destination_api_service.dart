import '../../../core/network/api_client.dart';
import '../../../core/services/json_list_cache.dart';
import '../../../data/models/destination_model.dart';

/// DestinationApiService
/// Interacts with Node.js Express destination endpoints (`/api/v1/destinations/*`).
class DestinationApiService {
  final ApiClient _apiClient;
  final JsonListCache _cache;

  DestinationApiService({ApiClient? apiClient, JsonListCache? cache})
      : _apiClient = apiClient ?? ApiClient(),
        _cache = cache ?? JsonListCache();

  /// The saved copy is kept per listing type ('Go' when none is given, like the backend).
  static String _cacheKey(String? listingType) =>
      'destinations_${(listingType == null || listingType.isEmpty) ? 'Go' : listingType}';

  /// The last published list this phone received for [listingType], or an empty list when none was saved.
  /// What the app shows when the server cannot be reached; it is real server data, never a built-in sample.
  Future<List<DestinationItem>> getCachedDestinations({String? listingType}) async {
    final saved = await _cache.load(_cacheKey(listingType));
    return saved.map(DestinationItem.fromJson).toList();
  }

  /// GET /api/v1/destinations
  /// Returns all published destinations from MongoDB. `listingType` defaults to 'Go' on the
  /// backend when omitted (protects the Home screen's existing Go-only feed) — pass it
  /// explicitly ('Eat'/'Stay') for callers that need the other listing types, e.g. the map.
  Future<List<DestinationItem>> getPublishedDestinations({String? category, String? search, String? listingType}) async {
    final Map<String, dynamic> queryParams = {};
    if (category != null && category.isNotEmpty) queryParams['category'] = category;
    if (search != null && search.isNotEmpty) queryParams['search'] = search;
    if (listingType != null && listingType.isNotEmpty) queryParams['listingType'] = listingType;

    final response = await _apiClient.get(
      '/destinations',
      queryParameters: queryParams,
    );

    if (response is List) {
      // Only the unfiltered list is saved, so the saved copy is always the whole published list.
      if (queryParams.keys.every((k) => k == 'listingType')) {
        await _cache.save(_cacheKey(listingType), response);
      }
      return response
          .map((item) => DestinationItem.fromJson(item as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// GET /api/v1/destinations/:slug
  Future<DestinationItem?> getDestinationBySlug(String slug) async {
    final response = await _apiClient.get('/destinations/$slug');
    if (response is Map<String, dynamic>) {
      return DestinationItem.fromJson(response);
    }
    return null;
  }

  /// GET /api/v1/destinations/category/:category
  Future<List<DestinationItem>> getDestinationsByCategory(String category) async {
    final response = await _apiClient.get('/destinations/category/$category');
    if (response is List) {
      return response
          .map((item) => DestinationItem.fromJson(item as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// GET /api/v1/destinations/nearby?lng=&lat=&maxDistanceMeters=
  /// GeoJSON 2dsphere proximity search
  Future<List<DestinationItem>> getNearbyDestinations({
    required double latitude,
    required double longitude,
    int maxDistanceMeters = 50000,
  }) async {
    final response = await _apiClient.get(
      '/destinations/nearby',
      queryParameters: {
        'lng': longitude,
        'lat': latitude,
        'maxDistanceMeters': maxDistanceMeters,
      },
    );

    if (response is List) {
      return response
          .map((item) => DestinationItem.fromJson(item as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// GET /api/v1/destinations/:id/sea-crossing
  /// Whether the tourist needs a boat to reach this destination: only when they are on different islands. Pass the
  /// tourist's position when it is known; without it (no GPS) the server decides from the destination alone and never
  /// guesses the tourist's island.
  Future<SeaCrossingInfo> getSeaCrossingInfo(String destinationId, {double? latitude, double? longitude}) async {
    final response = await _apiClient.get(
      '/destinations/$destinationId/sea-crossing',
      queryParameters: latitude != null && longitude != null ? {'lat': latitude, 'lng': longitude} : null,
    );
    if (response is Map<String, dynamic>) {
      return SeaCrossingInfo.fromJson(response);
    }
    return const SeaCrossingInfo(requiresSeaCrossing: false, portName: null, legs: []);
  }
}

/// A sea-crossing leg's fare/duration/provider info, surfaced from a real Commute `Route`'s boat
/// step — see [DestinationApiService.getSeaCrossingInfo].
class SeaCrossingLeg {
  const SeaCrossingLeg({
    required this.fromName,
    required this.toName,
    required this.transportMode,
    required this.farePHP,
    required this.fareIsNegotiable,
    required this.durationMinutes,
    this.providerName,
    this.providerVerified = false,
    this.providerContactNumber,
    this.scheduleDepartureTimes,
    this.scheduleOperatingDays,
  });

  final String fromName;
  final String toName;
  final String transportMode;
  final int farePHP;
  final bool fareIsNegotiable;
  final int durationMinutes;
  final String? providerName;
  final bool providerVerified;
  final String? providerContactNumber;
  final List<String>? scheduleDepartureTimes;
  final List<String>? scheduleOperatingDays;

  String get fareLabel => fareIsNegotiable ? 'Fare varies' : '₱$farePHP';

  factory SeaCrossingLeg.fromJson(Map<String, dynamic> json) => SeaCrossingLeg(
        fromName: json['fromName'] as String? ?? '',
        toName: json['toName'] as String? ?? '',
        transportMode: json['transportMode'] as String? ?? '',
        farePHP: (json['farePHP'] as num?)?.toInt() ?? 0,
        fareIsNegotiable: json['fareIsNegotiable'] as bool? ?? false,
        durationMinutes: (json['durationMinutes'] as num?)?.toInt() ?? 0,
        providerName: json['providerName'] as String?,
        providerVerified: json['providerVerified'] as bool? ?? false,
        providerContactNumber: json['providerContactNumber'] as String?,
        scheduleDepartureTimes: (json['scheduleDepartureTimes'] as List?)?.map((e) => e.toString()).toList(),
        scheduleOperatingDays: (json['scheduleOperatingDays'] as List?)?.map((e) => e.toString()).toList(),
      );
}

class SeaCrossingInfo {
  const SeaCrossingInfo({
    required this.requiresSeaCrossing,
    required this.portName,
    required this.legs,
    this.touristIsland,
    this.destinationIsland,
  });

  /// True only when the tourist and the destination are on different islands (the server's `needsBoat`).
  final bool requiresSeaCrossing;
  final String? touristIsland;
  final String? destinationIsland;
  final String? portName;
  final List<SeaCrossingLeg> legs;

  factory SeaCrossingInfo.fromJson(Map<String, dynamic> json) {
    final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
    final legsJson = data['legs'] as List?;
    return SeaCrossingInfo(
      requiresSeaCrossing: data['needsBoat'] as bool? ?? data['requiresSeaCrossing'] as bool? ?? false,
      touristIsland: data['touristIsland'] as String?,
      destinationIsland: data['destinationIsland'] as String?,
      portName: data['portName'] as String?,
      legs: legsJson?.whereType<Map<String, dynamic>>().map(SeaCrossingLeg.fromJson).toList() ?? const [],
    );
  }
}
