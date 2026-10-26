import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../core/theme/app_colors.dart';
import '../../../features/events/models/event.dart';
import '../../../features/events/services/event_api_service.dart';
import '../../../l10n/app_localizations.dart';
import 'section_state_card.dart';

/// Upcoming Events — real, admin-curated events from the backend (`GET /api/v1/events`,
/// already filtered to upcoming + active). Shows just the single soonest event as a featured
/// card; the full list lives behind the section header's "View All" (`AllEventsScreen`), which
/// reuses the same [EventCard] and [showEventDetails] this file exports.
class EventsSection extends StatefulWidget {
  const EventsSection({super.key, this.api});

  /// Injectable for tests; defaults to the real API service.
  final EventApiService? api;

  @override
  State<EventsSection> createState() => _EventsSectionState();
}

class _EventsSectionState extends State<EventsSection> {
  late final EventApiService _api = widget.api ?? EventApiService();

  bool _loading = true;
  Object? _error;
  List<EventItem> _events = const [];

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
      final events = await _api.getUpcomingEvents();
      if (!mounted) return;
      setState(() {
        _events = events;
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

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    if (_loading) {
      return SectionStateCard(message: l10n.loading, isLoading: true);
    }
    if (_error != null) {
      return SectionStateCard(
        isError: true,
        message: l10n.serverUnreachable,
        onRetry: _load,
      );
    }
    if (_events.isEmpty) {
      return SectionStateCard(
        icon: Icons.event_busy_rounded,
        message: l10n.eventsEmpty,
      );
    }

    final soonest = _events.first;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: EventCard(
        event: soonest,
        onTap: () => showEventDetails(context, soonest),
      ),
    );
  }
}

const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/// Full-width featured event card — image with a category badge overlay, a date badge, title,
/// location, a short description, and a circular "open" affordance. Shared by the Home screen's
/// single-event preview and [AllEventsScreen]'s full list so both look identical.
class EventCard extends StatelessWidget {
  const EventCard({super.key, required this.event, required this.onTap});
  final EventItem event;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: double.infinity,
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
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (event.imageUrl != null)
              Stack(
                children: [
                  _EventImage(url: event.imageUrl!, height: 170.h),
                  Positioned(
                    top: 12.h,
                    left: 12.w,
                    child: Container(
                      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.45),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.calendar_month_rounded, size: 12.sp, color: Colors.white),
                          SizedBox(width: 5.w),
                          Text(
                            event.category,
                            style: TextStyle(fontSize: 11.sp, fontWeight: FontWeight.w700, color: Colors.white),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            Padding(
              padding: EdgeInsets.all(14.r),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 52.r,
                    height: 52.r,
                    decoration: BoxDecoration(
                      color: AppColors.accentSoft.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          '${event.startDate.day}',
                          style: TextStyle(fontSize: 19.sp, fontWeight: FontWeight.w800, color: AppColors.accentSoft),
                        ),
                        Text(
                          _months[event.startDate.month - 1],
                          style: TextStyle(fontSize: 10.sp, fontWeight: FontWeight.w700, color: AppColors.accentSoft),
                        ),
                      ],
                    ),
                  ),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          event.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 15.sp,
                            fontWeight: FontWeight.w800,
                            color: isDark ? DarkColors.text : AppColors.textPrimary,
                          ),
                        ),
                        if (event.location.isNotEmpty) ...[
                          SizedBox(height: 3.h),
                          Row(
                            children: [
                              Icon(Icons.location_on_rounded, size: 12.sp, color: AppColors.textSecondary),
                              SizedBox(width: 3.w),
                              Expanded(
                                child: Text(
                                  event.location,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary),
                                ),
                              ),
                            ],
                          ),
                        ],
                        if (event.description.isNotEmpty) ...[
                          SizedBox(height: 6.h),
                          Text(
                            event.description,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary, height: 1.4),
                          ),
                        ],
                      ],
                    ),
                  ),
                  SizedBox(width: 8.w),
                  Container(
                    width: 34.r,
                    height: 34.r,
                    decoration: BoxDecoration(
                      color: AppColors.primary.withValues(alpha: isDark ? 0.20 : 0.10),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(Icons.arrow_forward_rounded,
                        size: 16.sp, color: isDark ? AppColors.oceanCyan : AppColors.primary),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Network image with a graceful fallback — never shows a broken-image icon or blank gap when
/// the URL fails to load (wrong link, offline, 404); falls back to a plain placeholder instead.
class _EventImage extends StatelessWidget {
  const _EventImage({required this.url, required this.height});
  final String url;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Image.network(
      url,
      height: height,
      width: double.infinity,
      fit: BoxFit.cover,
      loadingBuilder: (context, child, progress) {
        if (progress == null) return child;
        return Container(
          height: height,
          color: AppColors.backgroundStart,
          child: const Center(
            child: SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
          ),
        );
      },
      errorBuilder: (context, error, stack) => Container(
        height: height,
        color: AppColors.primary.withValues(alpha: 0.08),
        child: Icon(
          Icons.image_not_supported_outlined,
          color: AppColors.primary.withValues(alpha: 0.4),
          size: 22.sp,
        ),
      ),
    );
  }
}

/// Opens the full event details bottom sheet — shared by the Home preview and the full list.
void showEventDetails(BuildContext context, EventItem event) {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => _EventDetailsSheet(event: event),
  );
}

class _EventDetailsSheet extends StatelessWidget {
  const _EventDetailsSheet({required this.event});
  final EventItem event;

  @override
  Widget build(BuildContext context) {
    final dateLabel = event.endDate != null && event.isMultiDay
        ? '${_months[event.startDate.month - 1]} ${event.startDate.day} – ${_months[event.endDate!.month - 1]} ${event.endDate!.day}, ${event.startDate.year}'
        : '${_months[event.startDate.month - 1]} ${event.startDate.day}, ${event.startDate.year}';

    return SingleChildScrollView(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          20.w,
          20.h,
          20.w,
          24.h + MediaQuery.of(context).padding.bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (event.imageUrl != null) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(14.r),
                child: _EventImage(url: event.imageUrl!, height: 160.h),
              ),
              SizedBox(height: 14.h),
            ],
            Container(
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                event.category,
                style: TextStyle(
                  fontSize: 11.sp,
                  fontWeight: FontWeight.w700,
                  color: AppColors.primary,
                ),
              ),
            ),
            SizedBox(height: 10.h),
            Text(
              event.title,
              style: TextStyle(fontSize: 18.sp, fontWeight: FontWeight.w800),
            ),
            SizedBox(height: 8.h),
            Row(
              children: [
                Icon(
                  Icons.calendar_today_rounded,
                  size: 14.sp,
                  color: AppColors.textSecondary,
                ),
                SizedBox(width: 6.w),
                Text(
                  dateLabel,
                  style: TextStyle(
                    fontSize: 12.5.sp,
                    color: AppColors.textSecondary,
                  ),
                ),
              ],
            ),
            if (event.location.isNotEmpty) ...[
              SizedBox(height: 4.h),
              Row(
                children: [
                  Icon(
                    Icons.location_on_rounded,
                    size: 14.sp,
                    color: AppColors.textSecondary,
                  ),
                  SizedBox(width: 6.w),
                  Text(
                    event.location,
                    style: TextStyle(
                      fontSize: 12.5.sp,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ],
            if (event.description.isNotEmpty) ...[
              SizedBox(height: 14.h),
              Text(
                event.description,
                style: TextStyle(
                  fontSize: 13.sp,
                  height: 1.5,
                  color: AppColors.textPrimary,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
