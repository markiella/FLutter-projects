import '../../core/services/fare_calculator.dart';

/// A route as the tourist follows it, as the API prices it on each request (`/recommendations/direct`, `/query`):
/// every ride with where it boards and ends, its times and its fare line, then the total. Built on the phone from
/// the route's steps only when the server did not send one (offline, or an older server).

/// Pesos with two decimals and thousands separators: ₱1,234.50.
String peso(double v) {
  final fixed = v.toStringAsFixed(2);
  final parts = fixed.split('.');
  final whole = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  return '₱$whole.${parts[1]}';
}

/// "8:05 AM" in Asia/Manila time (UTC+8, no daylight saving).
String manilaTime(DateTime t) {
  final m = t.toUtc().add(const Duration(hours: 8));
  final h = m.hour % 12 == 0 ? 12 : m.hour % 12;
  return '$h:${m.minute.toString().padLeft(2, '0')} ${m.hour < 12 ? 'AM' : 'PM'}';
}

/// "2 h 15 min", "45 min".
String durationText(int minutes) {
  if (minutes < 60) return '$minutes min';
  final h = minutes ~/ 60, m = minutes % 60;
  return m == 0 ? '$h h' : '$h h $m min';
}

class FareLine {
  const FareLine({
    required this.kind,
    required this.mode,
    this.unit,
    this.count,
    this.unitAmount,
    this.amount,
    this.negotiable = false,
    this.note,
    this.eachAmount,
    this.passengers = 1,
  });

  final String kind; // official | estimate | none | walk
  final String mode;
  final String? unit; // head | trip
  final int? count;
  final double? unitAmount;
  final double? amount;
  final bool negotiable;
  final String? note;
  final double? eachAmount;
  final int passengers;

  bool get isEstimate => kind == 'estimate';

  factory FareLine.fromJson(Map<String, dynamic> j, {int passengers = 1}) => FareLine(
        kind: j['kind'] as String? ?? 'none',
        mode: j['mode'] as String? ?? '',
        unit: j['unit'] as String?,
        count: (j['count'] as num?)?.toInt(),
        unitAmount: (j['unitAmount'] as num?)?.toDouble(),
        amount: (j['amount'] as num?)?.toDouble(),
        negotiable: j['negotiable'] as bool? ?? false,
        note: j['note'] as String?,
        eachAmount: (j['eachAmount'] as num?)?.toDouble(),
        passengers: passengers,
      );

  factory FareLine.priced(PricedRide p, String mode, int passengers) => FareLine(
        kind: p.kind, mode: mode, unit: p.unit, count: p.count, unitAmount: p.unitAmount, amount: p.amount,
        negotiable: p.negotiable, note: p.note, eachAmount: p.eachAmount, passengers: passengers,
      );

  /// The fare part of a ride line: "₱75.00 × 2 = ₱150.00", "≈ ₱60.00 × 1 = ₱60.00 (est.)",
  /// "₱2,000.00 per trip (÷ 3 = ₱666.67 each)", "Negotiable", "Fare not yet available", "Walk · no fare".
  /// Never "Free" and never ₱0.
  String get text {
    if (kind == 'walk') return 'Walk · no fare';
    final a = amount, u = unitAmount;
    if (a == null || u == null || a <= 0) return negotiable ? 'Negotiable' : 'Fare not yet available';
    final approx = isEstimate ? '≈ ' : '';
    final est = isEstimate ? ' (est.)' : '';
    if (unit == 'trip') {
      final vehicles = (count ?? 1) > 1 ? ' × ${count!} = ${peso(a)}' : '';
      final each = eachAmount != null ? ' (÷ $passengers = ${peso(eachAmount!)} each)' : '';
      return '$approx${peso(u)} per trip$vehicles$each$est';
    }
    final noCharter = note == 'no charter price' ? ' · no charter price' : '';
    return '$approx${peso(u)} × ${count ?? 1} = ${peso(a)}$est$noCharter';
  }
}

class FareTotal {
  const FareTotal({required this.known, required this.complete, this.estimated = false, this.negotiable = false, this.open = const []});
  final double known;
  final bool complete;
  final bool estimated;
  final bool negotiable;
  final List<String> open;

