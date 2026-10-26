import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../home/widgets/recent_reviews_feed.dart';
import '../../home/widgets/section_state_card.dart';
import '../models/review.dart';
import '../services/review_api_service.dart';

/// Full list of the most recent visible reviews across every destination — reached from the
/// Home screen's "Recent Reviews" → View All. Backend caps this at 30 (see
/// `review.controller.js#listRecentReviews`), reused here rather than adding a new endpoint.
class AllReviewsScreen extends StatefulWidget {
  const AllReviewsScreen({super.key, this.api});

  final ReviewApiService? api;

  @override
  State<AllReviewsScreen> createState() => _AllReviewsScreenState();
}

class _AllReviewsScreenState extends State<AllReviewsScreen> {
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
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final reviews = await _api.getRecentReviews(limit: 30);
      if (!mounted) return;
      setState(() {
        _reviews = reviews;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  void _openDestination(Review review) {
    final name = review.destinationName;
    if (name == null) return;
    final dest = context.read<TouristDestinationRepository>().findByName(name);
    if (dest == null) return;
    context.push(AppRouter.destinationDetails, extra: dest);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: AppColors.backgroundStart,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_rounded, size: 18.sp, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
        title: Text('Recent Reviews',
            style: TextStyle(fontSize: 17.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
        centerTitle: true,
      ),
      body: _loading
          ? SectionStateCard(message: l10n.loading, isLoading: true)
          : _error != null
              ? SectionStateCard(isError: true, message: l10n.serverUnreachable, onRetry: _load)
              : _reviews.isEmpty
                  ? SectionStateCard(icon: Icons.rate_review_outlined, message: l10n.recentReviewsEmpty)
                  : ListView.separated(
                      padding: EdgeInsets.all(16.r),
                      itemCount: _reviews.length,
                      separatorBuilder: (_, _) => SizedBox(height: 14.h),
                      itemBuilder: (context, i) => ReviewCard(
                        review: _reviews[i],
                        onTap: () => _openDestination(_reviews[i]),
                      ),
                    ),
    );
  }
}
