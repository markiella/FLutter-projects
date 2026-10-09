import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'route_api_service.dart';

const _kCacheKey = 'biliroute_starting_points_cache';

/// Algorithm 1 (F6): "Get active starting points" has to work whether the tourist is online or
/// not — Haversine distance is computed against this list either way, only the Mapbox
/// walking-distance refinement step depends on connectivity. This caches the full active
/// starting-point list (name, municipality, coordinates) on the device, refreshed whenever a
/// live fetch succeeds, so an offline run still has a real (if possibly stale) list to measure
/// against instead of failing outright.
class StartingPointsCache {
  Future<void> save(List<NearestStartingPointResult> points) async {
    final prefs = await SharedPreferences.getInstance();
    final encoded = points
        .map((p) => {
              'name': p.name,
              'municipality': p.municipality,
              'latitude': p.latitude,
              'longitude': p.longitude,
            })
        .toList();
    await prefs.setString(_kCacheKey, jsonEncode(encoded));
  }

  Future<List<NearestStartingPointResult>> load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kCacheKey);
    if (raw == null) return [];
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded
          .whereType<Map<String, dynamic>>()
          .map((m) => NearestStartingPointResult(
                name: m['name'] as String? ?? '',
                municipality: m['municipality'] as String? ?? '',
                distanceKm: 0,
                latitude: (m['latitude'] as num?)?.toDouble(),
                longitude: (m['longitude'] as num?)?.toDouble(),
              ))
          .where((p) => p.name.isNotEmpty && p.latitude != null && p.longitude != null)
          .toList();
    } catch (_) {
      return []; // corrupt/old-format cache — behave as if there's no cache rather than crash
    }
  }
}
