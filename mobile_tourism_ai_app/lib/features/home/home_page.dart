import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../core/router/app_router.dart';
import '../../core/services/location_service.dart';
import '../../core/saved/saved_destinations_notifier.dart';
import '../../core/theme/app_colors.dart';
import '../../data/models/destination_model.dart';
import '../../l10n/app_localizations.dart';
import '../destinations/repositories/destination_repository.dart';
import '../../widgets/fade_slide.dart';
import '../../widgets/getting_to_biliran_banner.dart';
import 'listing_tabs.dart';
import 'widgets/ai_recommendations_section.dart';
import 'widgets/category_chip.dart';
import 'widgets/category_style.dart';
import 'widgets/cinematic_footer.dart';
import 'widgets/cinematic_header.dart';
import 'widgets/destination_card.dart';
import 'widgets/events_section.dart';
import 'widgets/section_state_card.dart';
import 'widgets/nearby_providers_section.dart';
import 'widgets/section_header.dart';
import 'widgets/service_card.dart';
import 'widgets/recent_reviews_feed.dart';
import 'widgets/travel_advisory_section.dart';
import 'widgets/weather_widget.dart';

class HomePage extends StatefulWidget {
  const HomePage({super.key, this.onSwitchTab, this.navClearance = 0});

  final void Function(int)? onSwitchTab;
  final double navClearance;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  /// The tab shown: 'Go' (places to visit), 'Eat' or 'Stay'. Categories, list, "See all", search and Nearby all
  /// follow it.
  String _tab = 'Go';

  /// Selected backend category value (lower-cased); null = no category filter.
  String? _selectedCategory;
  String _searchQuery = '';

  /// "Nearby": the tab's list sorted by distance from the phone.
  bool _nearby = false;
  Position? _here;
  bool _locating = false;

  /// Another tab: the category filter belongs to the old one; the search text stays (it searches the new tab).
  void _setTab(String tab) {
    if (tab == _tab) return;
    setState(() {
      _tab = tab;
      _selectedCategory = null;
    });
  }

