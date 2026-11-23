import 'package:flutter/foundation.dart';
import '../../../core/services/offline_network.dart';
import '../../../data/models/destination_model.dart';
import '../../../data/transport/route_option.dart';
import '../../../data/transport/transport_provider_model.dart';
import '../../../data/transport/transport_schedule_model.dart';
import '../../recommendations/services/recommendation_api_service.dart';
import '../services/kit_chain_steps.dart';
import '../services/route_api_service.dart';
import '../services/transport_provider_api_service.dart';
import '../services/transport_schedule_api_service.dart';

/// TouristRouteRepository
/// Central state manager for route recommendations, transport providers, and schedules.
/// Fetches from the API only; when the server cannot be reached the list is empty and [isUsingFallback] is true
/// (the screens then offer a retry, and the on-phone road network answers where it can).
class TouristRouteRepository extends ChangeNotifier {
  final RouteApiService _routeApiService;
  final TransportProviderApiService _providerApiService;
  final TransportScheduleApiService _scheduleApiService;

  List<RouteOption> _routeOptions = [];
  List<TransportProviderModel> _providers = [];
  List<TransportScheduleModel> _schedules = [];

  bool _isLoading = false;
  String? _errorMessage;
  bool _isUsingFallback = false;

  TouristRouteRepository({
    RouteApiService? routeApiService,
    TransportProviderApiService? providerApiService,
    TransportScheduleApiService? scheduleApiService,
  })  : _routeApiService = routeApiService ?? RouteApiService(),
        _providerApiService = providerApiService ?? TransportProviderApiService(),
        _scheduleApiService = scheduleApiService ?? TransportScheduleApiService();

  // ─── Getters ───────────────────────────────────────────────────────────────

  List<RouteOption> get routeOptions => _routeOptions;
  List<TransportProviderModel> get providers => _providers;
  List<TransportScheduleModel> get schedules => _schedules;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  bool get isUsingFallback => _isUsingFallback;

  // ─── Route Operations ──────────────────────────────────────────────────────

  /// Fetch routes for a destination from the API
  Future<List<RouteOption>> fetchRoutesForDestination({
    required DestinationItem destination,
    String? originName,
  }) async {
    _setLoading(true);
    _clearError();

    try {
      final destinationId = destination.backendId ?? (throw ArgumentError('Destination has no backend id'));
      // With a starting point, the ranked journeys: the same rides, labels, fares and times as the itinerary
      // (connecting ride from the point, per-ride fares for the chosen passengers, departure and arrival times).
      final remoteRoutes = (originName != null && originName.isNotEmpty)
          ? await RecommendationApiService().getRankedRoutes(originName: originName, destinationId: destinationId)
          : await _routeApiService.getRoutesForDestination(destinationId: destinationId, originName: originName);

      if (remoteRoutes.isNotEmpty) {
        // Same chain as the result screen shows (starting point → main road → junction → spur),
        // so the list and the result agree; unchanged when the network is not loaded or cannot
        // chain this pair.
        final network = OfflineNetwork.loadedOrNull;
        _routeOptions = (network == null || originName == null || originName.isEmpty)
            ? remoteRoutes
            : KitChainSteps.applyAll(remoteRoutes, network, origin: originName, destination: destination.title);
        _isUsingFallback = false;
      } else {
        // The server answered: no route exists for this pair. Nothing is made up in its place.
        _routeOptions = [];
        _isUsingFallback = false;
      }
    } catch (e) {
      // The server could not be reached: no routes, and the screen shows its retry state.
      _routeOptions = [];
      _isUsingFallback = true;
      _errorMessage = 'Could not load routes ($e)';
    } finally {
      _setLoading(false);
    }

    return _routeOptions;
  }

  /// Get single route by ID
  Future<RouteOption?> fetchRoute(String routeId) async {
    try {
      final remote = await _routeApiService.getRouteById(routeId);
      if (remote != null) return remote;
    } catch (_) {}

    // Fallback lookup
    try {
      return _routeOptions.firstWhere((r) => r.id == routeId);
    } catch (_) {
      return null;
    }
  }

  // ─── Provider Operations ───────────────────────────────────────────────────

  /// Fetch verified transport providers
  Future<List<TransportProviderModel>> fetchProviders({String? type}) async {
    _setLoading(true);
    _clearError();

    try {
      final remoteProviders = await _providerApiService.getVerifiedProviders(type: type);
      _providers = remoteProviders;
      _isUsingFallback = false;
    } catch (e) {
      _errorMessage = 'Unable to fetch transport providers ($e)';
      _isUsingFallback = true;
    } finally {
      _setLoading(false);
    }

    return _providers;
  }

  /// Get single transport provider by ID
  Future<TransportProviderModel?> fetchProvider(String providerId) async {
    try {
      return await _providerApiService.getProviderById(providerId);
    } catch (e) {
      _errorMessage = 'Unable to fetch provider details ($e)';
      return null;
    }
  }

  // ─── Schedule Operations ───────────────────────────────────────────────────

  /// Fetch departure schedules for a route step
  Future<List<TransportScheduleModel>> fetchSchedulesForRoute({
    required String routeId,
    String? providerId,
  }) async {
    _setLoading(true);
    _clearError();

    try {
      final remoteSchedules = await _scheduleApiService.getSchedulesForRoute(
        routeId: routeId,
        providerId: providerId,
      );
      _schedules = remoteSchedules;
      _isUsingFallback = false;
    } catch (e) {
      _errorMessage = 'Unable to fetch transport schedules ($e)';
      _isUsingFallback = true;
    } finally {
      _setLoading(false);
    }

    return _schedules;
  }

  // ─── Private Helpers ───────────────────────────────────────────────────────

  void _setLoading(bool loading) {
    _isLoading = loading;
    notifyListeners();
  }

  void _clearError() {
    _errorMessage = null;
  }
}
