import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../listing_tabs.dart';
import '../widgets/category_style.dart';
import '../widgets/section_state_card.dart';

/// The categories that exist in one tab's loaded data (Go / Eat / Stay), with real counts. Tapping one opens that
/// tab's list filtered to it.
class CategoryListPage extends StatelessWidget {
  const CategoryListPage({super.key, this.listingType = 'Go'});

  /// 'Go', 'Eat' or 'Stay'.
  final String listingType;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final repo = context.watch<TouristDestinationRepository>();

    // lower-case value -> (display value, count)
    final counts = <String, (String, int)>{};
    for (final d in repo.listingsOf(listingType)) {
      final c = d.category.trim();
      if (c.isEmpty) continue;
      final prev = counts[c.toLowerCase()];
      counts[c.toLowerCase()] = (c, (prev?.$2 ?? 0) + 1);
    }
    final entries = counts.values.toList();

    return Scaffold(
      backgroundColor: AppColors.backgroundStart,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation:       0,
        surfaceTintColor: Colors.transparent,
        leading: IconButton(
          tooltip: MaterialLocalizations.of(context).backButtonTooltip,
          icon: Icon(Icons.arrow_back_ios_rounded,
              size: 18.sp, color: AppColors.textPrimary),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          listingType == 'Go' ? l10n.categoriesPageTitle : '${ListingTabs.label(listingType)} · categories',
          style: TextStyle(
            fontSize:   17.sp,
            fontWeight: FontWeight.w800,
            color:      AppColors.textPrimary,
          ),
        ),
        centerTitle: true,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppColors.divider),
        ),
      ),
      body: Column(
        children: [
          if (repo.isUsingFallbackOf(listingType))
            SectionStateCard(
              isError: true,
              message: l10n.offlineDataNotice,
              onRetry: () => repo.fetchListings(listingType),
            ),
          Expanded(
            child: repo.isLoadingOf(listingType) && entries.isEmpty
                ? SectionStateCard(message: l10n.loading, isLoading: true)
                : entries.isEmpty
                    ? SectionStateCard(
                        icon:    Icons.category_outlined,
                        message: ListingTabs.empty(listingType, goText: l10n.noDestinationsAvailable),
                        onRetry: () => repo.fetchListings(listingType),
                      )
                    : ListView.separated(
                        physics: const BouncingScrollPhysics(),
                        padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 80.h),
                        itemCount: entries.length,
                        separatorBuilder: (_, _) => SizedBox(height: 12.h),
                        itemBuilder: (context, i) =>
                            _CategoryCard(category: entries[i].$1, count: entries[i].$2, listingType: listingType),
                      ),
          ),
        ],
      ),
    );
  }
}

class _CategoryCard extends StatelessWidget {
  const _CategoryCard({required this.category, required this.count, required this.listingType});
  final String category;
  final int    count;
  final String listingType;

  @override
  Widget build(BuildContext context) {
    final l10n  = AppLocalizations.of(context)!;
    final style = categoryStyle(category, l10n);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18.r),
      elevation: 1,
      child: InkWell(
        borderRadius: BorderRadius.circular(18.r),
        onTap: () => context.push(AppRouter.destinations, extra: ListingArgs(listingType: listingType, category: category)),
        child: Container(
          constraints: const BoxConstraints(minHeight: 64),
          padding: EdgeInsets.all(16.r),
          child: Row(
            children: [
              Container(
                width:  44.r,
                height: 44.r,
                decoration: BoxDecoration(
                  color:        style.$3.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14.r),
                ),
                child: Icon(style.$2, color: style.$3, size: 22.sp),
              ),
              SizedBox(width: 14.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(style.$1,
                        style: TextStyle(
                            fontSize: 15.sp,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textPrimary)),
                    SizedBox(height: 2.h),
                    Text(l10n.destinationsCount(count),
                        style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: AppColors.textSecondary),
            ],
          ),
        ),
      ),
    );
  }
}