  Future<void> _toggleNearby() async {
    if (_nearby) {
      setState(() => _nearby = false);
      return;
    }
    setState(() => _locating = true);
    final result = await LocationService().getCurrentPosition();
    if (!mounted) return;
    setState(() {
      _locating = false;
      if (result.isSuccess && result.position != null) {
        _here = result.position;
        _nearby = true;
      }
    });
    if (!_nearby) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result.message)));
    }
  }

  double _distanceTo(DestinationItem d) {
    final here = _here;
    if (here == null) return 0;
    return Geolocator.distanceBetween(here.latitude, here.longitude, d.lat, d.lng);
  }

  bool _matchesSearch(DestinationItem d, String q) =>
      q.isEmpty ||
      d.title.toLowerCase().contains(q) ||
      d.municipality.toLowerCase().contains(q) ||
      d.category.toLowerCase().contains(q) ||
      d.description.toLowerCase().contains(q);

  /// Bumped by pull-to-refresh. Passed as a Key to every section that fetches its own data
  /// (reviews, events, providers, advisories, weather, AI suggestions) — changing a widget's Key
  /// forces Flutter to tear down and recreate its State, re-running initState's fetch. Needed
  /// because MainNavigation keeps this whole screen alive in an IndexedStack across tab
  /// switches, so none of these sections would otherwise ever refetch after their first load.
  int _refreshToken = 0;

  Future<void> _onRefresh() async {
    setState(() => _refreshToken++);
    await context.read<TouristDestinationRepository>().fetchAllListings();
  }

  bool get _isFiltering => _searchQuery.isNotEmpty || _selectedCategory != null;

  Widget _destinationCard(DestinationItem d, int i, AppLocalizations l10n) =>
      DestinationCard(
        title: d.localizedTitle(l10n.localeName),
        location: d.municipality,
        rating: d.rating,
        imageAsset: d.imageAsset,
        index: i,
        destinationId: d.id,
        heroTag: d.heroTag,
        onTap: () => context.push(AppRouter.destinationDetails, extra: d),
      );

  void _clearFilters() => setState(() {
    _searchQuery = '';
    _selectedCategory = null;
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final destinationRepo = context.watch<TouristDestinationRepository>();
    final allDestinations = destinationRepo.listingsOf(_tab);

    // Categories present in the loaded data (no hardcoded list or counts).
    final categoryValues = <String, String>{}; // lower-case -> display value
    for (final d in allDestinations) {
      if (d.category.trim().isNotEmpty) {
        categoryValues.putIfAbsent(d.category.toLowerCase(), () => d.category);
      }
    }
    final categories = categoryValues.entries.toList();

    // Popular = highest rated first (matches the backend's default ordering); with Nearby on, the closest first.
    int byOrder(DestinationItem a, DestinationItem b) =>
        _nearby && _here != null ? _distanceTo(a).compareTo(_distanceTo(b)) : b.rating.compareTo(a.rating);
    final popular = ([...allDestinations]..sort(byOrder)).take(10).toList();

    // Search + category filter. Voice text arrives via the same onQueryChanged.
    final q = _searchQuery.toLowerCase();
    final results = allDestinations.where((d) {
      if (_selectedCategory != null &&
          d.category.toLowerCase() != _selectedCategory) {
        return false;
      }
      return _matchesSearch(d, q);
    }).toList()
      ..sort(byOrder);

    // Nothing here for the search: say which other tab has it ("Also found in Where to stay (2)").
    final elsewhere = <(String, int)>[
      if (q.isNotEmpty && results.isEmpty)
        for (final t in ListingTabs.types)
          if (t != _tab) (t, destinationRepo.listingsOf(t).where((d) => _matchesSearch(d, q)).length),
    ].where((e) => e.$2 > 0).toList();
    final tabLoading = destinationRepo.isLoadingOf(_tab);
    final tabError = destinationRepo.errorOf(_tab);

    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: MediaQuery.removePadding(
        removeTop: true,
        context: context,
        child: RefreshIndicator(
          onRefresh: _onRefresh,
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(
              parent: BouncingScrollPhysics(),
            ),
            slivers: [
              // ── 1. Cinematic Hero Header ──────────────────────────────────────
              // Pinned: shrinks to a compact bar (title, bell, search) while scrolling, never leaves.
              SliverPersistentHeader(
                pinned: true,
                delegate: CinematicHeaderDelegate(
                  statusBarH: MediaQueryData.fromView(View.of(context)).padding.top,
                  onQueryChanged: (q) => setState(() => _searchQuery = q),
                ),
              ),

              // ── Getting to Biliran: always one tap away, not only when the phone is outside Biliran ─
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 0),
                  child: InkWell(
                    onTap: () => context.push(AppRouter.gettingToBiliran),
                    borderRadius: BorderRadius.circular(12.r),
                    child: Padding(
                      padding: EdgeInsets.symmetric(vertical: 8.h),
                      child: Row(
                        children: [
                          Icon(Icons.flight_land_rounded, size: 18.sp, color: AppColors.primary),
                          SizedBox(width: 8.w),
                          Expanded(
                            child: Text(
                              'Coming from outside Biliran? See how to get here',
                              style: TextStyle(fontSize: 12.5.sp, fontWeight: FontWeight.w600, color: AppColors.primary),
                            ),
                          ),
                          Icon(Icons.chevron_right_rounded, size: 18.sp, color: AppColors.primary),
                        ],
                      ),
                    ),
                  ),
                ),
              ),

              // ── Offline-data notice (backend unreachable → last saved copy, or nothing) ─
              if (destinationRepo.isUsingFallbackOf(_tab))
                SliverToBoxAdapter(
                  child: SectionStateCard(
                    isError: true,
                    message: l10n.offlineDataNotice,
                    onRetry: () => destinationRepo.fetchListings(_tab),
                  ),
                ),

              // ── 2. Where to go / eat / stay ──────────────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
                  child: _ListingTabBar(
                    selected: _tab,
                    counts: {for (final t in ListingTabs.types) t: destinationRepo.listingsOf(t).length},
                    onSelect: _setTab,
                  ),
                ),
              ),

              // ── 3. Categories Horizontal Bar ─────────────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 20.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 150.ms,
                    child: SectionHeader(
                      title: l10n.sectionCategories,
                      onSeeAll: () => context.push(AppRouter.categories, extra: _tab),
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: SizedBox(
                  height:
                      92.h *
                      MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.5),
                  child: categories.isEmpty
                      ? const SizedBox.shrink()
                      : ListView.separated(
                          padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                          scrollDirection: Axis.horizontal,
                          itemCount: categories.length + 1,
                          separatorBuilder: (_, _) => SizedBox(width: 10.w),
                          itemBuilder: (context, i) {
                            if (i == 0) {
                              return CategoryChip(
                                label: 'All',
                                icon: Icons.apps_rounded,
                                iconColor: AppColors.royalBlue,
                                isSelected: _selectedCategory == null,
                                onTap: () =>
                                    setState(() => _selectedCategory = null),
                              );
                            }
                            final key = categories[i - 1].key;
                            final style = categoryStyle(
                              categories[i - 1].value,
                              l10n,
                            );
                            final on = _selectedCategory == key;
                            return CategoryChip(
                              label: style.$1,
                              icon: style.$2,
                              iconColor: style.$3,
                              isSelected: on,
                              onTap: () =>
                                  setState(() => _selectedCategory = key),
                            );
                          },
                        ),
                ),
              ),

              // ── Not in Biliran yet: how to get here ─────────────────────────────
              SliverToBoxAdapter(
                child: GettingToBiliranBanner(
                  key: ValueKey('getting_here_$_refreshToken'),
                  padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 0),
                ),
              ),

              // ── 4a. Continue Exploring — saved destinations ────────────────────
              _ContinueExploringSection(
                destinations: destinationRepo.allListings,
                onTap: (d) =>
                    context.push(AppRouter.destinationDetails, extra: d),
              ),

              // ── 4b. Popular Destinations / filtered results ───────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 22.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 260.ms,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                _isFiltering
                                    ? '${ListingTabs.label(_tab)} (${results.length})'
                                    : ListingTabs.listTitle(_tab, goTitle: l10n.sectionPopularDestinations),
                                key: const Key('home-list-title'),
                                style: Theme.of(context).textTheme.titleLarge
                                    ?.copyWith(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 17.sp,
                                    ),
                              ),
                            ),
                            _NearbyChip(on: _nearby, busy: _locating, onTap: _toggleNearby),
                            if (_isFiltering)
                              TextButton(
                                onPressed: _clearFilters,
                                style: TextButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                ),
                                child: Text(l10n.clearFilter),
                              )
                            else
                              TextButton(
                                key: const Key('home-see-all'),
                                onPressed: () => context.push(
                                  AppRouter.destinations,
                                  extra: ListingArgs(listingType: _tab),
                                ),
                                style: TextButton.styleFrom(
                                  minimumSize: const Size(48, 48),
                                ),
                                child: Text(l10n.seeAll),
                              ),
                          ],
                        ),
                        if (!_isFiltering && _tab == 'Go')
                          Text(
                            l10n.popularDestinationsSubtitle,
                            style: TextStyle(
                              fontSize: 12.sp,
                              color: AppColors.textSecondary,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              if (tabLoading && allDestinations.isEmpty)
                SliverToBoxAdapter(
                  child: SectionStateCard(
                    message: l10n.loading,
                    isLoading: true,
                  ),
                )
              else if (allDestinations.isEmpty && tabError != null)
                SliverToBoxAdapter(
                  child: SectionStateCard(
                    key: const Key('home-tab-error'),
                    isError: true,
                    message: 'Could not load ${ListingTabs.label(_tab).toLowerCase()}. Check your connection.',
                    onRetry: () => destinationRepo.fetchListings(_tab),
                  ),
                )
              else if (results.isEmpty)
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      SectionStateCard(
                        key: const Key('home-tab-empty'),
                        icon: Icons.search_off_rounded,
                        message: _isFiltering
                            ? (_searchQuery.isNotEmpty
                                ? 'No results for "$_searchQuery" in ${ListingTabs.label(_tab)}'
                                : l10n.noResultsFound)
                            : ListingTabs.empty(_tab, goText: l10n.noDestinationsAvailable),
                        onRetry: _isFiltering ? null : () => destinationRepo.fetchListings(_tab),
                      ),
                      for (final (tab, count) in elsewhere)
                        Padding(
                          padding: EdgeInsets.only(top: 4.h),
                          child: TextButton.icon(
                            key: Key('home-also-found-$tab'),
                            onPressed: () => _setTab(tab),
                            icon: Icon(ListingTabs.icon(tab), size: 18.sp),
                            label: Text('Also found in ${ListingTabs.label(tab)} ($count)'),
                          ),
                        ),
                    ],
                  ),
                )
              else if (_isFiltering)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                    child: Wrap(
                      spacing: 12.w,
                      runSpacing: 12.h,
                      children: [
                        for (var i = 0; i < results.length; i++)
                          SizedBox(
                            height:
                                210.h *
                                MediaQuery.textScalerOf(
                                  context,
                                ).scale(1).clamp(1.0, 1.4),
                            child: _destinationCard(results[i], i, l10n),
                          ),
                      ],
                    ),
                  ),
                )
              else
                SliverToBoxAdapter(
                  child: SizedBox(
                    height:
                        210.h *
                        MediaQuery.textScalerOf(
                          context,
                        ).scale(1).clamp(1.0, 1.4),
                    child: ListView.separated(
                      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                      scrollDirection: Axis.horizontal,
                      itemCount: popular.length,
                      separatorBuilder: (_, _) => SizedBox(width: 12.w),
                      itemBuilder: (context, i) =>
                          _destinationCard(popular[i], i, l10n),
                    ),
                  ),
                ),

              // ── 5. Local Services ────────────────────────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 22.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 340.ms,
                    child: SectionHeader(title: l10n.sectionLocalServices),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.only(top: 10.h),
                  child: FadeSlide(
                    delay: 370.ms,
                    child: const ServicesSection(),
                  ),
                ),
              ),


              // ── 7. Live Travel Conditions (official advisories) ───────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 26.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 500.ms,
                    child: SectionHeader(
                      title: l10n.sectionLiveTravelConditions,
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: FadeSlide(
                  delay: 520.ms,
                  child: WeatherWidget(key: ValueKey('weather_$_refreshToken')),
                ),
              ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.only(top: 10.h),
                  child: TravelAdvisorySection(
                    key: ValueKey('advisory_$_refreshToken'),
                  ),
                ),
              ),

              // ── 8. Nearby Verified Providers ──────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 26.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 560.ms,
                    child: SectionHeader(title: l10n.sectionNearbyProviders),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: FadeSlide(
                  delay: 580.ms,
                  child: NearbyProvidersSection(
                    key: ValueKey('providers_$_refreshToken'),
                  ),
                ),
              ),

              // ── 9. AI Recommendations ─────────────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 26.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 600.ms,
                    child: SectionHeader(
                      title: l10n.sectionSmartRouteSuggestions,
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: FadeSlide(
                  delay: 620.ms,
                  child: AiRecommendationsSection(
                    key: ValueKey('ai_$_refreshToken'),
                  ),
                ),
              ),

              // ── 10. Upcoming Events & Festivals ───────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 26.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 650.ms,
                    child: SectionHeader(
                      title: l10n.sectionUpcomingEvents,
                      onSeeAll: () => context.push(AppRouter.allEvents),
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: FadeSlide(
                  delay: 670.ms,
                  child: EventsSection(key: ValueKey('events_$_refreshToken')),
                ),
              ),

              // ── 11. Recent Reviews Feed ────────────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 26.h, 16.w, 0),
                  child: FadeSlide(
                    delay: 700.ms,
                    child: SectionHeader(
                      title: l10n.sectionRecentReviews,
                      onSeeAll: () => context.push(AppRouter.allReviews),
                    ),
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: FadeSlide(
                  delay: 720.ms,
                  child: RecentReviewsFeed(
                    key: ValueKey('reviews_$_refreshToken'),
                  ),
                ),
              ),

              // ── 12. Cinematic Footer ─────────────────────────────────
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.only(top: 28.h),
                  child: CinematicFooter(
                    onExploreMap: () => widget.onSwitchTab?.call(2),
                    onPlanTrip: () => widget.onSwitchTab?.call(1),
                    destinationCount: allDestinations.length,
                  ),
                ),
              ),

              // ── Bottom clearance ───────────────────────────────────────
              SliverToBoxAdapter(child: SizedBox(height: widget.navClearance)),
            ],
          ),
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// _ContinueExploringSection — Saved destinations horizontal strip
// Only rendered when the user has ≥1 saved destination.
// ─────────────────────────────────────────────────────────────────────────────

