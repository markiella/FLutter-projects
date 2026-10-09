import 'package:flutter/foundation.dart';
import '../../../core/network/api_exception.dart';
import '../../../data/models/destination_model.dart';
import '../../../data/transport/route_option.dart';
import '../services/recommendation_api_service.dart';

enum RecommendationStatus { idle, loading, success, empty, error }

/// TouristRecommendationRepository
/// Holds the result of the last `POST /api/v1/recommendations/query` request.
///
/// The backend's ranking and scoring are authoritative: routes are stored in
/// the order returned and are never re-scored, re-ordered or substituted.
/// There is no static fallback — a failure or an empty answer is surfaced as
/// such so the UI can say so honestly.
class TouristRecommendationRepository extends ChangeNotifier {
  final RecommendationApiService _apiService;

  RecommendationStatus _status = RecommendationStatus.idle;
  List<RouteOption> _routes = [];
  Object? _error;

  String? _originName;
  String? _destinationId;
  String? _destinationName;
  String _profile = 'recommended';
  int _requestSeq = 0;

  TouristRecommendationRepository({RecommendationApiService? apiService})
      : _apiService = apiService ?? RecommendationApiService();

  // ─── Getters ───────────────────────────────────────────────────────────────

  RecommendationStatus get status => _status;
  bool get isLoading => _status == RecommendationStatus.loading;

  /// Ranked routes exactly as returned by the backend (best first).
  List<RouteOption> get recommendedRoutes => _routes;
  Object? get error => _error;
  bool get isOffline => _error != null && isConnectivityError(_error!);

  String? get originName => _originName;
  String? get destinationId => _destinationId;
  String? get destinationName => _destinationName;
  String get activePreferenceProfile => _profile;

  /// True when the stored result belongs to this exact origin + destination.
  bool matches({required String originName, required String destinationName}) =>
      _originName == originName && _destinationName == destinationName;

  // ─── Operations ────────────────────────────────────────────────────────────

  Future<List<RouteOption>> fetchRecommendations({
    required DestinationItem destination,
    required String originName,
    String preferenceProfile = 'recommended',
  }) async {
    final seq = ++_requestSeq;
    _status = RecommendationStatus.loading;
    _routes = [];
    _error = null;
    _originName = originName;
    _destinationId = destination.backendId;
    _destinationName = destination.title;
    _profile = preferenceProfile;
    notifyListeners();

    try {
      final backendId = destination.backendId;
      if (backendId == null) {
        // Offline sample destination: the backend cannot know it.
        throw ArgumentError('Destination has no backend id');
      }
      final remote = await _apiService.queryRecommendations(
        originName: originName,
        destinationId: backendId,
        preferenceProfile: preferenceProfile,
      );
      if (seq != _requestSeq) return remote; // a newer request superseded this one
      _routes = remote.where((r) => r.segments.isNotEmpty).toList();
      _status = _routes.isEmpty ? RecommendationStatus.empty : RecommendationStatus.success;
    } catch (e) {
      if (seq != _requestSeq) return const [];
      _error = e;
      _status = RecommendationStatus.error;
    }
    notifyListeners();
    return _routes;
  }

  /// The revised Commute flow's no-preference path (F9): asks the backend for every feasible
  /// route, ranked shortest-time-first with no scoring/weights, instead of the weighted/ranked
  /// `fetchRecommendations`. Stores the full list in the same `_routes`/status shape, so the
  /// first entry is the best route and the rest are F10's alternatives — no separate query.
  Future<List<RouteOption>> fetchDirectRoute({
    required DestinationItem destination,
    required String originName,
    DateTime? travelDate,
  }) async {
    final seq = ++_requestSeq;
    _status = RecommendationStatus.loading;
    _routes = [];
    _error = null;
    _originName = originName;
    _destinationId = destination.backendId;
    _destinationName = destination.title;
    _profile = 'recommended'; // not used by this path — kept for display-only fields' sake
    notifyListeners();

    try {
      final backendId = destination.backendId;
      if (backendId == null) {
        throw ArgumentError('Destination has no backend id');
      }
      final remote = await _apiService.getRankedRoutes(
        originName: originName,
        destinationId: backendId,
        travelDate: travelDate,
      );
      if (seq != _requestSeq) return remote; // a newer request superseded this one
      _routes = remote.where((r) => r.segments.isNotEmpty).toList();
      _status = _routes.isEmpty ? RecommendationStatus.empty : RecommendationStatus.success;
    } catch (e) {
      if (seq != _requestSeq) return const [];
      _error = e;
      _status = RecommendationStatus.error;
    }
    notifyListeners();
    return _routes;
  }
}
