import 'package:flutter/material.dart';

import '../data/transport/journey.dart';

/// The steps of a journey the way they are travelled, used by route selection's preview, the itinerary result and the
/// map card's "See steps":
///
///   Header       starting point → destination · n rides · total time (waits included)
///   START        the starting point (= the first ride's From, always)
///   STEP n       mode: From …, To …, Depart … → Arrive … · n min (scheduled/estimated), the fare line
///   Wait ~n min  between two rides
///   ARRIVE       destination · ETA · trip total
///
/// Fares never read "Free" or ₱0 (see [FareLine.text] and [FareTotal.text]).
class RideStepsView extends StatelessWidget {
  const RideStepsView({
    super.key,
    required this.journey,
    required this.destinationName,
    this.showHeader = true,
    this.extra,
    this.modeLabel,
  });

  final Journey journey;
  final String destinationName;
  final bool showHeader;

  /// More lines under a ride (the provider, path notes), or null.
  final Widget? Function(JourneyStep step)? extra;

  /// The mode as shown (localized), or null for the mode as the server names it.
  final String Function(JourneyStep step)? modeLabel;

  static IconData modeIcon(String mode) {
    final m = mode.toLowerCase();
    if (m.startsWith('walk')) return Icons.directions_walk_rounded;
    if (m.contains('charter')) return Icons.sailing_rounded;
    if (m.contains('ferry')) return Icons.directions_boat_filled_rounded;
    if (m.contains('boat')) return Icons.directions_boat_rounded;
    if (m.contains('habal')) return Icons.two_wheeler_rounded;
    if (m.contains('tricycle')) return Icons.electric_rickshaw_rounded;
    if (m.contains('jeep')) return Icons.commute_rounded;
    if (m.contains('bus')) return Icons.directions_bus_rounded;
    if (m.contains('van') && !m.contains('multicab')) return Icons.directions_car_rounded;
    return Icons.airport_shuttle_rounded; // multicab, "Bus / Van / Multicab"
  }

  @override
  Widget build(BuildContext context) {
    final steps = journey.steps;
    final start = steps.isNotEmpty ? steps.first.from : journey.originName;
    final minutes = journey.totalMinutes ?? steps.fold<int>(0, (s, x) => s + x.durationMinutes + x.waitBeforeMinutes);
    final children = <Widget>[
      if (showHeader)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(
            '$start → $destinationName · ${journey.rides} ride${journey.rides == 1 ? '' : 's'} · ${durationText(minutes)}',
            key: const Key('ride-steps-header'),
            style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
        ),
      _EndRow(
        key: const Key('ride-steps-start'),
        label: 'START',
        title: start,
        subtitle: journey.departAt != null ? 'Leave ${manilaTime(journey.departAt!)}' : null,
      ),
    ];
    for (final s in steps) {
      if (s.waitBeforeMinutes > 0) children.add(_WaitRow(minutes: s.waitBeforeMinutes));
      children.add(_RideCard(step: s, extra: extra?.call(s), mode: modeLabel?.call(s) ?? s.mode));
    }
    final arrive = journey.arriveAt;
    children.add(_EndRow(
      key: const Key('ride-steps-arrive'),
      label: 'ARRIVE',
      title: destinationName,
      subtitle: [
        if (arrive != null) 'about ${manilaTime(arrive)}',
        'Total: ${journey.total.text}',
        '(${journey.passengers} ${journey.passengers == 1 ? 'person' : 'people'}, ${journey.basis == 'per_trip' ? 'per trip' : 'per head'})',
      ].join(' · '),
    ));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children);
  }
}

class _EndRow extends StatelessWidget {
  const _EndRow({super.key, required this.label, required this.title, this.subtitle});
  final String label;
  final String title;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(Icons.circle, size: 14, color: scheme.primary),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('$label  $title', style: const TextStyle(fontWeight: FontWeight.w800)),
            if (subtitle != null)
              Text(subtitle!, style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
          ]),
        ),
      ]),
    );
  }
}

class _WaitRow extends StatelessWidget {
  const _WaitRow({required this.minutes});
  final int minutes;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 6, top: 2, bottom: 2),
        child: Row(children: [
          Icon(Icons.hourglass_bottom_rounded, size: 14, color: Theme.of(context).colorScheme.onSurfaceVariant),
          const SizedBox(width: 8),
          Text('Wait ~$minutes min', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ]),
      );
}

class _RideCard extends StatelessWidget {
  const _RideCard({required this.step, required this.mode, this.extra});
  final JourneyStep step;
  final String mode;
  final Widget? extra;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final muted = TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant);
    Widget field(String label, String value) => Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 44, child: Text(label, style: muted)),
            Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600))),
          ]),
        );
    final fare = step.fare;
    return Card(
      key: Key('ride-step-${step.sequence}'),
      margin: const EdgeInsets.symmetric(vertical: 4),
      elevation: 0,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: scheme.outlineVariant)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Text('STEP ${step.sequence} · ', style: TextStyle(fontWeight: FontWeight.w800, color: scheme.primary)),
            Icon(RideStepsView.modeIcon(step.mode), size: 18, color: scheme.primary),
            const SizedBox(width: 4),
            Flexible(child: Text(mode, style: TextStyle(fontWeight: FontWeight.w800, color: scheme.primary))),
          ]),
          const SizedBox(height: 4),
          field('From', step.from),
          field('To', step.to),
          const SizedBox(height: 4),
          Text(step.timeText, style: muted),
          const SizedBox(height: 4),
          Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('${step.from} → ${step.to} · $mode · ${fare.text}', key: Key('ride-fare-${step.sequence}')),
            if (fare.negotiable && fare.amount != null) _Tag(text: 'Negotiable', color: scheme.tertiary),
          ]),
          if (extra != null) ...[const SizedBox(height: 4), extra!],
        ]),
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  const _Tag({required this.text, required this.color});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(8)),
        child: Text(text, style: TextStyle(fontSize: 11.5, color: color, fontWeight: FontWeight.w700)),
      );
}
