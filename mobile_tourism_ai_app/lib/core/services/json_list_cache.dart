import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// Keeps the last successful server answer (a JSON list) on the device, under a name, so a screen can show the
/// tourist's last saved copy when the server cannot be reached. It never invents data: with nothing saved it
/// returns an empty list and the screen shows its empty/error state.
class JsonListCache {
  static const _prefix = 'biliroute_cache_';

  Future<void> save(String key, List<dynamic> items) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('$_prefix$key', jsonEncode(items));
    } catch (_) {
      // A cache that cannot be written is not worth failing the request for.
    }
  }

  Future<List<Map<String, dynamic>>> load(String key) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString('$_prefix$key');
      if (raw == null) return const [];
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      return decoded.whereType<Map<String, dynamic>>().toList();
    } catch (_) {
      return const []; // corrupt or old-format copy: behave as if nothing was saved
    }
  }
}
