import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../reviews/models/review.dart';
import '../../reviews/services/review_api_service.dart';
import '../../reviews/widgets/review_avatar.dart';
import 'section_state_card.dart';

/// Recent Reviews — the most recent real tourist review across every destination
/// (`GET /api/v1/reviews/recent`). Shows just the single newest review as a featured card; the
/// full list lives behind the section header's "View All" (`AllReviewsScreen`), which reuses the
/// same [ReviewCard] this file exports.
class RecentReviewsFeed extends StatefulWidget {
  const RecentReviewsFeed({super.key, this.api});

  /// Injectable for tests; defaults to the real API service.
  final ReviewApiService? api;

  @override
  State<RecentReviewsFeed> createState() => _RecentReviewsFeedState();
}

class _RecentReviewsFeedState extends State<RecentReviewsFeed> {
  late final ReviewApiService _api = widget.api ?? ReviewApiService();

  bool _loading = true;
  Object? _error;
  List<Review> _reviews = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final reviews = await _api.getRecentReviews(limit: 10);
      if (!mounted) return;
      setState(() { _reviews = reviews; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() { _error = e; _loading = false; });
    }
  }

  void _openDestination(Review review) {
    final name = review.destinationName;
    if (name == null) return;
    final dest = context.read<TouristDestinationRepository>().findByName(name);
    if (dest == null) return; // the review's destination may have been unpublished since
    context.push(AppRouter.destinationDetails, extra: dest);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    if (_loading) {
      return SectionStateCard(message: l10n.loading, isLoading: true);
    }
    if (_error != null) {
      return SectionStateCard(isError: true, message: l10n.serverUnreachable, onRetry: _load);
    }
    if (_reviews.isEmpty) {
      return SectionStateCard(icon: Icons.rate_review_outlined, message: l10n.recentReviewsEmpty);
    }

    final newest = _reviews.first;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: ReviewCard(
        review: newest,
        onTap: () => _openDestination(newest),
      ),
    );
  }
}

String relativeReviewTime(DateTime t) {
  final diff = DateTime.now().difference(t);
  if (diff.inDays >= 1) return '${diff.inDays}d ago';
  if (diff.inHours >= 1) return '${diff.inHours}h ago';
  if (diff.inMinutes >= 1) return '${diff.inMinutes}m ago';
  return 'Just now';
}

/// Full-width featured review card — star rating + relative time, the comment, and an
/// author row with a "more" button that opens the full review without leaving the current
/// screen. Shared by the Home screen's single-review preview and [AllReviewsScreen]'s full list.
class ReviewCard extends StatelessWidget {
  const ReviewCard({super.key, required this.review, required this.onTap});
  final Review review;
  final VoidCallback onTap;

  void _showFullReview(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _ReviewDetailsSheet(review: review),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: double.infinity,
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color: isDark ? DarkColors.card : Colors.white,
          borderRadius: BorderRadius.circular(18.r),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: isDark ? 0.25 : 0.06),
              blurRadius: 16,
              offset: const Offset(0, 5),
            ),
          ],
          border: isDark ? Border.all(color: DarkColors.border) : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Row(
                  children: List.generate(5, (i) => Icon(
                        i < review.rating ? Icons.star_rounded : Icons.star_border_rounded,
                        size: 16.sp,
                        color: AppColors.warning,
                      )),
                ),
                const Spacer(),
                Text(
                  relativeReviewTime(review.createdAt),
                  style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary),
                ),
              ],
            ),
            if (review.comment.isNotEmpty) ...[
              SizedBox(height: 10.h),
              Text(
                review.comment,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 13.sp, color: AppColors.textPrimary, height: 1.45),
              ),
            ],
            SizedBox(height: 12.h),
            Row(
              children: [
                ReviewAvatar(name: review.authorName, avatarUrl: review.authorAvatarUrl, size: 28.r),
                SizedBox(width: 10.w),
                Expanded(
                  child: Text(
                    review.authorName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                  ),
                ),
                GestureDetector(
                  onTap: () => _showFullReview(context),
                  child: Container(
                    width: 30.r,
                    height: 30.r,
                    decoration: BoxDecoration(
                      color: isDark ? DarkColors.background : AppColors.backgroundStart,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(Icons.more_horiz_rounded, size: 18.sp, color: AppColors.textSecondary),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ReviewDetailsSheet extends StatelessWidget {
  const _ReviewDetailsSheet({required this.review});
  final Review review;

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 24.h + MediaQuery.of(context).padding.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ReviewAvatar(name: review.authorName, avatarUrl: review.authorAvatarUrl, size: 36.r),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(review.authorName,
                          style: TextStyle(fontSize: 14.5.sp, fontWeight: FontWeight.w800)),
                      Row(
                        children: List.generate(5, (i) => Icon(
                              i < review.rating ? Icons.star_rounded : Icons.star_border_rounded,
                              size: 13.sp,
                              color: AppColors.warning,
                            )),
                      ),
                    ],
                  ),
                ),
                Text(relativeReviewTime(review.createdAt),
                    style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
              ],
            ),
            if (review.destinationName != null) ...[
              SizedBox(height: 10.h),
              Row(
                children: [
                  Icon(Icons.location_on_rounded, size: 13.sp, color: AppColors.primary),
                  SizedBox(width: 4.w),
                  Text(review.destinationName!,
                      style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w600, color: AppColors.primary)),
                ],
              ),
            ],
            if (review.comment.isNotEmpty) ...[
              SizedBox(height: 14.h),
              Text(
                review.comment,
                style: TextStyle(fontSize: 13.5.sp, height: 1.55, color: AppColors.textPrimary),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
