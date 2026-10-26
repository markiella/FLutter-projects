import '../services/route_api_service.dart';

/// Result of the backend's Starting-Point Suggestion Algorithm (thesis Algorithm 1) —
/// `POST /recommendations/starting-point`. The app only shows this; every rule (reachability,
/// schedules, GPS checks, far warning) is decided on the server.

enum SuggestionStatus {
  ok,
  noSupportedRoute,
  routeBlocked,
  noPosition,
  refreshLocation;

  static SuggestionStatus parse(String? raw) {
    switch (raw) {
      case 'NO_SUPPORTED_ROUTE': return SuggestionStatus.noSupportedRoute;
      case 'ROUTE_BLOCKED':      return SuggestionStatus.routeBlocked;
      case 'NO_POSITION':        return SuggestionStatus.noPosition;
      case 'REFRESH_LOCATION':   return SuggestionStatus.refreshLocation;
      default:                   return SuggestionStatus.ok;
    }
  }
}

class AccessOption {
  const AccessOption({required this.mode, required this.distanceM, required this.timeMinutes, required this.isStraightLine});
  final String mode; // walking | sikad-sikad | motorcycle
  final double distanceM;
  final int timeMinutes;
  final bool isStraightLine;

  factory AccessOption.fromJson(Map<String, dynamic> j) => AccessOption(
        mode: j['mode'] as String? ?? '',
        distanceM: (j['distanceM'] as num?)?.toDouble() ?? 0,
        timeMinutes: (j['timeMinutes'] as num?)?.toInt() ?? 0,
        isStraightLine: j['distanceBasis'] == 'straight-line',
      );
}

class SuggestedPoint {
  const SuggestedPoint({
    required this.name,
    required this.municipality,
    this.type,
    this.latitude,
    this.longitude,
    required this.distanceM,
    required this.isStraightLine,
    required this.transfers,
    this.accessOptions = const [],
    this.roadsideTips = const [],
  });

  final String name;
  final String municipality;
  final String? type;
  final double? latitude;
  final double? longitude;
  final double distanceM;
  final bool isStraightLine;
  final int transfers;
  final List<AccessOption> accessOptions;
  final List<String> roadsideTips;

  factory SuggestedPoint.fromJson(Map<String, dynamic> j) => SuggestedPoint(
        name: j['name'] as String? ?? '',
        municipality: j['municipality'] as String? ?? '',
        type: j['type'] as String?,
        latitude: (j['latitude'] as num?)?.toDouble(),
        longitude: (j['longitude'] as num?)?.toDouble(),
        distanceM: (j['distanceM'] as num?)?.toDouble() ?? 0,
        isStraightLine: j['distanceBasis'] != 'road',
        transfers: (j['transfers'] as num?)?.toInt() ?? 0,
        accessOptions: [
          for (final a in (j['accessOptions'] as List? ?? const [])) AccessOption.fromJson(a as Map<String, dynamic>),
        ],
        roadsideTips: [for (final t in (j['roadsideTips'] as List? ?? const [])) t.toString()],
      );

  /// Same shape the rest of the Commute flow already uses for a resolved starting point.
  NearestStartingPointResult toResult() => NearestStartingPointResult(
        name: name,
        municipality: municipality,
        distanceKm: distanceM / 1000,
        latitude: latitude,
        longitude: longitude,
        isApprox: isStraightLine,
        type: type,
      );
}

class StartingPointSuggestion {
  const StartingPointSuggestion({
    required this.status,
    this.message,
    this.messages = const [],
    this.flags = const [],
    this.suggested,
    this.alternatives = const [],
    this.details = const [],
    this.skippedDetails = const [],
    this.availablePoints = const [],
    this.estimateNote,
  });

  final SuggestionStatus status;
  final String? message;
  final List<String> messages;
  final List<String> flags;
  final SuggestedPoint? suggested;
  final List<SuggestedPoint> alternatives;

  /// Closed legs (with reasons) when the route is blocked.
  final List<String> details;

  /// Closed legs of a nearer starting point that was skipped (LEG_CLOSED).
  final List<String> skippedDetails;

  /// Starting points to choose from when there is no GPS position.
  final List<SuggestedPoint> availablePoints;
  final String? estimateNote;

  bool get isFar => flags.contains('FAR');

  factory StartingPointSuggestion.fromJson(Map<String, dynamic> j) {
    List<String> strings(dynamic v) => [for (final s in (v as List? ?? const [])) s.toString()];
    List<SuggestedPoint> points(dynamic v) =>
        [for (final p in (v as List? ?? const [])) SuggestedPoint.fromJson(p as Map<String, dynamic>)];
    final skipped = <String>[
      for (final s in (j['skippedPoints'] as List? ?? const []))
        for (final d in ((s as Map<String, dynamic>)['details'] as List? ?? const [])) d.toString(),
    ];
    final suggested = j['suggested'];
    return StartingPointSuggestion(
      status: SuggestionStatus.parse(j['status'] as String?),
      message: j['message'] as String?,
      messages: strings(j['messages']),
      flags: strings(j['flags']),
      suggested: suggested is Map<String, dynamic> ? SuggestedPoint.fromJson(suggested) : null,
      alternatives: points(j['alternatives']),
      details: strings(j['details']),
      skippedDetails: skipped,
      availablePoints: points(j['availablePoints']),
      estimateNote: j['estimateNote'] as String?,
    );
  }
}
