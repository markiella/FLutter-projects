import '../../core/preferences/trip_options.dart';
import 'journey.dart';
import 'transport_route.dart';

// ── Route label / tag enums ────────────────────────────────────────────────────

enum RouteLabel {
  cheapest,
  fastest,
  recommended,
  alternative,
  comfort;

  String get text {
    switch (this) {
      case RouteLabel.cheapest:     return 'Cheapest';
      case RouteLabel.fastest:      return 'Fastest';
      case RouteLabel.recommended:  return 'Recommended';
      case RouteLabel.alternative:  return 'Alternative';
      case RouteLabel.comfort:      return 'Comfort';
    }
  }

  String get emoji {
    switch (this) {
      case RouteLabel.cheapest:     return '💸';
      case RouteLabel.fastest:      return '⚡';
      case RouteLabel.recommended:  return '⭐';
      case RouteLabel.alternative:  return '🔀';
      case RouteLabel.comfort:      return '🛋️';
    }
  }
}

// ── RouteOption model ──────────────────────────────────────────────────────────

/// A selectable route option shown in the Route Selection screen.
///
/// Each option bundles multiple [TransportRoute] segments with a [label],
/// a user-facing [description], and any applicable [tags].
///
/// All fares are official (Tourism Office) — never estimated.
class RouteOption {
  const RouteOption({
    required this.id,
    required this.label,
    required this.description,
    required this.segments,
    required this.tags,
    this.note,
    this.recommendationScore,
    this.scoreBreakdown,
    this.originName,
    this.destinationName,
    this.backendTotalFare,
    this.backendTotalDuration,
    this.numberOfTransfers,
    this.safetyStatus,
    this.availabilityNote,
    this.fareIsVariable = false,
    this.advisories = const [],
    this.composed = false,
    this.journey,
  });

  final String           id;
  final RouteLabel       label;
  final String           description;
  final List<TransportRoute> segments;
  final List<String>     tags;       // e.g. ['Sea Travel', 'Budget Friendly']
  final String?          note;       // optional advisory note
  final double?          recommendationScore; // Engine score from backend (e.g. 92.5)
  final Map<String, dynamic>? scoreBreakdown; // Score breakdown components

  // ── Backend-provided route fields (null when the API did not send them) ──
  final String? originName;
  final String? destinationName;
  final int?    backendTotalFare;      // Route.totalFarePHP
  final int?    backendTotalDuration;  // Route.totalDurationMinutes
  final int?    numberOfTransfers;     // Route.numberOfTransfers
  final String? safetyStatus;          // safe | caution | warning | unsafe
  final String? availabilityNote;

  /// True when any step's fare is negotiated — [totalFareLabel] shows "Fare varies" instead of a
  /// summed number, since a negotiated leg has no fixed amount to add up.
  final bool fareIsVariable;

  /// True when the server composed this route from the road-network parts (its steps are already the
  /// chain starting point → main road → junction → spur → destination).
  final bool composed;

  /// Non-blocking advisories attached to this route (title/message/severity/category — whatever
  /// the backend's populated `activeAdvisoryIds` sent). Blocking (Critical) advisories never reach
  /// here at all — the backend already excludes any route affected by one before this point.
  final List<Map<String, dynamic>> advisories;

  /// The server's journey for this route — rides with From/To, times, fare lines and the total for the chosen
  /// passengers and fare basis. Null offline; use [journeyFor] to always get one.
  final Journey? journey;

  /// The server's journey, or one built on the phone from the steps (offline / older server) for the given
  /// passengers, basis and departure — by default the tourist's current [TripOptions].
  Journey journeyFor({int? passengers, String? basis, DateTime? departAt}) {
    final j = journey;
    if (j != null) return j;
    final o = TripOptions.instance;
    return Journey.fromSteps(
      originName: originName ?? (segments.isNotEmpty ? segments.first.origin : ''),
      steps: [
        for (final s in segments)
          (from: s.origin, to: s.destination, mode: s.rawMode ?? s.type.label, minutes: s.durationMinutes, fare: s.officialFare, negotiable: s.fareIsNegotiable),
      ],
      passengers: passengers ?? o.passengers,
      basis: basis ?? o.basis,
      departAt: departAt ?? o.departAt,
    );
  }

  /// The same route (id, label, ranking, advisories, notes…) with its steps and the totals that
  /// follow from them replaced — used to swap in the network chain without touching the ranking.
  RouteOption withSteps(
    List<TransportRoute> steps, {
    required int totalFare,
    required int totalDurationMinutes,
    required bool fareIsVariable,
  }) =>
      RouteOption(
        id: id,
        label: label,
        description: description,
        segments: steps,
        tags: tags,
        note: note,
        recommendationScore: recommendationScore,
        scoreBreakdown: scoreBreakdown,
        originName: originName,
        destinationName: destinationName,
        backendTotalFare: totalFare,
        backendTotalDuration: totalDurationMinutes,
        numberOfTransfers: steps.isEmpty ? 0 : steps.length - 1,
        safetyStatus: safetyStatus,
        availabilityNote: availabilityNote,
        fareIsVariable: fareIsVariable,
        advisories: advisories,
        composed: composed,
        // Re-chained steps: the server's journey no longer matches them.
      );

