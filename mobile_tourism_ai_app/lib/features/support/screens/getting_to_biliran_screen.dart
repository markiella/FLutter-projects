import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../models/support_models.dart';
import '../repositories/support_repository.dart';
import '../widgets/support_widgets.dart';

/// "Getting to Biliran": how to reach the island from outside (Tacloban, Ormoc, Cebu, Manila…), as published by
/// the Tourism Office in the admin web (`GET /support/gateways`). Saved on the phone, so it also opens offline.
class GettingToBiliranScreen extends StatelessWidget {
  const GettingToBiliranScreen({super.key, this.loader});

  /// Injectable for tests; defaults to the Tourism Office's published guides.
  final Future<Loaded<List<TravelGateway>>> Function()? loader;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Getting to Biliran')),
      body: LoadedBody<List<TravelGateway>>(
        loader: loader ?? () => SupportRepository().gateways(),
        builder: (context, gateways, fromCache) => ListView(
          padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 32.h),
          children: [
            if (fromCache) const SavedCopyNote(),
            Text(
              'Biliran is reached by land over the Biliran Bridge from Leyte, or by sea. Pick where you are coming '
              'from; once you arrive, plan your trip inside Biliran from the starting point shown.',
              style: TextStyle(fontSize: 12.5.sp, height: 1.45, color: AppColors.textSecondary),
            ),
            SizedBox(height: 14.h),
            if (gateways.isEmpty)
              Padding(
                padding: EdgeInsets.only(top: 32.h),
                child: Center(
                  child: Text('The Tourism Office has not published travel guides yet.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13.sp, color: AppColors.textSecondary)),
                ),
              ),
            for (final g in gateways) ...[
              _GatewayCard(gateway: g),
              SizedBox(height: 14.h),
            ],
          ],
        ),
      ),
    );
  }
}

class _GatewayCard extends StatelessWidget {
  const _GatewayCard({required this.gateway});
  final TravelGateway gateway;

  static IconData iconFor(String mode) => switch (mode) {
        'Plane' => Icons.flight_rounded,
        'Bus' => Icons.directions_bus_rounded,
        'Van' => Icons.airport_shuttle_rounded,
        'Ferry' || 'RoRo' => Icons.directions_boat_rounded,
        'Jeepney' => Icons.directions_bus_filled_rounded,
        'Tricycle' => Icons.two_wheeler_rounded,
        'Taxi' => Icons.local_taxi_rounded,
        'Walk' => Icons.directions_walk_rounded,
        _ => Icons.route_rounded,
      };

  @override
  Widget build(BuildContext context) {
    final g = gateway;
    final facts = [g.totalTimeText, g.fareRangeText].where((t) => t.trim().isNotEmpty).join(' · ');
    final updated = g.updatedAt;
    return Container(
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(18.r),
        border: Border.all(color: AppColors.divider),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(g.name, style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
          if (facts.isNotEmpty) ...[
            SizedBox(height: 2.h),
            Text(facts, style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700, color: AppColors.primary)),
          ],
          if (g.summary.isNotEmpty) ...[
            SizedBox(height: 6.h),
            Text(g.summary, style: TextStyle(fontSize: 12.sp, height: 1.4, color: AppColors.textSecondary)),
          ],
          SizedBox(height: 12.h),
          for (var i = 0; i < g.steps.length; i++)
            _StepRow(step: g.steps[i], icon: iconFor(g.steps[i].mode), last: i == g.steps.length - 1),
          if (g.tips.isNotEmpty) ...[
            SizedBox(height: 8.h),
            for (final t in g.tips)
              Padding(
                padding: EdgeInsets.only(bottom: 4.h),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(Icons.lightbulb_outline_rounded, size: 14.sp, color: AppColors.warning),
                    SizedBox(width: 6.w),
                    Expanded(child: Text(t, style: TextStyle(fontSize: 11.5.sp, height: 1.4, color: AppColors.textSecondary))),
                  ],
                ),
              ),
          ],
          if (updated != null) ...[
            SizedBox(height: 6.h),
            Text('Last updated by the Tourism Office: ${updated.year}-${updated.month.toString().padLeft(2, '0')}-${updated.day.toString().padLeft(2, '0')}',
                style: TextStyle(fontSize: 10.5.sp, color: AppColors.textSecondary, fontStyle: FontStyle.italic)),
          ],
          if (g.arrivalStartingPoint.isNotEmpty) ...[
            SizedBox(height: 10.h),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: () => context.push(AppRouter.planTrip, extra: g.arrivalStartingPoint),
                icon: const Icon(Icons.route_rounded),
                label: Text('Plan my trip from ${g.arrivalStartingPoint}'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _StepRow extends StatelessWidget {
  const _StepRow({required this.step, required this.icon, required this.last});
  final GatewayStep step;
  final IconData icon;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final facts = [step.durationText, step.fareText].where((t) => t.trim().isNotEmpty).join(' · ');
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Column(
            children: [
              Container(
                width: 30.r,
                height: 30.r,
                decoration: const BoxDecoration(color: AppColors.primary, shape: BoxShape.circle),
                child: Icon(icon, size: 16.sp, color: Colors.white),
              ),
              if (!last) Expanded(child: Container(width: 2, color: AppColors.divider)),
            ],
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: last ? 0 : 12.h, top: 4.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${step.mode}: ${step.fromName} → ${step.toName}',
                      style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
                  if (facts.isNotEmpty)
                    Text(facts, style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary)),
                  if (step.note.isNotEmpty)
                    Text(step.note, style: TextStyle(fontSize: 11.sp, height: 1.35, color: AppColors.textSecondary)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
