import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../models/support_models.dart';
import '../repositories/support_repository.dart';
import '../widgets/support_widgets.dart';

/// Profile → Help & FAQ. Entries come from the admin web (`GET /support/faqs`), grouped by the
/// category the Tourism Office assigned.
class FaqScreen extends StatelessWidget {
  const FaqScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Help & FAQ')),
      body: LoadedBody<List<FaqEntry>>(
        loader: () => SupportRepository().faqs(),
        builder: (context, faqs, fromCache) {
          final grouped = <String, List<FaqEntry>>{};
          for (final f in faqs) {
            grouped.putIfAbsent(f.category, () => []).add(f);
          }
          return ListView(
            padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 32.h),
            children: [
              if (fromCache) const SavedCopyNote(),
              if (faqs.isEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 40.h, bottom: 24.h),
                  child: Center(
                    child: Text('No help articles have been published yet.',
                        style: TextStyle(fontSize: 13.sp, color: AppColors.textSecondary)),
                  ),
                ),
              for (final entry in grouped.entries) ...[
                Padding(
                  padding: EdgeInsets.fromLTRB(4.w, 8.h, 0, 8.h),
                  child: Text(entry.key.toUpperCase(),
                      style: TextStyle(
                          fontSize: 10.5.sp,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.1,
                          color: AppColors.textSecondary)),
                ),
                Container(
                  decoration: BoxDecoration(
                    color: Theme.of(context).cardColor,
                    borderRadius: BorderRadius.circular(18.r),
                    border: Border.all(color: AppColors.divider),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    children: [
                      for (var i = 0; i < entry.value.length; i++) ...[
                        Theme(
                          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                          child: ExpansionTile(
                            tilePadding: EdgeInsets.symmetric(horizontal: 16.w),
                            childrenPadding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 14.h),
                            expandedCrossAxisAlignment: CrossAxisAlignment.start,
                            title: Text(entry.value[i].question,
                                style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w700)),
                            children: [
                              Text(entry.value[i].answer,
                                  style: TextStyle(fontSize: 13.sp, height: 1.55, color: AppColors.textSecondary)),
                            ],
                          ),
                        ),
                        if (i != entry.value.length - 1) Divider(height: 1, color: AppColors.divider),
                      ],
                    ],
                  ),
                ),
              ],
              SizedBox(height: 24.h),
              Container(
                padding: EdgeInsets.all(16.r),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.07),
                  borderRadius: BorderRadius.circular(18.r),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Still need help?',
                        style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w800)),
                    SizedBox(height: 4.h),
                    Text('Reach the Tourism Office, or tell us about wrong information.',
                        style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
                    SizedBox(height: 10.h),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () => context.push('${AppRouter.contentPage}/contact'),
                            icon: const Icon(Icons.support_agent_rounded),
                            label: const Text('Contact'),
                          ),
                        ),
                        SizedBox(width: 10.w),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () => openReportProblem(context),
                            icon: const Icon(Icons.flag_outlined),
                            label: const Text('Report'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
