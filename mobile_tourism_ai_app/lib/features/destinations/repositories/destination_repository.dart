import 'package:flutter/foundation.dart';
import '../../../data/models/destination_model.dart';
import '../services/destination_api_service.dart';

/// TouristDestinationRepository
/// Manages tourist-facing destination data state for the Flutter application.
/// Uses an API-first strategy (MongoDB backend); on network failure it shows the last copy saved on the phone.
class TouristDestinationRepository extends ChangeNotifier {
  final DestinationApiService _apiService;

  List<DestinationItem> _destinations = [];
  bool _isLoading = false;
  String? _errorMessage;
  bool _isUsingFallback = false;

  TouristDestinationRepository({DestinationApiService? apiService})
      : _apiService = apiService ?? DestinationApiService() {
    fetchDestinations();
  }

  // ─── Getters ───────────────────────────────────────────────────────────────

  List<DestinationItem> get destinations => _destinations;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  bool get isUsingFallback => _isUsingFallback;

  // ─── Actions ───────────────────────────────────────────────────────────────

  /// Fetch published destinations from the REST API. When the server cannot be reached the last saved copy
  /// from this phone is shown (and [isUsingFallback] is true); with nothing saved the list is empty.
  Future<void> fetchDestinations({String? category, String? search}) async {
    _setLoading(true);
    _clearError();

    try {
      final remoteDestinations = await _apiService.getPublishedDestinations(
        category: category,
        search: search,
      );

      // A successful response is authoritative even when empty: show the empty
      // state rather than anything that did not come from the server.
      _destinations = remoteDestinations;
      _isUsingFallback = false;
    } catch (e) {
      await _showSavedCopy(e);
    } finally {
      _setLoading(false);
    }
  }

  /// Finds a loaded destination by (partial, case-insensitive) title.
  /// Returns null when nothing matches — callers must not substitute another one.
  DestinationItem? findByName(String name) {
    final n = name.toLowerCase();
    for (final d in _destinations) {
      final t = d.title.toLowerCase();
      if (t.contains(n) || n.contains(t)) return d;
    }
    return null;
  }

  /// Get single destination by slug (from the server, else from the saved copy).
  Future<DestinationItem?> fetchDestinationBySlug(String slug) async {
    try {
      final remote = await _apiService.getDestinationBySlug(slug);
      if (remote != null) return remote;
    } catch (_) {}

    for (final d in await _apiService.getCachedDestinations()) {
      if (d.id == slug) return d;
    }
    return null;
  }

  /// Filter destinations by category
  Future<void> fetchDestinationsByCategory(String category) async {
    _setLoading(true);
    _clearError();

    try {
      _destinations = await _apiService.getDestinationsByCategory(category);
      _isUsingFallback = false;
    } catch (e) {
      await _showSavedCopy(e, category: category);
    } finally {
      _setLoading(false);
    }
  }

  /// Query nearby destinations by GeoJSON coordinates. A tourist far from Biliran has none nearby: the full
  /// published list is shown instead, never a built-in sample.
  Future<void> fetchNearbyDestinations({
    required double latitude,
    required double longitude,
  }) async {
    _setLoading(true);
    _clearError();

    try {
      final remote = await _apiService.getNearbyDestinations(
        latitude: latitude,
        longitude: longitude,
      );
      _destinations = remote.isNotEmpty ? remote : await _apiService.getPublishedDestinations();
      _isUsingFallback = false;
    } catch (e) {
      await _showSavedCopy(e);
    } finally {
      _setLoading(false);
    }
  }

  /// The server could not be asked: show what this phone last received (optionally one category of it).
  Future<void> _showSavedCopy(Object error, {String? category}) async {
    var saved = await _apiService.getCachedDestinations();
    if (category != null) {
      saved = saved.where((d) => d.category.toLowerCase() == category.toLowerCase()).toList();
    }
    _destinations = saved;
    _isUsingFallback = true;
    _errorMessage = saved.isEmpty
        ? 'Could not load destinations ($error)'
        : 'Showing your last saved copy ($error)';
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