class _ContinueExploringSection extends StatelessWidget {
  const _ContinueExploringSection({
    required this.destinations,
    required this.onTap,
  });

  final List<DestinationItem> destinations;
  final void Function(DestinationItem d) onTap;

  @override
  Widget build(BuildContext context) {
    final saved = context.watch<SavedDestinationsNotifier>();
    if (saved.savedIds.isEmpty) {
      return const SliverToBoxAdapter(child: SizedBox.shrink());
    }

    final savedDests = destinations.where((d) => saved.isSaved(d.id)).toList();

    return SliverToBoxAdapter(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 22.h, 16.w, 0),
            child: FadeSlide(
              delay: 240.ms,
              child: Builder(
                builder: (context) {
                  final l10n = AppLocalizations.of(context)!;
                  return Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l10n.sectionContinueExploring,
                              style: TextStyle(
                                fontSize: 17.sp,
                                fontWeight: FontWeight.w800,
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                            ),
                            Text(
                              l10n.yourSavedDestinations,
                              style: TextStyle(
                                fontSize: 12.sp,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      GestureDetector(
                        onTap: () => context.push(AppRouter.savedDestinations),
                        child: Text(
                          l10n.seeAll,
                          style: TextStyle(
                            fontSize: 13.sp,
                            fontWeight: FontWeight.w600,
                            color: AppColors.royalBlue,
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
          SizedBox(
            height: 210.h,
            child: ListView.separated(
              padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
              scrollDirection: Axis.horizontal,
              itemCount: savedDests.length,
              separatorBuilder: (_, _) => SizedBox(width: 12.w),
              itemBuilder: (context, i) {
                final d = savedDests[i];
                final l10n = AppLocalizations.of(context)!;
                return DestinationCard(
                  title: d.localizedTitle(l10n.localeName),
                  location: d.municipality,
                  rating: d.rating,
                  imageAsset: d.imageAsset,
                  index: i,
                  destinationId: d.id,
                  heroTag: '${d.heroTag}_saved',
                  onTap: () => onTap(d),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Where to go | Where to eat | Where to stay, with how many listings each tab has.
class _ListingTabBar extends StatelessWidget {
  const _ListingTabBar({required this.selected, required this.counts, required this.onSelect});
  final String selected;
  final Map<String, int> counts;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        for (final t in ListingTabs.types) ...[
          if (t != ListingTabs.types.first) SizedBox(width: 8.w),
          Expanded(
            child: Material(
              color: t == selected ? AppColors.primary : Colors.white,
              borderRadius: BorderRadius.circular(14.r),
              child: InkWell(
                key: Key('home-tab-$t'),
                borderRadius: BorderRadius.circular(14.r),
                onTap: () => onSelect(t),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 48),
                  padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 8.h),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14.r),
                    border: Border.all(color: t == selected ? AppColors.primary : AppColors.divider),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(ListingTabs.icon(t), size: 18.sp, color: t == selected ? Colors.white : AppColors.primary),
                      SizedBox(height: 2.h),
                      Text(
                        ListingTabs.label(t),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11.5.sp,
                          fontWeight: FontWeight.w700,
                          color: t == selected ? Colors.white : AppColors.textPrimary,
                        ),
                      ),
                      if ((counts[t] ?? 0) > 0)
                        Text(
                          '${counts[t]}',
                          style: TextStyle(fontSize: 10.sp, color: t == selected ? Colors.white70 : AppColors.textSecondary),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// "Nearby": sorts the tab's list by distance from the phone.
class _NearbyChip extends StatelessWidget {
  const _NearbyChip({required this.on, required this.busy, required this.onTap});
  final bool on;
  final bool busy;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(right: 4.w),
        child: FilterChip(
          key: const Key('home-nearby'),
          selected: on,
          showCheckmark: false,
          avatar: busy
              ? SizedBox(width: 14.r, height: 14.r, child: const CircularProgressIndicator(strokeWidth: 2))
              : Icon(Icons.near_me_rounded, size: 16.sp),
          label: const Text('Nearby'),
          onSelected: busy ? null : (_) => onTap(),
        ),
      );
}