  factory FareTotal.fromJson(Map<String, dynamic> j) => FareTotal(
        known: (j['known'] as num?)?.toDouble() ?? 0,
        complete: j['complete'] as bool? ?? false,
        estimated: j['estimated'] as bool? ?? false,
        negotiable: j['negotiable'] as bool? ?? false,
        open: (j['open'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      );

  /// "₱810.00", "≈ ₱810.00", "₱780.00 + Tricycle (negotiable)", "Fare not yet available". Never "Free"/₱0.
  String get text {
    if (known <= 0) return open.isEmpty ? 'Fare not yet available' : open.join(' + ');
    final base = '${estimated ? '≈ ' : ''}${peso(known)}';
    return open.isEmpty ? base : '$base + ${open.join(' + ')}';
  }
}

class JourneyStep {
  const JourneyStep({
    required this.sequence,
    required this.from,
    required this.to,
    required this.mode,
    required this.durationMinutes,
    required this.fare,
    this.depart,
    this.arrive,
    this.scheduled = false,
    this.waitBeforeMinutes = 0,
    this.connecting = false,
    this.note,
  });

  final int sequence;
  final String from;
  final String to;
  final String mode;
  final int durationMinutes;
  final FareLine fare;
  final DateTime? depart;
  final DateTime? arrive;
  final bool scheduled;
  final int waitBeforeMinutes;
  final bool connecting;
  final String? note;

  /// "Depart 8:00 AM → Arrive 8:45 AM · 45 min (estimated)".
  String get timeText {
    final d = depart, a = arrive;
    final how = scheduled ? '(scheduled)' : '(estimated)';
    if (d == null || a == null) return '$durationMinutes min $how';
    return 'Depart ${manilaTime(d)} → Arrive ${manilaTime(a)} · $durationMinutes min $how';
  }
}

class Journey {
  const Journey({
    required this.originName,
    required this.steps,
    required this.total,
    this.passengers = 1,
    this.basis = 'per_head',
    this.departAt,
    this.arriveAt,
    this.totalMinutes,
    this.labels = const [],
    this.connecting = false,
  });

  final String originName;
  final List<JourneyStep> steps;
  final FareTotal total;
  final int passengers;
  final String basis;
  final DateTime? departAt;
  final DateTime? arriveAt;
  final int? totalMinutes;
  final List<String> labels;
  final bool connecting;

  int get rides => steps.where((s) => !FareCalculator.isWalk(s.mode)).length;

  /// The server's journey in a route JSON (it has `fare` and `timeline`), or null.
  static Journey? tryParse(Map<String, dynamic> json) {
    final fare = json['fare'];
    final timeline = json['timeline'];
    final rawSteps = json['steps'];
    if (fare is! Map<String, dynamic> || timeline is! Map<String, dynamic> || rawSteps is! List) return null;
    final pax = (fare['passengers'] as num?)?.toInt() ?? 1;
    DateTime? at(Object? v) => v is String ? DateTime.tryParse(v) : null;
    final steps = <JourneyStep>[];
    for (final s in rawSteps.whereType<Map<String, dynamic>>()) {
      final mode = s['transportMode'] as String? ?? '';
      final line = s['fare'];
      steps.add(JourneyStep(
        sequence: (s['sequence'] as num?)?.toInt() ?? steps.length + 1,
        from: s['fromDisplay'] as String? ?? s['fromName'] as String? ?? '',
        to: s['toDisplay'] as String? ?? s['toName'] as String? ?? '',
        mode: mode,
        durationMinutes: (s['durationMinutes'] as num?)?.toInt() ?? 0,
        fare: line is Map<String, dynamic> ? FareLine.fromJson(line, passengers: pax) : FareLine(kind: 'none', mode: mode),
        depart: at(s['depart']),
        arrive: at(s['arrive']),
        scheduled: s['scheduled'] as bool? ?? false,
        waitBeforeMinutes: (s['waitBeforeMinutes'] as num?)?.toInt() ?? 0,
        connecting: s['connecting'] as bool? ?? false,
        note: s['transferNote'] as String?,
      ));
    }
    final total = fare['total'];
    return Journey(
      originName: json['originName'] as String? ?? (steps.isNotEmpty ? steps.first.from : ''),
      steps: steps,
      total: total is Map<String, dynamic> ? FareTotal.fromJson(total) : const FareTotal(known: 0, complete: false),
      passengers: pax,
      basis: fare['basis'] as String? ?? 'per_head',
      departAt: at(timeline['departAt']),
      arriveAt: at(timeline['arriveAt']),
      totalMinutes: (timeline['totalMinutes'] as num?)?.toInt(),
      labels: (json['labels'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      connecting: json['connecting'] as bool? ?? false,
    );
  }

  /// A journey built on the phone from plain steps (offline): each stored fare is an estimate, times follow on
  /// from [departAt] with no transfer waits known.
  static Journey fromSteps({
    required String originName,
    required List<({String from, String to, String mode, int minutes, int fare, bool negotiable})> steps,
    int passengers = 1,
    String basis = 'per_head',
    DateTime? departAt,
  }) {
    var t = departAt;
    final out = <JourneyStep>[];
    for (final s in steps) {
      final priced = FareCalculator.priceRide(
        mode: s.mode, estimate: s.fare > 0 ? s.fare.toDouble() : null, passengers: passengers, basis: basis,
      );
      final arrive = t?.add(Duration(minutes: s.minutes));
      out.add(JourneyStep(
        sequence: out.length + 1, from: s.from, to: s.to, mode: s.mode, durationMinutes: s.minutes,
        fare: FareLine.priced(priced, s.mode, passengers), depart: t, arrive: arrive,
      ));
      t = arrive;
    }
    final total = FareCalculator.totalOf([
      for (final s in out) (kind: s.fare.kind, amount: s.fare.amount, mode: s.mode, negotiable: s.fare.negotiable),
    ]);
    return Journey(
      originName: originName,
      steps: out,
      total: FareTotal(known: total.known, complete: total.complete, estimated: total.estimated, negotiable: total.negotiable, open: total.open),
      passengers: passengers,
      basis: basis,
      departAt: departAt,
      arriveAt: t,
      totalMinutes: departAt != null && t != null ? t.difference(departAt).inMinutes : out.fold<int>(0, (s, x) => s + x.durationMinutes),
    );
  }
}
