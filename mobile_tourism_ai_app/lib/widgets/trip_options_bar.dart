import 'package:flutter/material.dart';

import '../core/preferences/trip_options.dart';

/// Passengers (− n +), Per head / Per trip, and the departure time — bound to [TripOptions.instance], so Plan a trip,
/// route selection and the map card always agree. [compact] drops the labels for the map card.
class TripOptionsBar extends StatelessWidget {
  const TripOptionsBar({super.key, this.compact = false, this.showTime = true});

  final bool compact;
  final bool showTime;

  static String timeLabel(TripOptions o) {
    if (o.departsNow) return 'Leave now';
    final t = o.departAt;
    final now = DateTime.now();
    final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
    final hm = '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}';
    final today = t.year == now.year && t.month == now.month && t.day == now.day;
    return today ? 'Leave $hm' : 'Leave ${t.month}/${t.day} $hm';
  }

  Future<void> _pickTime(BuildContext context) async {
    final o = TripOptions.instance;
    final at = o.departAt;
    final picked = await showTimePicker(context: context, initialTime: TimeOfDay(hour: at.hour, minute: at.minute));
    if (picked == null) return;
    o.setDepartAt(DateTime(at.year, at.month, at.day, picked.hour, picked.minute));
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListenableBuilder(
      listenable: TripOptions.instance,
      builder: (context, _) {
        final o = TripOptions.instance;
        final pax = Row(mainAxisSize: MainAxisSize.min, children: [
          if (!compact) ...[Icon(Icons.group_rounded, size: 18, color: scheme.primary), const SizedBox(width: 6)],
          _RoundButton(
            key: const Key('trip-pax-minus'),
            icon: Icons.remove_rounded,
            onTap: o.passengers > 1 ? () => o.passengers = o.passengers - 1 : null,
          ),
          SizedBox(
            width: compact ? 52 : 74,
            child: Text(
              compact ? '${o.passengers}' : '${o.passengers} ${o.passengers == 1 ? 'person' : 'people'}',
              key: const Key('trip-pax-count'),
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
          _RoundButton(
            key: const Key('trip-pax-plus'),
            icon: Icons.add_rounded,
            onTap: o.passengers < TripOptions.maxPassengers ? () => o.passengers = o.passengers + 1 : null,
          ),
        ]);
        final basis = SegmentedButton<String>(
          showSelectedIcon: false,
          style: const ButtonStyle(visualDensity: VisualDensity.compact, tapTargetSize: MaterialTapTargetSize.shrinkWrap),
          segments: const [
            ButtonSegment(value: 'per_head', label: Text('Per head', key: Key('trip-basis-head'))),
            ButtonSegment(value: 'per_trip', label: Text('Per trip', key: Key('trip-basis-trip'))),
          ],
          selected: {o.basis},
          onSelectionChanged: (s) => o.basis = s.first,
        );
        final time = ActionChip(
          key: const Key('trip-depart'),
          avatar: Icon(Icons.schedule_rounded, size: 16, color: scheme.primary),
          label: Text(timeLabel(o)),
          onPressed: () => _pickTime(context),
        );
        return Wrap(
          spacing: 10,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [pax, basis, if (showTime) time],
        );
      },
    );
  }
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({super.key, required this.icon, required this.onTap});
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => InkResponse(
        onTap: onTap,
        radius: 20,
        child: Container(
          width: 30,
          height: 30,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
          ),
          child: Icon(icon, size: 18, color: onTap == null ? Theme.of(context).disabledColor : null),
        ),
      );
}
