import 'dart:math' as math;

/// Mirror of the API's fare calculator (biliroute-api/src/services/fare.service.js). Both are tested against the same
/// cases in test/fixtures/fare_cases.json, so they cannot drift apart. The app uses it only when the server did not
/// price a journey (offline, or an older server).

/// The fare rule that prices a ride, as far as the calculator needs it.
class FareRuleInput {
  const FareRuleInput({this.farePerHead, this.farePerTrip, this.maxPassengers, this.negotiable = false, this.kind = 'official'});
  final double? farePerHead;
  final double? farePerTrip;
  final int? maxPassengers;
  final bool negotiable;
  final String kind; // official | estimate

  factory FareRuleInput.fromJson(Map<String, dynamic> j) => FareRuleInput(
        farePerHead: (j['farePerHead'] as num?)?.toDouble(),
        farePerTrip: (j['farePerTrip'] as num?)?.toDouble(),
        maxPassengers: (j['maxPassengers'] as num?)?.toInt(),
        negotiable: j['negotiable'] as bool? ?? false,
        kind: j['kind'] as String? ?? 'official',
      );
}

/// One priced ride. [kind]: official, estimate, none (no fare yet) or walk. [amount] is null when there is no fare.
class PricedRide {
  const PricedRide({
    required this.kind,
    this.unit,
    this.count,
    this.unitAmount,
    this.amount,
    this.negotiable = false,
    this.note,
    this.eachAmount,
  });
  final String kind;
  final String? unit; // head | trip
  final int? count;
  final double? unitAmount;
  final double? amount;
  final bool negotiable;
  final String? note; // "no charter price", "charter only"
  final double? eachAmount;
}

class FareCalculator {
  const FareCalculator._();

  static const negotiableModes = ['Tricycle', 'Habal-habal', 'Boat Charter'];

  static double round2(double n) => (n * 100).roundToDouble() / 100;
  static bool isWalk(String mode) => mode.trim().toLowerCase().startsWith('walk');
  static bool modeNegotiable(String mode) => mode.split('/').any((m) => negotiableModes.contains(m.trim()));
  static bool _positive(double? v) => v != null && v > 0;

  /// Prices one ride for [passengers] on [basis] (`per_head` | `per_trip`).
  static PricedRide priceRide({
    required String mode,
    FareRuleInput? rule,
    double? estimate,
    int passengers = 1,
    String basis = 'per_head',
  }) {
    final pax = math.max(1, passengers);
    if (isWalk(mode)) return const PricedRide(kind: 'walk', amount: 0);

    if (rule != null && (_positive(rule.farePerHead) || _positive(rule.farePerTrip))) {
      final vehicles = (rule.maxPassengers ?? 0) > 0 ? (pax / rule.maxPassengers!).ceil() : 1;
      final kind = rule.kind == 'estimate' ? 'estimate' : 'official';
      PricedRide perTrip({String? note, double? each}) => PricedRide(
            kind: kind, unit: 'trip', count: vehicles, unitAmount: rule.farePerTrip,
            amount: round2(rule.farePerTrip! * vehicles), negotiable: rule.negotiable, note: note, eachAmount: each,
          );
      PricedRide perHead(String? note) => PricedRide(
            kind: kind, unit: 'head', count: pax, unitAmount: rule.farePerHead,
            amount: round2(rule.farePerHead! * pax), negotiable: rule.negotiable, note: note,
          );
      if (basis == 'per_trip') return _positive(rule.farePerTrip) ? perTrip() : perHead('no charter price');
      if (_positive(rule.farePerHead)) return perHead(null);
      // Charter-only ride in per-head mode: the whole charter once, the share each shown.
      final whole = round2(rule.farePerTrip! * vehicles);
      return perTrip(note: 'charter only', each: round2(whole / pax));
    }
    if (_positive(estimate)) {
      return PricedRide(
        kind: 'estimate', unit: 'head', count: pax, unitAmount: round2(estimate!), amount: round2(estimate * pax),
        negotiable: modeNegotiable(mode),
      );
    }
    return PricedRide(kind: 'none', negotiable: modeNegotiable(mode));
  }

  /// The known part of a trip's fares, whether it is complete, approximate or negotiable, and its open parts.
  static ({double known, bool complete, bool estimated, bool negotiable, List<String> open}) totalOf(
      List<({String kind, double? amount, String mode, bool negotiable})> lines) {
    final known = round2(lines.fold(0.0, (s, l) => s + (l.amount ?? 0)));
    final open = [
      for (final l in lines)
        if (l.amount == null) '${l.mode} (${l.negotiable ? 'negotiable' : 'fare not yet available'})',
    ];
    return (
      known: known,
      complete: open.isEmpty,
      estimated: lines.any((l) => l.kind == 'estimate'),
      negotiable: lines.any((l) => l.negotiable),
      open: open,
    );
  }
}
