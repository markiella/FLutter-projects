import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/recent_searches/recent_search_store.dart';
import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../home/widgets/section_state_card.dart';

/// Profile → My Activity → Recent searches. The list lives only on this device (it's never sent
/// to the server); here it can be re-run, removed one by one, or cleared.
class RecentSearchesScreen extends StatelessWidget {
  const RecentSearchesScreen({super.key});

  static const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  void _run(BuildContext context, RecentSearch s) {
    final dest = context.read<TouristDestinationRepository>().findByName(s.destinationName);
    if (dest == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('That destination is no longer available.')),
      );
      return;
    }
    final payload = TransitionPayload.fromDestination(
      id: dest.id,
      name: dest.title,
      imageAsset: dest.imageAsset,
    ).copyWith(originName: s.originName, useDirectRoute: true, travelDate: s.travelDate);
    context.push(AppRouter.generating, extra: payload);
  }

  Future<void> _confirmClear(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear recent searches?'),
        content: const Text('This removes the list from this device. It cannot be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Clear')),
        ],
      ),
    );
    if (ok == true && context.mounted) await context.read<RecentSearchesStore>().clear();
  }

  @override
  Widget build(BuildContext context) {
    final store = context.watch<RecentSearchesStore>();
    final searches = store.searches;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Recent searches'),
        actions: [
          if (searches.isNotEmpty)
            TextButton(onPressed: () => _confirmClear(context), child: const Text('Clear all')),
        ],
      ),
      body: searches.isEmpty
          ? Center(
              child: SectionStateCard(
                icon: Icons.history_rounded,
                message: 'No recent searches yet. Routes you look up will show here.',
              ),
            )
          : ListView.separated(
              padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 32.h),
              itemCount: searches.length,
              separatorBuilder: (_, _) => SizedBox(height: 10.h),
              itemBuilder: (context, i) {
                final s = searches[i];
                final d = s.travelDate;
                return Dismissible(
                  key: ValueKey('${s.originName}|${s.destinationName}|${d.toIso8601String()}'),
                  direction: DismissDirection.endToStart,
                  onDismissed: (_) => store.remove(s),
                  background: Container(
                    alignment: Alignment.centerRight,
                    padding: EdgeInsets.only(right: 20.w),
                    decoration: BoxDecoration(
                      color: AppColors.danger.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(16.r),
                    ),
                    child: Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                  ),
                  child: Material(
                    color: Theme.of(context).cardColor,
                    borderRadius: BorderRadius.circular(16.r),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(16.r),
                      onTap: () => _run(context, s),
                      child: Container(
                        padding: EdgeInsets.all(14.r),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(16.r),
                          border: Border.all(color: AppColors.divider),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.history_rounded, color: AppColors.primary, size: 22.sp),
                            SizedBox(width: 12.w),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('${s.originName} → ${s.destinationName}',
                                      style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w700)),
                                  SizedBox(height: 2.h),
                                  Text('Travel date: ${_months[d.month - 1]} ${d.day}, ${d.year}',
                                      style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary)),
                                ],
                              ),
                            ),
                            Icon(Icons.replay_rounded, size: 18.sp, color: AppColors.textSecondary),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
    );
  }
}
