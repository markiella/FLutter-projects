import 'package:flutter/foundation.dart';
import '../../../core/network/api_exception.dart';
import '../../home/widgets/travel_advisory_section.dart';
import '../services/advisory_api_service.dart';

/// TouristAdvisoryRepository
/// Central state manager for travel advisories in the tourist application.
/// Data comes only from `GET /api/v1/advisories` (backend already excludes
/// inactive/expired advisories). There is no static fallback: on failure the
/// UI must show an error/retry state, never invented "all clear" content.
class TouristAdvisoryRepository extends ChangeNotifier {
  final AdvisoryApiService _apiService;

  List<TravelAdvisory> _advisories = [];
  bool _isLoading = false;
  bool _hasLoaded = false;
  bool _isOffline = false;
  String? _errorMessage;

  TouristAdvisoryRepository({AdvisoryApiService? apiService})
      : _apiService = apiService ?? AdvisoryApiService() {
    fetchActiveAdvisories();
  }

  // ─── Getters ───────────────────────────────────────────────────────────────

  /// Active & non-expired travel advisories (re-checked client-side in case the
  /// list was cached past an expiry time).
  List<TravelAdvisory> get advisories {
    final now = DateTime.now();
    return _advisories.where((a) {
      if (!a.isActive) return false;
      if (a.expiresAt != null && a.expiresAt!.isBefore(now)) return false;
      return true;
    }).toList();
  }

  bool get isLoading => _isLoading;
  bool get hasLoaded => _hasLoaded;
  bool get hasError => _errorMessage != null;

  /// True when the last failure was a connectivity problem (no server reachable).
  bool get isOffline => _isOffline;
  String? get errorMessage => _errorMessage;

  // ─── Operations ────────────────────────────────────────────────────────────

  Future<List<TravelAdvisory>> fetchActiveAdvisories({
    String? category,
    String? severity,
    String? destinationId,
  }) async {
    _isLoading = true;
    _errorMessage = null;
    _isOffline = false;
    notifyListeners();

    try {
      _advisories = await _apiService.getActiveAdvisories(
        category: category,
        severity: severity,
        destinationId: destinationId,
      );
      _hasLoaded = true;
    } catch (e) {
      _errorMessage = e.toString();
      _isOffline = isConnectivityError(e);
    } finally {
      _isLoading = false;
      notifyListeners();
    }

    return advisories;
  }
}
