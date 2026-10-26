import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/network/api_exception.dart';
import '../models/support_models.dart';
import '../services/support_api_service.dart';

/// A loaded value plus whether it came from the on-device copy (server unreachable) rather than
/// a fresh fetch — screens show a small "saved copy" note for that case.
class Loaded<T> {
  const Loaded(this.data, {this.fromCache = false});
  final T data;
  final bool fromCache;
}

/// SupportRepository
/// Loads the Profile tab's admin-managed content. The server is the only source of truth; the
/// last successful copy is kept on the device purely so safety-critical content (emergency
/// numbers above all) still opens with no signal — useful on an island with patchy coverage.
/// A server answer always wins and replaces the saved copy; nothing is ever invented locally.
class SupportRepository {
  SupportRepository({SupportApiService? api}) : _api = api ?? SupportApiService();
  final SupportApiService _api;

  static const _cachePrefix = 'support_cache_v1_';

  /// Clears every saved copy (Profile → Offline data → Clear). Safe: they re-download on demand.
  static Future<void> clearCache() async {
    final prefs = await SharedPreferences.getInstance();
    for (final key in prefs.getKeys().where((k) => k.startsWith(_cachePrefix)).toList()) {
      await prefs.remove(key);
    }
  }

  /// How many items are currently saved on the device (for the Offline data row).
  static Future<int> cachedCount() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getKeys().where((k) => k.startsWith(_cachePrefix)).length;
  }

  Future<Loaded<List<EmergencyContactItem>>> emergencyContacts() => _load(
        key: 'emergency',
        fetch: _api.getEmergencyContacts,
        encode: (list) => list.map((e) => e.toJson()).toList(),
        decode: (raw) => (raw as List).whereType<Map<String, dynamic>>().map(EmergencyContactItem.fromJson).toList(),
      );

  Future<Loaded<List<FaqEntry>>> faqs() => _load(
        key: 'faqs',
        fetch: _api.getFaqs,
        encode: (list) => list.map((e) => e.toJson()).toList(),
        decode: (raw) => (raw as List).whereType<Map<String, dynamic>>().map(FaqEntry.fromJson).toList(),
      );

  Future<Loaded<List<TravelGateway>>> gateways() => _load(
        key: 'gateways',
        fetch: _api.getGateways,
        encode: (list) => list.map((e) => e.toJson()).toList(),
        decode: (raw) => (raw as List).whereType<Map<String, dynamic>>().map(TravelGateway.fromJson).toList(),
      );

  /// Throws if the page is unpublished/missing (so a removed page doesn't linger from the cache).
  Future<Loaded<ContentPageData>> page(String slug) => _load(
        key: 'page_$slug',
        fetch: () async {
          final p = await _api.getContentPage(slug);
          if (p == null) throw const ApiException(message: 'Page not available', statusCode: 404, type: ApiExceptionType.notFound);
          return p;
        },
        encode: (p) => p.toJson(),
        decode: (raw) => ContentPageData.fromJson(Map<String, dynamic>.from(raw as Map)),
      );

  Future<Loaded<T>> _load<T>({
    required String key,
    required Future<T> Function() fetch,
    required Object Function(T) encode,
    required T Function(dynamic) decode,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    try {
      final fresh = await fetch();
      await prefs.setString('$_cachePrefix$key', jsonEncode(encode(fresh)));
      return Loaded(fresh);
    } catch (e) {
      // Only a connectivity failure falls back to the saved copy — a 404 or server error must
      // surface as-is rather than be masked by stale data.
      if (isConnectivityError(e)) {
        final raw = prefs.getString('$_cachePrefix$key');
        if (raw != null) {
          try {
            return Loaded(decode(jsonDecode(raw)), fromCache: true);
          } catch (_) {
            // corrupt copy — fall through to the original error
          }
        }
      }
      rethrow;
    }
  }
}
