import 'package:flutter/material.dart';

import '../../../core/constants/app_assets.dart';
import '../../../l10n/app_localizations.dart';
import 'section_state_card.dart';

/// Local Services (accommodation, rentals, tour guides, etc.).
///
/// The backend has no service/business model, collection or endpoint yet — the previous
/// hardcoded sample businesses (fake names, fake phone numbers) were removed. Shows an honest
/// empty state until a real local-services API exists, matching [EventsSection]'s pattern for
/// the same situation.
class ServicesSection extends StatelessWidget {
  const ServicesSection({super.key});

  @override
  Widget build(BuildContext context) {
    return SectionStateCard(
      icon:        Icons.storefront_outlined,
      lottieAsset: AppAssets.serviceLottie,
      message:     AppLocalizations.of(context)!.servicesEmpty,
    );
  }
}
