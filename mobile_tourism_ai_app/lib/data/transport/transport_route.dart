import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';

// ── Transport type enum ────────────────────────────────────────────────────────

enum TransportType {
  multicab,
  van,
  jeepney,
  habalHabal,
  boat,
  boatCharter,
  tricycle,
  bus,
  ferry,
  /// A backend mode this app does not know yet (never guessed as another type).
  other;

  String get label {
    switch (this) {
      case TransportType.multicab:     return 'Multicab';
      case TransportType.van:          return 'Van';
      case TransportType.jeepney:      return 'Jeepney';
      case TransportType.habalHabal:   return 'Habal-habal';
      case TransportType.boat:         return 'Boat';
      case TransportType.boatCharter:  return 'Boat Charter';
      case TransportType.tricycle:     return 'Tricycle';
      case TransportType.bus:          return 'Bus';
      case TransportType.ferry:        return 'Ferry';
      case TransportType.other:        return 'Transport';
    }
  }

  IconData get icon {
    switch (this) {
      case TransportType.multicab:     return Icons.airport_shuttle_rounded;
      case TransportType.van:          return Icons.directions_car_rounded;
      case TransportType.jeepney:      return Icons.commute_rounded;
      case TransportType.habalHabal:   return Icons.two_wheeler_rounded;
      case TransportType.boat:         return Icons.directions_boat_rounded;
      case TransportType.boatCharter:  return Icons.sailing_rounded;
      case TransportType.tricycle:     return Icons.electric_rickshaw_rounded;
      case TransportType.bus:          return Icons.directions_bus_rounded;
      case TransportType.ferry:        return Icons.directions_boat_filled_rounded;
      case TransportType.other:        return Icons.commute_rounded;
    }
  }

  Color get color {
    switch (this) {
      case TransportType.boat:
      case TransportType.boatCharter:
      case TransportType.ferry:        return AppColors.info;
      case TransportType.habalHabal:
      case TransportType.tricycle:     return AppColors.warning;
      case TransportType.van:          return AppColors.success;
      case TransportType.jeepney:      return AppColors.accentSoft;
      case TransportType.bus:          return const Color(0xFF7C3AED);
      default:                         return AppColors.primary;
    }
  }

  /// Land or water transport.
  bool get isWater =>
      this == TransportType.boat ||
      this == TransportType.boatCharter ||
      this == TransportType.ferry;

  /// Standing, informational guidance per mode (F12) — always shown for every mode used in a
  /// displayed route, never conditional on route data. Not from the database: this is static
  /// traveler guidance, same for every route that uses the mode.
  String? get tip {
    switch (this) {
      case TransportType.habalHabal:
        return 'Fare is negotiable (pakyaw/pakyawan). Confirm the price with the driver before boarding.';
      case TransportType.tricycle:
        return 'A special/pakyaw trip (just for you) costs more than a shared ride. Confirm which one you\'re getting before boarding.';
      case TransportType.boat:
      case TransportType.boatCharter:
      case TransportType.ferry:
        return 'Sea conditions can change departure times. Confirm the schedule with the operator on the day of travel.';
      case TransportType.multicab:
      case TransportType.jeepney:
      case TransportType.van:
      case TransportType.bus:
        return 'Boarding and drop-off points along the route are informal — ask the driver/conductor to confirm your stop.';
      case TransportType.other:
        return null;
    }
  }
}

// ── TransportRoute model ───────────────────────────────────────────────────────

/// Represents a single official transport route with Tourism Office fare data.
///
/// All [officialFare] values are fixed and sourced from the
/// Biliran Tourism Office — NOT estimated or user-defined.
class TransportRoute {
  const TransportRoute({
    required this.origin,
    required this.destination,
    required this.type,
    required this.officialFare,
    required this.durationMinutes,
    this.fareSource   = 'Biliran Tourism Office',
    this.perPerson    = true,
    this.notes,
    this.providerId,
    this.providerName,
    this.scheduleId,
    this.departureInfo,
    this.arrivalInfo,
    this.rawMode,
    this.fareIsNegotiable = false,
    this.providerVerified = false,
    this.providerContactNumber,
    this.scheduleDepartureTimes,
    this.scheduleOperatingDays,
    this.customPolylineCoordinates,
    this.needsReview = false,
  });

  /// Origin municipality or landmark.
  final String origin;

  /// Destination municipality or landmark.
  final String destination;

  /// Mode of transport.
  final TransportType type;

  /// Fixed official fare in PHP (₱). Never estimated.
  final int officialFare;

  /// Approximate travel time in minutes.
  final int durationMinutes;

  /// Authority that set this fare.
  final String fareSource;

  /// True if fare is per-person; false if per-vehicle/charter.
  final bool perPerson;

  /// Optional clarification note (e.g. "Shared charter, 8–12 pax").
  final String? notes;

  /// Optional provider reference ID.
  final String? providerId;

  /// Optional provider name.
  final String? providerName;

  /// Optional schedule reference ID.
  final String? scheduleId;

  /// Departure / arrival text exactly as published by the backend, if any.
  final String? departureInfo;
  final String? arrivalInfo;

  /// Transport mode text exactly as sent by the backend (used when [type] is [TransportType.other]).
  final String? rawMode;

  /// True for negotiated fares (e.g. habal-habal pakyaw) — [officialFare] still holds a
  /// typical/reference amount, but [fareLabel] shows "Fare varies" instead when this is set.
  final bool fareIsNegotiable;

  /// True only when the backend's provider for this step has `verificationStatus: 'verified'`.
  final bool providerVerified;

  /// Only ever non-null when the provider has recorded consent to share it — the backend never
  /// sends a contact number otherwise.
  final String? providerContactNumber;

