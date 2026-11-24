import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/transitions/transition_data.dart';
import '../../../data/models/destination_model.dart';
import '../../../data/transport/route_option.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/pick_tiles.dart';
import '../../auth/repositories/auth_repository.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../../recommendations/services/recommendation_api_service.dart';
import '../../routes/services/route_api_service.dart';
import 'section_state_card.dart';

/// One backend-ranked route for a destination.
class _Suggestion {
  const _Suggestion(this.destination, this.route);
  final DestinationItem destination;
  final RouteOption     route;
}

/// Smart Route Suggestions — preference-based, backend-ranked.
///
/// The recommendation endpoint (`POST /api/v1/recommendations/query`) ranks
/// published routes for an exact `originName` + `destinationId` using the
/// weights of a preference profile. It accepts no coordinates, so the origin
/// is chosen explicitly by the tourist from the origins that actually have
/// published routes (`GET /api/v1/routes`). Nothing is defaulted silently and
/// nothing is ranked in Flutter; there is no offline route fallback.
class AiRecommendationsSection extends StatefulWidget {
  const AiRecommendationsSection({super.key, this.recommendationApi, this.routeApi});

  /// Injectable for tests; default to the real API services.
  final RecommendationApiService? recommendationApi;
  final RouteApiService?          routeApi;

  @override
  State<AiRecommendationsSection> createState() => _AiRecommendationsSectionState();
}

class _AiRecommendationsSectionState extends State<AiRecommendationsSection> {
  static const _maxSuggestions = 3;

  late final RecommendationApiService _recApi   = widget.recommendationApi ?? RecommendationApiService();
  late final RouteApiService          _routeApi = widget.routeApi ?? RouteApiService();

  // origins
  List<String>? _origins;
  Map<String, String?> _originTypes = {}; // name → Terminal/Port/Shed, for the tile icons
  bool _originsLoading = true;
  Object? _originsError;
  String? _origin;

  // suggestions
  String _loadedKey = '';
  bool   _loading   = false;
  Object? _error;
  List<_Suggestion> _suggestions = const [];

  @override
  void initState() {
    super.initState();
    _loadOrigins();
  }

