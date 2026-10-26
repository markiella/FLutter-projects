import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../core/theme/app_colors.dart';
import '../../auth/repositories/auth_repository.dart';
import '../../../widgets/login_required.dart';
import '../models/review.dart';
import '../services/review_api_service.dart';
import 'review_avatar.dart';
import 'package:mobile_tourism_ai_app/core/widgets/app_toast.dart';

/// F18 — reviews list + post/edit-own-review + report, for a destination's details screen.
/// Self-contained: fetches its own data, independent of whatever other sections load.
class ReviewsSection extends StatefulWidget {
  const ReviewsSection({super.key, required this.destinationId});
  final String destinationId;

  @override
  State<ReviewsSection> createState() => _ReviewsSectionState();
}

class _ReviewsSectionState extends State<ReviewsSection> {
  final _api = ReviewApiService();
  List<Review>? _reviews;
  Review? _myReview;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final reviews = await _api.getReviewsForDestination(widget.destinationId);
      Review? mine;
      if (AuthRepository.instance.isLoggedIn) {
        mine = await _api.getMyReview(widget.destinationId);
      }
      if (!mounted) return;
      setState(() {
        _reviews = reviews;
        _myReview = mine;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  Future<void> _openReviewComposer() async {
    if (!await requireLogin(context, action: 'post a review')) return;
    if (!mounted) return;

    final result = await showModalBottomSheet<_ComposerResult>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _ReviewComposerSheet(initial: _myReview),
    );
    if (result == null) return;

    final posted = await _api.postReview(
      destinationId: widget.destinationId,
      rating: result.rating,
      comment: result.comment,
    );
    if (!mounted) return;
    if (posted == null) {
      AppToast.error(context, 'Could not post your review. Please try again.');
      return;
    }
    AppToast.success(context, _myReview == null ? 'Thanks! Your review was posted.' : 'Your review was updated.');
    setState(() => _loading = true);
    await _load();
  }

  Future<void> _report(Review review) async {
    if (!await requireLogin(context, action: 'report a review')) return;
    if (!mounted) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Report this review?'),
        content: const Text('An admin will review it. It will be hidden from the public list in the meantime.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Report')),
        ],
      ),
    );
    if (confirmed != true) return;
    final ok = await _api.reportReview(review.id);
    if (!mounted) return;
    if (!ok) {
      AppToast.error(context, 'Could not report that review. Please try again.');
      return;
    }
    AppToast.success(context, 'Review reported. An admin will look at it.');
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final reviews = _reviews;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(Icons.star_rounded, color: AppColors.warning, size: 18.sp),
            SizedBox(width: 6.w),
            Text(
              'Reviews',
              style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
            ),
            const Spacer(),
            TextButton(
              onPressed: _openReviewComposer,
              child: Text(_myReview != null ? 'Edit your review' : 'Write a review'),
            ),
          ],
        ),
        SizedBox(height: 8.h),
        if (_loading)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 16),
            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
          )
        else if (reviews == null || reviews.isEmpty)
          Padding(
            padding: EdgeInsets.symmetric(vertical: 12.h),
            child: Text(
              'No reviews yet. Be the first to share your experience.',
              style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary),
            ),
          )
        else
          for (final r in reviews)
            Padding(
              padding: EdgeInsets.only(bottom: 10.h),
              child: _ReviewTile(review: r, onReport: () => _report(r)),
            ),
      ],
    );
  }
}

class _ReviewTile extends StatelessWidget {
  const _ReviewTile({required this.review, required this.onReport});
  final Review review;
  final VoidCallback onReport;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppColors.divider),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ReviewAvatar(name: review.authorName, avatarUrl: review.authorAvatarUrl, size: 26.r),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(review.authorName,
                    style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w700)),
              ),
              Row(
                children: List.generate(5, (i) => Icon(
                      i < review.rating ? Icons.star_rounded : Icons.star_border_rounded,
                      size: 13.sp,
                      color: AppColors.warning,
                    )),
              ),
              IconButton(
                icon: Icon(Icons.flag_outlined, size: 15.sp, color: AppColors.textSecondary),
                tooltip: 'Report',
                onPressed: onReport,
                visualDensity: VisualDensity.compact,
              ),
            ],
          ),
          if (review.comment.isNotEmpty) ...[
            SizedBox(height: 4.h),
            Text(review.comment, style: TextStyle(fontSize: 12.sp, color: AppColors.textPrimary, height: 1.4)),
          ],
          if (review.hasOwnerReply) ...[
            SizedBox(height: 8.h),
            Container(
              padding: EdgeInsets.all(8.r),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.06),
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.storefront_rounded, size: 13.sp, color: AppColors.primary),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Owner reply',
                            style: TextStyle(fontSize: 10.5.sp, fontWeight: FontWeight.w700, color: AppColors.primary)),
                        Text(review.ownerReplyText!,
                            style: TextStyle(fontSize: 11.5.sp, color: AppColors.textPrimary)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _ComposerResult {
  const _ComposerResult(this.rating, this.comment);
  final int rating;
  final String comment;
}

class _ReviewComposerSheet extends StatefulWidget {
  const _ReviewComposerSheet({this.initial});
  final Review? initial;

  @override
  State<_ReviewComposerSheet> createState() => _ReviewComposerSheetState();
}

class _ReviewComposerSheetState extends State<_ReviewComposerSheet> {
  late int _rating = widget.initial?.rating ?? 5;
  late final _commentController = TextEditingController(text: widget.initial?.comment ?? '');

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 20.h + MediaQuery.of(context).viewInsets.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            widget.initial != null ? 'Edit your review' : 'Write a review',
            style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w800),
          ),
          SizedBox(height: 14.h),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(5, (i) {
              final starIndex = i + 1;
              return IconButton(
                icon: Icon(
                  starIndex <= _rating ? Icons.star_rounded : Icons.star_border_rounded,
                  color: AppColors.warning,
                  size: 28.sp,
                ),
                onPressed: () => setState(() => _rating = starIndex),
              );
            }),
          ),
          SizedBox(height: 10.h),
          TextField(
            controller: _commentController,
            maxLength: 500,
            maxLines: 4,
            decoration: InputDecoration(
              hintText: 'Share your experience (optional)',
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
            ),
          ),
          SizedBox(height: 10.h),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: () => Navigator.pop(
                context,
                _ComposerResult(_rating, _commentController.text.trim()),
              ),
              child: Text(widget.initial != null ? 'Save changes' : 'Post review'),
            ),
          ),
        ],
      ),
    );
  }
}