  final List<String>? scheduleDepartureTimes;
  final List<String>? scheduleOperatingDays;

  /// Hand-traced real path for this leg, as raw `[longitude, latitude]` pairs (GeoJSON
  /// coordinate order) — overrides a live Mapbox Directions call for roads/trails the admin
  /// marked as not well-covered by that routing engine. Null = no override, compute live as
  /// usual. Kept as raw coordinate pairs (not a map-SDK-specific LatLng type) so this model has
  /// no dependency on any particular map package.
  final List<List<double>>? customPolylineCoordinates;

  /// True when the admin flagged this leg's path as drafted and not yet confirmed on the ground
  /// — the result screen shows "Path not yet verified" on it.
  final bool needsReview;

  /// Factory constructor parsing backend embedded step JSON.
  factory TransportRoute.fromJson(Map<String, dynamic> json) {
    final modeStr = json['transportMode'] as String? ?? json['type'] as String? ?? '';
    final fareTypeStr = json['fareType'] as String? ?? 'per_person';

    final polyline = json['customPolyline'];
    List<List<double>>? customPolylineCoordinates;
    if (polyline is Map<String, dynamic> && polyline['coordinates'] is List) {
      customPolylineCoordinates = (polyline['coordinates'] as List)
          .whereType<List>()
          .where((pt) => pt.length == 2)
          .map((pt) => [(pt[0] as num).toDouble(), (pt[1] as num).toDouble()])
          .toList();
      if (customPolylineCoordinates.length < 2) customPolylineCoordinates = null;
    }

    return TransportRoute(
      origin: json['fromName'] as String? ?? json['origin'] as String? ?? '',
      destination: json['toName'] as String? ?? json['destination'] as String? ?? '',
      type: _mapTransportType(modeStr),
      officialFare: (json['farePHP'] as num?)?.toInt() ?? (json['officialFare'] as num?)?.toInt() ?? 0,
      durationMinutes: (json['durationMinutes'] as num?)?.toInt() ?? 0,
      fareSource: json['fareSource'] as String? ?? 'Biliran Tourism Office',
      perPerson: fareTypeStr != 'per_charter',
      notes: json['transferNote'] as String? ?? json['notes'] as String?,
      providerId: json['providerId'] as String?,
      providerName: json['providerName'] as String?,
      scheduleId: json['scheduleId'] as String?,
      departureInfo: json['departureInfo'] as String?,
      arrivalInfo: json['arrivalInfo'] as String?,
      rawMode: modeStr,
      fareIsNegotiable: json['fareIsNegotiable'] as bool? ?? false,
      providerVerified: json['providerVerified'] as bool? ?? false,
      providerContactNumber: json['providerContactNumber'] as String?,
      scheduleDepartureTimes: (json['scheduleDepartureTimes'] as List?)?.map((e) => e.toString()).toList(),
      scheduleOperatingDays: (json['scheduleOperatingDays'] as List?)?.map((e) => e.toString()).toList(),
      customPolylineCoordinates: customPolylineCoordinates,
      needsReview: json['needsReview'] as bool? ?? false,
    );
  }

  static TransportType _mapTransportType(String raw) {
    switch (raw.toLowerCase().replaceAll('-', '').replaceAll(' ', '')) {
      case 'multicab':
        return TransportType.multicab;
      case 'van':
        return TransportType.van;
      case 'jeepney':
        return TransportType.jeepney;
      case 'habalhabal':
        return TransportType.habalHabal;
      case 'boat':
        return TransportType.boat;
      case 'boatcharter':
        return TransportType.boatCharter;
      case 'tricycle':
        return TransportType.tricycle;
      case 'bus':
        return TransportType.bus;
      case 'ferry':
        return TransportType.ferry;
      default:
        return TransportType.other;
    }
  }

  // ── Derived helpers ─────────────────────────────────────────────────────────

  /// A walking step (the road logic's "Walk"): its own icon, not a vehicle's.
  bool get isWalk => type == TransportType.other && (rawMode ?? '').toLowerCase().startsWith('walk');

  /// The shared main-road ride ("Bus / Van / Multicab") the road logic names as one mode.
  bool get isRoadTransport =>
      type == TransportType.other && RegExp(r'bus|van|multicab|jeepney', caseSensitive: false).hasMatch(rawMode ?? '');

  /// Icon for this step: walking and the shared road ride get theirs; every other step its mode's.
  IconData get icon => isWalk
      ? Icons.directions_walk_rounded
      : isRoadTransport
          ? TransportType.multicab.icon
          : type.icon;

  Color get color => isWalk
      ? AppColors.success
      : isRoadTransport
          ? TransportType.multicab.color
          : type.color;

  /// The standing traveller tip for this step's mode (F12), or null when the mode has none.
  String? get tip => isRoadTransport ? TransportType.multicab.tip : type.tip;

  /// "Fare varies" for a negotiated leg (e.g. habal-habal pakyaw), "Free" for a known ₱0 leg,
  /// otherwise the fixed official amount. Never shows "₱0" for an unknown/negotiated fare.
  String get fareLabel {
    if (fareIsNegotiable) return 'Fare varies';
    if (officialFare == 0) return 'Free';
    return '₱$officialFare';
  }

  String get durationLabel {
    if (durationMinutes < 60) return '$durationMinutes min';
    final h = durationMinutes ~/ 60;
    final m = durationMinutes % 60;
    return m == 0 ? '${h}h' : '${h}h ${m}m';
  }

  String get routeLabel => '$origin → $destination';

  /// Full official fare display string used in UI.
  String get officialFareDisplay =>
      '₱$officialFare — Official Fare ($fareSource)';
}