  Future<void> _loadOrigins() async {
    setState(() { _originsLoading = true; _originsError = null; });
    try {
      final o = await _routeApi.getAvailableOrigins();
      var types = <String, String?>{};
      try {
        types = {for (final p in await _routeApi.getAllActiveStartingPointsWithCoords()) p.name: p.type};
      } catch (_) {
        // Icons are a nicety — tiles fall back to a generic pin without type info.
      }
      if (!mounted) return;
      setState(() { _origins = o; _originTypes = types; _originsLoading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() { _originsError = e; _originsLoading = false; });
    }
  }

  Future<void> _load(String origin, List<DestinationItem> dests, String profile, String key) async {
    _loadedKey = key;
    setState(() { _loading = true; _error = null; });

    final found = <_Suggestion>[];
    Object? lastError;
    var failures = 0;
    for (final d in dests) {
      try {
        final routes = await _recApi.queryRecommendations(
          originName: origin,
          destinationId: d.backendId!,
          preferenceProfile: profile,
        );
        if (routes.isNotEmpty && routes.first.segments.isNotEmpty) {
          found.add(_Suggestion(d, routes.first));
        }
      } catch (e) {
        failures++;
        lastError = e;
      }
    }
    if (!mounted || _loadedKey != key) return;
    setState(() {
      _suggestions = found;
      _error       = found.isEmpty && failures > 0 ? lastError : null;
      _loading     = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n     = AppLocalizations.of(context)!;
    final destRepo = context.watch<TouristDestinationRepository>();
    final profile  = context.select<AuthRepository, String>(
        (a) => a.currentSession.preferenceProfile);

    if (_originsLoading) {
      return SectionStateCard(message: l10n.loading, isLoading: true);
    }
    if (_originsError != null) {
      return SectionStateCard(
        isError: true,
        message: isConnectivityError(_originsError!)
            ? l10n.serverUnreachable
            : l10n.routeSuggestionsError,
        onRetry: _loadOrigins,
      );
    }
    if (_origins == null || _origins!.isEmpty) {
      return SectionStateCard(
          icon: Icons.alt_route_rounded, message: l10n.routeOriginsEmpty);
    }

    // While the server cannot be reached the list is only the saved copy: do not query routes from it.
    final dests = destRepo.isUsingFallback
        ? <DestinationItem>[]
        : ([...destRepo.destinations.where((d) => d.backendId != null)]..sort((a, b) => b.rating.compareTo(a.rating)))
            .take(_maxSuggestions)
            .toList();

    final origin = _origin;
    if (origin != null && !destRepo.isLoading) {
      final key = '$origin|$profile|${dests.map((d) => d.id).join(',')}';
      if (key != _loadedKey) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && key != _loadedKey) _load(origin, dests, profile, key);
        });
      }
    }

    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.routeStartingFrom,
              style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700)),
          SizedBox(height: 6.h),
          PickGrid<String>(
            items:          _origins!,
            selected:       origin,
            keyOf:          (o) => o,
            labelOf:        (o) => '$o ${_originTypes[o] ?? ''}',
            sheetTitle:     l10n.routeStartingFrom,
            mainAxisExtent: 112.h,
            onSelected:     (o) => setState(() {
              _origin      = o == _origin ? null : o;
              _loadedKey   = '';
              _suggestions = const [];
              _error       = null;
            }),
            tileBuilder: (o, selected, onTap) => PickOriginTile(
              name:     o,
              type:     _originTypes[o],
              selected: selected,
              onTap:    onTap,
            ),
          ),
          SizedBox(height: 4.h),
          Text(l10n.routeManualOriginNote,
              style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary, height: 1.4)),
          SizedBox(height: 8.h),
          ..._body(l10n, origin, dests, profile),
        ],
      ),
    );
  }

  List<Widget> _body(AppLocalizations l10n, String? origin,
      List<DestinationItem> dests, String profile) {
    if (origin == null) {
      return [Text(l10n.routeChooseOrigin, style: TextStyle(fontSize: 13.sp))];
    }
    if (_loading || context.read<TouristDestinationRepository>().isLoading) {
      return [SectionStateCard(message: l10n.loading, isLoading: true)];
    }
    if (_error != null) {
      return [
        SectionStateCard(
          isError: true,
          message: isConnectivityError(_error!)
              ? l10n.serverUnreachable
              : l10n.routeSuggestionsError,
          onRetry: () => _load(origin, dests, profile,
              '$origin|$profile|${dests.map((d) => d.id).join(',')}'),
        ),
      ];
    }
    if (_suggestions.isEmpty) {
      return [SectionStateCard(icon: Icons.alt_route_rounded, message: l10n.routeSuggestionsEmpty)];
    }
    return [
      Text(
        l10n.routeSuggestionsSubtitle(origin, profile.replaceAll('_', ' ')),
        style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary, height: 1.4),
      ),
      SizedBox(height: 8.h),
      for (final s in _suggestions) ...[
        _SuggestionCard(suggestion: s, origin: origin),
        SizedBox(height: 10.h),
      ],
    ];
  }
}

class _SuggestionCard extends StatelessWidget {
  const _SuggestionCard({required this.suggestion, required this.origin});
  final _Suggestion suggestion;
  final String      origin;

  @override
  Widget build(BuildContext context) {
    final l10n   = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final d      = suggestion.destination;
    final r      = suggestion.route;
    final transfers = r.transfers;

    final facts = <String>[
      r.totalFareLabel,
      r.totalDurationLabel,
      transfers <= 0 ? l10n.routeDirect : l10n.routeTransfers(transfers),
      if (r.recommendationScore != null)
        l10n.routeScore(r.recommendationScore!.toStringAsFixed(0)),
    ];

    return Material(
      color: isDark ? DarkColors.card : Colors.white,
      borderRadius: BorderRadius.circular(16.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(16.r),
        onTap: () => context.push(
          AppRouter.routeSelection,
          extra: TransitionPayload(
            destinationName: d.title,
            destinationId:   d.id,
            heroTag:         '${d.heroTag}_route_suggestion',
            imageAsset:      d.imageAsset,
            originName:      origin,
          ),
        ),
        child: Container(
          constraints: const BoxConstraints(minHeight: 56),
          padding: EdgeInsets.all(14.r),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16.r),
            border: Border.all(color: isDark ? DarkColors.border : AppColors.divider),
          ),
          child: Row(
            children: [
              Container(
                padding: EdgeInsets.all(10.r),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(12.r),
                ),
                child: Icon(Icons.route_rounded, color: AppColors.royalBlue, size: 22.sp),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(d.localizedTitle(l10n.localeName),
                        style: TextStyle(fontSize: 15.sp, fontWeight: FontWeight.w800)),
                    SizedBox(height: 2.h),
                    Text(r.routeSummary,
                        style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary)),
                    SizedBox(height: 6.h),
                    Wrap(
                      spacing: 10.w, runSpacing: 2.h,
                      children: [
                        for (final f in facts)
                          Text(f,
                              style: TextStyle(
                                  fontSize: 12.sp,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.royalBlue)),
                      ],
                    ),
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
