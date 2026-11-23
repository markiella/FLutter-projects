import 'package:flutter/foundation.dart';

/// How the tourist is travelling: how many people, whether fares are counted per head or per trip (hiring the whole
/// vehicle), and when they leave. One shared instance, so Plan a trip, route selection, the itinerary and the map
/// card always show the same fares and times. Sent to the API, which prices and times every journey.
class TripOptions extends ChangeNotifier {
  TripOptions._();
  static final TripOptions instance = TripOptions._();

  static const int maxPassengers = 20;

  int _passengers = 1;
  String _basis = 'per_head'; // per_head | per_trip
  DateTime? _departAt; // null = now

  int get passengers => _passengers;
  String get basis => _basis;
  bool get perTrip => _basis == 'per_trip';

  /// The chosen departure, or now.
  DateTime get departAt => _departAt ?? DateTime.now();
  bool get departsNow => _departAt == null;

  set passengers(int value) {
    final v = value.clamp(1, maxPassengers);
    if (v == _passengers) return;
    _passengers = v;
    notifyListeners();
  }

  set basis(String value) {
    final v = value == 'per_trip' ? 'per_trip' : 'per_head';
    if (v == _basis) return;
    _basis = v;
    notifyListeners();
  }

  /// [value] null = leave now.
  void setDepartAt(DateTime? value) {
    _departAt = value;
    notifyListeners();
  }

  /// Moves the departure to [day], keeping the time of day. Today with no time chosen stays "now".
  void setDay(DateTime day) {
    final now = DateTime.now();
    final today = day.year == now.year && day.month == now.month && day.day == now.day;
    if (today && departsNow) return;
    final t = departAt;
    _departAt = DateTime(day.year, day.month, day.day, t.hour, t.minute);
    notifyListeners();
  }

  /// The query parameters the API takes.
  Map<String, dynamic> get query => {
        'passengers': _passengers,
        'fareBasis': _basis,
        'departAt': departAt.toUtc().toIso8601String(),
      };

  @visibleForTesting
  void reset() {
    _passengers = 1;
    _basis = 'per_head';
    _departAt = null;
    notifyListeners();
  }
}
