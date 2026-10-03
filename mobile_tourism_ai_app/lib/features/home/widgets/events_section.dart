import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';
import 'section_state_card.dart';

/// Upcoming Events.
///
/// The backend has no event model, collection or endpoint yet (see the audit
/// report), so there is nothing real to display. Hardcoded sample events were
/// removed; this shows an honest empty state until an events API exists.
class EventsSection extends StatelessWidget {
  const EventsSection({super.key});

  @override
  Widget build(BuildContext context) {
    return SectionStateCard(
      icon:    Icons.event_busy_rounded,
      message: AppLocalizations.of(context)!.eventsEmpty,
    );
  }
}
