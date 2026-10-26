import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../auth/repositories/auth_repository.dart';
import '../models/support_models.dart';
import '../repositories/support_repository.dart';
import '../widgets/support_widgets.dart';

/// Profile → Emergency & Safety. Every number here comes from the admin-managed directory
/// (`GET /support/emergency-contacts`); nothing is hardcoded. Entries the Tourism Office hasn't
/// filled in yet are shown honestly as "Number not yet provided" with no call button.
class EmergencyScreen extends StatelessWidget {
  const EmergencyScreen({super.key});

  static IconData _iconFor(String category) {
    switch (category) {
      case 'National Hotline': return Icons.emergency_rounded;
      case 'Disaster Response': return Icons.crisis_alert_rounded;
      case 'Coast Guard': return Icons.directions_boat_rounded;
      case 'Police': return Icons.local_police_rounded;
      case 'Fire': return Icons.local_fire_department_rounded;
      case 'Hospital': return Icons.local_hospital_rounded;
      case 'Tourism Office': return Icons.travel_explore_rounded;
      default: return Icons.phone_in_talk_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Emergency & Safety')),
      body: LoadedBody<List<EmergencyContactItem>>(
        loader: () => SupportRepository().emergencyContacts(),
        builder: (context, contacts, fromCache) {
          final myEmergency = context.watch<AuthRepository>().currentSession.emergencyContact?.trim() ?? '';
          return ListView(
            padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 32.h),
            children: [
              if (fromCache) const SavedCopyNote(),
              if (myEmergency.isNotEmpty) _MyEmergencyCard(value: myEmergency),
              if (contacts.isEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 40.h),
                  child: Center(
                    child: Text('No emergency numbers have been listed yet.',
                        style: TextStyle(fontSize: 13.sp, color: AppColors.textSecondary)),
                  ),
                ),
              for (final c in contacts) _ContactCard(contact: c),
            ],
          );
        },
      ),
    );
  }
}

class _ContactCard extends StatelessWidget {
  const _ContactCard({required this.contact});
  final EmergencyContactItem contact;

  @override
  Widget build(BuildContext context) {
    final urgent = contact.category == 'National Hotline';
    final color = urgent ? const Color(0xFFDC2626) : AppColors.primary;
    final cs = Theme.of(context).colorScheme;
    final subtitle = [
      if (contact.description.isNotEmpty) contact.description,
      if (contact.municipality.isNotEmpty) contact.municipality,
    ].join(' · ');

    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: urgent ? color.withValues(alpha: 0.07) : Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(18.r),
        border: Border.all(color: urgent ? color.withValues(alpha: 0.35) : AppColors.divider),
      ),
      child: Row(
        children: [
          Container(
            width: 46.r,
            height: 46.r,
            decoration: BoxDecoration(color: color.withValues(alpha: 0.12), shape: BoxShape.circle),
            child: Icon(EmergencyScreen._iconFor(contact.category), color: color, size: 22.sp),
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(contact.name,
                    style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w800, color: cs.onSurface)),
                if (subtitle.isNotEmpty) ...[
                  SizedBox(height: 2.h),
                  Text(subtitle, style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                ],
                SizedBox(height: 4.h),
                Text(
                  contact.hasPhone ? contact.phone : 'Number not yet provided',
                  style: TextStyle(
                    fontSize: contact.hasPhone ? 14.sp : 11.5.sp,
                    fontWeight: contact.hasPhone ? FontWeight.w800 : FontWeight.w500,
                    fontStyle: contact.hasPhone ? FontStyle.normal : FontStyle.italic,
                    color: contact.hasPhone ? color : AppColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          if (contact.hasPhone)
            FilledButton.icon(
              onPressed: () => launchExternal(context, Uri(scheme: 'tel', path: contact.dialable)),
              icon: Icon(Icons.call_rounded, size: 16.sp),
              label: const Text('Call'),
              style: FilledButton.styleFrom(
                backgroundColor: color,
                minimumSize: const Size(0, 40),
                padding: EdgeInsets.symmetric(horizontal: 14.w),
              ),
            ),
        ],
      ),
    );
  }
}

/// The tourist's own emergency contact from their profile (set under Edit Profile).
class _MyEmergencyCard extends StatelessWidget {
  const _MyEmergencyCard({required this.value});
  final String value;

  @override
  Widget build(BuildContext context) {
    final digits = value.replaceAll(RegExp(r'[^0-9+]'), '');
    final callable = digits.replaceAll('+', '').length >= 7;
    return Container(
      margin: EdgeInsets.only(bottom: 14.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(18.r),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.25)),
      ),
      child: Row(
        children: [
          Icon(Icons.health_and_safety_rounded, color: AppColors.primary, size: 26.sp),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Your emergency contact',
                    style: TextStyle(fontSize: 11.sp, fontWeight: FontWeight.w700, color: AppColors.textSecondary)),
                SizedBox(height: 2.h),
                Text(value, style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w800)),
              ],
            ),
          ),
          if (callable)
            IconButton.filled(
              onPressed: () => launchExternal(context, Uri(scheme: 'tel', path: digits)),
              icon: const Icon(Icons.call_rounded),
            ),
        ],
      ),
    );
  }
}
