import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../home/widgets/events_section.dart';
import '../../home/widgets/section_state_card.dart';
import '../../../l10n/app_localizations.dart';
import '../models/event.dart';
import '../services/event_api_service.dart';

/// Full list of every upcoming, active event — reached from the Home screen's
/// "Upcoming Events" → View All. Reuses the same `EventApiService` and card widget as the
/// Home-screen preview, just without the single-card truncation.
class AllEventsScreen extends StatefulWidget {
  const AllEventsScreen({super.key, this.api});

  final EventApiService? api;

  @override
  State<AllEventsScreen> createState() => _AllEventsScreenState();
}

class _AllEventsScreenState extends State<AllEventsScreen> {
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
    return Scaffold(
      backgroundColor: AppColors.backgroundStart,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_rounded, size: 18.sp, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
        title: Text('Upcoming Events',
            style: TextStyle(fontSize: 17.sp, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
        centerTitle: true,
      ),
      body: _loading
          ? SectionStateCard(message: l10n.loading, isLoading: true)
          : _error != null
              ? SectionStateCard(isError: true, message: l10n.serverUnreachable, onRetry: _load)
              : _events.isEmpty
                  ? SectionStateCard(icon: Icons.event_busy_rounded, message: l10n.eventsEmpty)
                  : ListView.separated(
                      padding: EdgeInsets.all(16.r),
                      itemCount: _events.length,
                      separatorBuilder: (_, _) => SizedBox(height: 14.h),
                      itemBuilder: (context, i) => EventCard(
                        event: _events[i],
                        onTap: () => showEventDetails(context, _events[i]),
                      ),
                    ),
    );
  }
}
