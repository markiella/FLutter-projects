import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../home/widgets/section_state_card.dart';
import '../models/support_models.dart';
import '../services/support_api_service.dart';

/// Profile → My Reviews: every review the signed-in tourist has written, with its moderation
/// state so a hidden/under-review one isn't a mystery.
class MyReviewsScreen extends StatefulWidget {
  const MyReviewsScreen({super.key});

  @override
  State<MyReviewsScreen> createState() => _MyReviewsScreenState();
}

class _MyReviewsScreenState extends State<MyReviewsScreen> {
  final _api = SupportApiService();
  late Future<List<MyReviewItem>> _future = _api.getMyReviews();

  void _reload() => setState(() => _future = _api.getMyReviews());

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      appBar: AppBar(title: const Text('My Reviews')),
      body: FutureBuilder<List<MyReviewItem>>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return Center(child: SectionStateCard(message: l10n.loading, isLoading: true));
          }
          if (snap.hasError) {
            final e = snap.error!;
            return Center(
              child: SectionStateCard(
                isError: true,
                message: isConnectivityError(e) ? l10n.serverUnreachable : l10n.routeSuggestionsError,
                onRetry: _reload,
              ),
            );
          }
          final reviews = snap.requireData;
          if (reviews.isEmpty) {
            return Center(
              child: SectionStateCard(
                icon: Icons.rate_review_outlined,
                message: "You haven't written any reviews yet. Open a destination and tap “Write a review”.",
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView.separated(
              padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 32.h),
              itemCount: reviews.length,
              separatorBuilder: (_, _) => SizedBox(height: 12.h),
              itemBuilder: (_, i) => _ReviewCard(review: reviews[i]),
            ),
          );
        },
      ),
    );
  }
}

class _ReviewCard extends StatelessWidget {
  const _ReviewCard({required this.review});
  final MyReviewItem review;

  @override
  Widget build(BuildContext context) {
    final date = review.createdAt;
    final dateText = date == null ? '' : '${date.day}/${date.month}/${date.year}';
    final destRepo = context.read<TouristDestinationRepository>();
    final destination = destRepo.destinations.where((d) => d.backendId == review.destinationId).firstOrNull;

    return Material(
      color: Theme.of(context).cardColor,
      borderRadius: BorderRadius.circular(18.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(18.r),
        onTap: destination == null ? null : () => context.push(AppRouter.destinationDetails, extra: destination),
        child: Container(
          padding: EdgeInsets.all(14.r),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18.r),
            border: Border.all(color: AppColors.divider),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(review.destinationName,
                        style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w800)),
                  ),
                  if (!review.isPublic)
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                      decoration: BoxDecoration(
                        color: AppColors.warning.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        review.status == 'reported' ? 'Under review' : 'Hidden',
                        style: TextStyle(fontSize: 10.sp, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                      ),
                    ),
                ],
              ),
              SizedBox(height: 6.h),
              Row(
                children: [
                  for (var s = 1; s <= 5; s++)
                    Icon(s <= review.rating ? Icons.star_rounded : Icons.star_border_rounded,
                        size: 18.sp, color: AppColors.warning),
                  SizedBox(width: 8.w),
                  Text(dateText, style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                ],
              ),
              if (review.comment.trim().isNotEmpty) ...[
                SizedBox(height: 8.h),
                Text(review.comment, style: TextStyle(fontSize: 12.5.sp, height: 1.5)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