  /// Factory constructor parsing backend Route document JSON.
  factory RouteOption.fromJson(Map<String, dynamic> json) {
    final rawLabel = json['label'] as String? ?? 'Recommended';
    final labelEnum = _mapRouteLabel(rawLabel);

    final stepsList = json['steps'] as List?;
    final segmentsList = <TransportRoute>[];

    if (stepsList != null) {
      for (final step in stepsList) {
        if (step is Map<String, dynamic>) {
          segmentsList.add(TransportRoute.fromJson(step));
        }
      }
    }

    final tagsList = json['tags'] as List?;
    final tags = tagsList?.map((e) => e.toString()).toList() ?? [];

    return RouteOption(
      id: json['routeId'] as String? ?? json['_id'] as String? ?? '',
      label: labelEnum,
      description: json['availabilityNote'] as String? ?? json['note'] as String? ?? json['badge'] as String? ?? '',
      segments: segmentsList,
      tags: tags,
      note: json['note'] as String?,
      recommendationScore: (json['recommendationScore'] as num?)?.toDouble(),
      scoreBreakdown: json['scoreBreakdown'] as Map<String, dynamic>?,
      originName: json['originName'] as String?,
      destinationName: json['destinationName'] as String?,
      backendTotalFare: (json['totalFarePHP'] as num?)?.toInt(),
      backendTotalDuration: (json['totalDurationMinutes'] as num?)?.toInt(),
      numberOfTransfers: (json['numberOfTransfers'] as num?)?.toInt(),
      safetyStatus: json['safetyStatus'] as String?,
      availabilityNote: json['availabilityNote'] as String?,
      fareIsVariable: json['fareIsVariable'] as bool? ?? false,
      composed: json['composed'] as bool? ?? false,
      advisories: (json['activeAdvisoryIds'] as List?)
              ?.whereType<Map<String, dynamic>>()
              .toList() ??
          const [],
      journey: Journey.tryParse(json),
    );
  }

  static RouteLabel _mapRouteLabel(String raw) {
    switch (raw.toLowerCase().replaceAll('-', '_').replaceAll(' ', '_')) {
      case 'budget_friendly':
      case 'cheapest':
        return RouteLabel.cheapest;
      case 'fastest':
        return RouteLabel.fastest;
      case 'alternative':
        return RouteLabel.alternative;
      case 'comfort':
        return RouteLabel.comfort;
      case 'recommended':
      default:
        return RouteLabel.recommended;
    }
  }

  // ── Computed properties ────────────────────────────────────────────────────

  /// Sum of all segment official fares.
  int get totalFare =>
      backendTotalFare ?? segments.fold(0, (sum, r) => sum + r.officialFare);

  /// Sum of all segment durations in minutes.
  int get totalDurationMinutes =>
      backendTotalDuration ?? segments.fold(0, (sum, r) => sum + r.durationMinutes);

  /// Number of transfers: the backend value when sent, else derived from steps.
  int get transfers =>
      numberOfTransfers ?? (segments.isEmpty ? 0 : segments.length - 1);

  /// The trip total as the tourist reads it ("₱810.00", "≈ ₱810.00", "₱780.00 + Tricycle (negotiable)",
  /// "Fare not yet available") — never "Free" or ₱0.
  String get totalFareLabel => journeyFor().total.text;

  /// Total time, waits included when the server timed the journey.
  String get totalDurationLabel {
    final total = journey?.totalMinutes ?? totalDurationMinutes;
    final h = total ~/ 60;
    final m = total % 60;
    if (h == 0) return '${m}min';
    return m == 0 ? '${h}h' : '${h}h ${m}m';
  }

  /// True when any segment uses water transport.
  bool get hasSeaTravel =>
      segments.any((r) => r.type.isWater);

  /// All distinct transport types in this route.
  List<TransportType> get transportTypes =>
      segments.map((r) => r.type).toSet().toList();

  /// Step-by-step description: "Bliss Calumpang → Bus/Van Terminal → Kawayan Terminal → …" — the journey's
  /// places when the server sent one (connecting ride included, towns as their terminals).
  String get routeSummary {
    final j = journey;
    if (j != null && j.steps.isNotEmpty) {
      return [j.steps.first.from, for (final s in j.steps) s.to].join(' → ');
    }
    if (segments.isEmpty) return '';
    final points = <String>[segments.first.origin];
    for (final s in segments) {
      points.add(s.destination);
    }
    return points.join(' → ');
  }
}
