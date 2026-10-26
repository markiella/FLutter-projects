import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// F17 — "recent searches": the last 10 origin/destination/date combinations the tourist
/// searched, stored on the device (never on the backend — it's a local convenience, not account
/// data, and intentionally never stores a route, only the inputs that produced one). Tapping one
/// re-runs that exact search.
class RecentSearch {
  const RecentSearch({
    required this.originName,
    required this.destinationName,
    required this.travelDate,
  });

  final String originName;
  final String destinationName;
  final DateTime travelDate;

  Map<String, dynamic> toJson() => {
        'originName': originName,
        'destinationName': destinationName,
        'travelDate': travelDate.toIso8601String(),
      };

  factory RecentSearch.fromJson(Map<String, dynamic> json) => RecentSearch(
        originName: json['originName'] as String,
        destinationName: json['destinationName'] as String,
        travelDate: DateTime.parse(json['travelDate'] as String),
      );

  /// Same combination, ignoring the exact time-of-day on the date — a search for the same
  /// origin/destination/day shouldn't appear twice.
  bool sameSearchAs(RecentSearch other) =>
      originName == other.originName &&
      destinationName == other.destinationName &&
      travelDate.year == other.travelDate.year &&
      travelDate.month == other.travelDate.month &&
      travelDate.day == other.travelDate.day;
}

const _kRecentSearchesKey = 'biliroute_recent_searches';
const _kMaxRecentSearches = 10;

class RecentSearchesStore extends ChangeNotifier {
  List<RecentSearch> _searches = [];

  List<RecentSearch> get searches => List.unmodifiable(_searches);

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kRecentSearchesKey);
    if (raw == null) return;
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      _searches = decoded
          .whereType<Map<String, dynamic>>()
          .map(RecentSearch.fromJson)
          .toList();
      notifyListeners();
    } catch (_) {
      // Corrupt/old-format local data — start fresh rather than crashing the Routes tab.
      _searches = [];
    }
  }

  Future<void> record(RecentSearch search) async {
    _searches.removeWhere((s) => s.sameSearchAs(search));
    _searches.insert(0, search);
    if (_searches.length > _kMaxRecentSearches) {
      _searches = _searches.sublist(0, _kMaxRecentSearches);
    }
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _kRecentSearchesKey,
      jsonEncode(_searches.map((s) => s.toJson()).toList()),
    );
  }

  Future<void> _persist() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _kRecentSearchesKey,
      jsonEncode(_searches.map((s) => s.toJson()).toList()),
    );
  }

  Future<void> remove(RecentSearch search) async {
    _searches.removeWhere((s) => s.sameSearchAs(search));
    notifyListeners();
    await _persist();
  }

  Future<void> clear() async {
    _searches = [];
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kRecentSearchesKey);
  }
}
