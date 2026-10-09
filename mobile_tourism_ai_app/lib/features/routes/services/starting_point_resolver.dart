import 'dart:async';

import 'package:geolocator/geolocator.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;

import '../../../core/services/directions_service.dart';
import 'route_api_service.dart';
import 'starting_points_cache.dart';

/// Algorithm 1 (F6) in full: top-5 Haversine candidates, online Mapbox walking-distance
/// refinement, 3km auto-suggest threshold. See the `BiliRoute F1-F18 Implementation Summary`
/// doc / methodology chapter for the exact flow this follows.
class StartingPointResolution {
  const StartingPointResolution({required this.candidates, this.autoSuggested});

  /// Up to 5 candidates, nearest first by whichever distance was actually used (walking when
  /// refined online, Haversine otherwise — [NearestStartingPointResult.isApprox] says which).
  final List<NearestStartingPointResult> candidates;

  /// The candidate to auto-suggest, or null when the nearest is farther than 3km (the tourist
  /// must choose manually from [candidates] in that case).
  final NearestStartingPointResult? autoSuggested;
}

class StartingPointResolver {
  StartingPointResolver({
    RouteApiService? routeApi,
    DirectionsService? directions,
    StartingPointsCache? cache,
  })  : _routeApi = routeApi ?? RouteApiService(),
        _directions = directions ?? DirectionsService(),
        _cache = cache ?? StartingPointsCache();

  final RouteApiService _routeApi;
  final DirectionsService _directions;
  final StartingPointsCache _cache;

  static const _autoSuggestThresholdKm = 3.0;
  static const _candidateCount = 5;

  Future<StartingPointResolution> resolve({required double latitude, required double longitude}) async {
    List<NearestStartingPointResult> candidates;
    var online = true;

    try {
      // Online path: the backend does the Haversine sort + top-5 slice server-side. A successful
      // call here also means we have a live connection, so this is also the moment to refresh
      // the offline cache for next time.
      candidates = await _routeApi.getNearestCandidates(latitude: latitude, longitude: longitude, limit: _candidateCount);
      if (candidates.isEmpty) {
        online = false; // treat "nothing came back" the same as unreachable — fall through to cache
      } else {
        unawaited(_refreshCache(latitude, longitude));
      }
    } catch (_) {
      online = false;
      candidates = [];
    }

    if (!online || candidates.isEmpty) {
      candidates = await _haversineFromCache(latitude, longitude);
      candidates = candidates.map((c) => c.copyWith(isApprox: true)).toList();
    } else if (online) {
      candidates = await _refineWithWalkingDistance(latitude, longitude, candidates);
    }

    if (candidates.isEmpty) {
      return const StartingPointResolution(candidates: []);
    }

    final best = candidates.first;
    final autoSuggested = best.distanceKm <= _autoSuggestThresholdKm ? best : null;
    return StartingPointResolution(candidates: candidates, autoSuggested: autoSuggested);
  }

  /// Re-orders [candidates] by real Mapbox walking distance. Falls back to the original
  /// Haversine order (marked `isApprox`) if the Mapbox calls fail — e.g. no token configured, or
  /// a network blip right after the candidates call itself succeeded.
  Future<List<NearestStartingPointResult>> _refineWithWalkingDistance(
    double latitude,
    double longitude,
    List<NearestStartingPointResult> candidates,
  ) async {
    final withDistances = await Future.wait(candidates.map((c) async {
      if (c.latitude == null || c.longitude == null) return null;
      final summary = await _directions.getRouteSummary(
        origin: LatLng(latitude, longitude),
        destination: LatLng(c.latitude!, c.longitude!),
        profile: 'walking',
      );
      if (summary == null) return null;
      return c.copyWith(distanceKm: summary.distanceMeters / 1000, isApprox: false);
    }));

    if (withDistances.any((c) => c == null)) {
      // At least one refinement failed — don't present a half-refined, half-Haversine list as
      // if it were all walking distance. Keep the original Haversine order, labelled approx.
      return candidates.map((c) => c.copyWith(isApprox: true)).toList();
    }

    final refined = withDistances.whereType<NearestStartingPointResult>().toList();
    refined.sort((a, b) => a.distanceKm.compareTo(b.distanceKm));
    return refined;
  }

  Future<void> _refreshCache(double latitude, double longitude) async {
    try {
      final all = await _routeApi.getAllActiveStartingPointsWithCoords();
      if (all.isNotEmpty) await _cache.save(all);
    } catch (_) {
      // Best-effort — a failed cache refresh just means next offline run uses an older snapshot.
    }
  }

  Future<List<NearestStartingPointResult>> _haversineFromCache(double latitude, double longitude) async {
    final cached = await _cache.load();
    if (cached.isEmpty) return [];
    final withDistances = cached.map((p) {
      final meters = Geolocator.distanceBetween(latitude, longitude, p.latitude!, p.longitude!);
      return p.copyWith(distanceKm: meters / 1000);
    }).toList();
    withDistances.sort((a, b) => a.distanceKm.compareTo(b.distanceKm));
    return withDistances.take(_candidateCount).toList();
  }
}
