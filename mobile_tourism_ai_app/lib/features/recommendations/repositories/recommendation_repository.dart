import 'package:flutter/foundation.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart' show LatLng;
import '../../../core/network/api_exception.dart';
import '../../../data/models/destination_model.dart';
import '../../../core/services/offline_network.dart';
import '../../../data/transport/route_option.dart';
import '../../routes/services/kit_chain_steps.dart';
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
  final OfflineNetwork? Function() _network;

  RecommendationStatus _status = RecommendationStatus.idle;
  List<RouteOption> _routes = [];
  Object? _error;

  String? _originName;
  String? _destinationId;
  String? _destinationName;
  String _profile = 'recommended';
  int _requestSeq = 0;
  bool _usedOfflineRoute = false;

  TouristRecommendationRepository({
    RecommendationApiService? apiService,
    OfflineNetwork? Function()? network,
  })  : _apiService = apiService ?? RecommendationApiService(),
        _network = network ?? (() => OfflineNetwork.loadedOrNull);

  /// With no signal the best route is composed on the phone from its saved road network (F13), so the tourist
  /// still gets steps, a fare estimate and a time. Empty when the phone cannot chain this trip either.
  List<RouteOption> _offlineRoutes(String originName, DestinationItem destination) {
    final network = _network();
    if (network == null) return const [];
    final noPin = destination.lat == 0 && destination.lng == 0;
    final route = KitChainSteps.offlineRoute(
      network,
      origin: originName,
      destination: destination.title,
      destinationPosition: noPin ? null : LatLng(destination.lat, destination.lng),
    );
    return route == null ? const [] : [route];
  }

  /// Land routes between a starting point and a destination the bundled road network knows are
  /// rewritten into its chain (starting point → main road → junction → spur → destination); the
  /// server's order, scores and advisories are kept. When the network is not loaded (or anything
  /// fails) the routes stay exactly as the server sent them.
  List<RouteOption> _withNetworkChain(List<RouteOption> routes, String originName, String destinationName) {
    final network = _network();
    if (network == null) return routes;
    try {
      return KitChainSteps.applyAll(routes, network, origin: originName, destination: destinationName);
    } catch (_) {
      return routes;
    }
  }

  // ─── Getters ───────────────────────────────────────────────────────────────

  RecommendationStatus get status => _status;

  /// True when the shown route was worked out on the phone because the server could not be reached.
  bool get usedOfflineRoute => _usedOfflineRoute;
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
      final usable = remote.where((r) => r.segments.isNotEmpty).toList();
      final chained = _withNetworkChain(usable, originName, destination.title);
      _routes = chained;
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
    _usedOfflineRoute = false;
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
      final usable = remote.where((r) => r.segments.isNotEmpty).toList();
      final chained = _withNetworkChain(usable, originName, destination.title);
      _routes = chained;
      _status = _routes.isEmpty ? RecommendationStatus.empty : RecommendationStatus.success;
    } catch (e) {
      if (seq != _requestSeq) return const [];
      final offline = isConnectivityError(e) ? _offlineRoutes(originName, destination) : const <RouteOption>[];
      if (offline.isNotEmpty) {
        _routes = offline;
        _error = null;
        _usedOfflineRoute = true;
        _status = RecommendationStatus.success;
      } else {
        _error = e;
        _status = RecommendationStatus.error;
      }
    }
    notifyListeners();
    return _routes;
  }
}
