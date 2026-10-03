import '../../../data/transport/transport_route.dart';
import '../../../l10n/app_localizations.dart';

/// Localized, tourist-readable labels for backend route values.
/// Unknown values fall back to readable text — never to an internal enum name.

/// Localized transport-mode label for a route step. A mode the app does not
/// know is shown as the backend's own text (or a generic "Transport").
String transportLabel(TransportRoute step, AppLocalizations l10n) {
  switch (step.type) {
    case TransportType.multicab:     return l10n.transportMulticab;
    case TransportType.van:          return l10n.transportVan;
    case TransportType.jeepney:      return l10n.transportJeepney;
    case TransportType.habalHabal:   return l10n.transportHabalHabal;
    case TransportType.boat:         return l10n.transportBoat;
    case TransportType.boatCharter:  return l10n.transportBoatCharter;
    case TransportType.tricycle:     return l10n.transportTricycle;
    case TransportType.bus:          return l10n.transportBus;
    case TransportType.ferry:        return l10n.transportFerry;
    case TransportType.other:
      final raw = step.rawMode?.trim();
      return (raw == null || raw.isEmpty) ? l10n.transportOther : raw;
  }
}

/// Localized duration ("45 min", "1 h 40 min").
String formatDuration(AppLocalizations l10n, int minutes) {
  final h = minutes ~/ 60;
  final m = minutes % 60;
  if (h == 0) return l10n.durationMinutesShort(m);
  return m == 0 ? l10n.durationHours(h) : l10n.durationHoursMinutes(h, m);
}

/// Localized safety label, or null when the value is unknown / not provided
/// (unknown backend values are not shown rather than shown raw).
String? safetyLabel(AppLocalizations l10n, String? raw) {
  switch (raw?.toLowerCase()) {
    case 'safe':    return l10n.safetySafe;
    case 'caution': return l10n.safetyCaution;
    case 'warning': return l10n.safetyWarning;
    case 'unsafe':  return l10n.safetyUnsafe;
    default:        return null;
  }
}
