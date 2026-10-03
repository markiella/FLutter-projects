import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';
import 'section_state_card.dart';

/// Tourist Moments.
///
/// The backend has no posts/comments/likes/moderation models or endpoints yet
/// (see the audit report). The previous hardcoded fake posts, authors and
/// engagement counts were removed; this shows an honest empty state until a
/// community-posts API exists.
class TouristMomentsFeed extends StatelessWidget {
  const TouristMomentsFeed({super.key});

  @override
  Widget build(BuildContext context) {
    return SectionStateCard(
      icon:    Icons.photo_camera_back_outlined,
      message: AppLocalizations.of(context)!.momentsEmpty,
    );
  }
}
