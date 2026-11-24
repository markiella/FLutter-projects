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
    for (final t in const ['Eat', 'Stay']) {
      fetchListings(t);
    }
  }

  /// The Home tabs / map filters: Go (places to visit), Eat and Stay.
  static const listingTypes = ['Go', 'Eat', 'Stay'];

  // Eat and Stay listings, each loaded (and saved offline) on its own; Go stays in [_destinations].
  final Map<String, List<DestinationItem>> _other = {'Eat': [], 'Stay': []};
  final Map<String, bool> _otherLoading = {'Eat': false, 'Stay': false};
  final Map<String, String?> _otherError = {};
  final Map<String, bool> _otherFallback = {};

  /// The published listings of one tab.
  List<DestinationItem> listingsOf(String type) => type == 'Go' ? _destinations : (_other[type] ?? const []);
  bool isLoadingOf(String type) => type == 'Go' ? _isLoading : (_otherLoading[type] ?? false);
  String? errorOf(String type) => type == 'Go' ? _errorMessage : _otherError[type];
  bool isUsingFallbackOf(String type) => type == 'Go' ? _isUsingFallback : (_otherFallback[type] ?? false);

  /// Every loaded listing, all tabs.
  List<DestinationItem> get allListings => [..._destinations, ..._other['Eat']!, ..._other['Stay']!];

  /// Loads one tab's listings (Go reloads the main list).
  Future<void> fetchListings(String type) async {
    if (type == 'Go') return fetchDestinations();
    _otherLoading[type] = true;
    _otherError[type] = null;
    notifyListeners();
    try {
      _other[type] = await _apiService.getPublishedDestinations(listingType: type);
      _otherFallback[type] = false;
    } catch (e) {
      final saved = await _apiService.getCachedDestinations(listingType: type);
      _other[type] = saved;
      _otherFallback[type] = true;
      _otherError[type] = saved.isEmpty ? 'Could not load the list ($e)' : 'Showing your last saved copy ($e)';
    } finally {
      _otherLoading[type] = false;
      notifyListeners();
    }
  }

  /// All three tabs (pull to refresh).
  Future<void> fetchAllListings() => Future.wait([for (final t in listingTypes) fetchListings(t)]);

  /// A loaded listing by its id (slug) or backend id, in any tab.
  DestinationItem? findById(String id) {
    for (final d in allListings) {
      if (d.id == id || d.backendId == id) return d;
    }
    return null;
  }

  /// The same place's other listings (Go / Eat / Stay), in tab order.
  List<DestinationItem> relatedOf(DestinationItem item) {
    final related = [for (final id in item.relatedListingIds) findById(id)].whereType<DestinationItem>().toList();
    related.sort((a, b) => listingTypes.indexOf(a.listingType).compareTo(listingTypes.indexOf(b.listingType)));
    return related;
  }

  /// The destination a trip is for: by its id when the payload has one (listings can share a name), else by name.
  DestinationItem? findFor({String? id, required String name}) => (id != null ? findById(id) : null) ?? findByName(name);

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

  /// Finds a loaded destination by (partial, case-insensitive) title: a place to go first, then Eat and Stay.
  /// Returns null when nothing matches — callers must not substitute another one. Prefer [findFor] with an id.
  DestinationItem? findByName(String name) {
    final n = name.toLowerCase();
    for (final d in allListings) {
      final t = d.title.toLowerCase();
      if (t == n) return d;
    }
    for (final d in allListings) {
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
