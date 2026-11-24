import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/router/app_router.dart';
import '../../../core/services/location_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../data/models/destination_model.dart';
import '../../../l10n/app_localizations.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../widgets/category_style.dart';
import '../listing_tabs.dart';
import '../widgets/section_state_card.dart';

enum _SortMode { none, nearest, rating, name }

// ── Screen ────────────────────────────────────────────────────────────────────

/// Full list of all Biliran tourist destinations (F16 — search, filter, sort).
///
/// Everything here operates on [TouristDestinationRepository.destinations], the already-fetched
/// synced copy, so search/filter/sort all work offline — no new backend calls, matching F16's
/// "works offline on the synced copy" requirement. The one thing that genuinely needs live data
/// is "nearest to me" sorting, which falls back to no-op (keeps current order) when location is
/// off/denied/unavailable rather than silently defaulting to some other order.
class DestinationsListPage extends StatefulWidget {
  const DestinationsListPage({super.key, this.category, this.listingType = 'Go'});

  /// Optional backend category value to filter by (case-insensitive).
  final String? category;

  /// The tab listed: 'Go' (places to visit), 'Eat' or 'Stay'.
  final String listingType;

  @override
  State<DestinationsListPage> createState() => _DestinationsListPageState();
}

class _DestinationsListPageState extends State<DestinationsListPage> {
  final _searchController = TextEditingController();
  String _search = '';
  String? _municipalityFilter;
  _SortMode _sort = _SortMode.none;

  Position? _userPosition;
  bool _resolvingLocation = false;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _useMyLocation() async {
    setState(() => _resolvingLocation = true);
    try {
      final result = await LocationService().getCurrentPosition();
      if (!mounted) return;
      if (result.isSuccess && result.position != null) {
        setState(() {
          _userPosition = result.position;
          _sort = _SortMode.nearest;
        });
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(result.message)),
        );
      }
    } finally {
      if (mounted) setState(() => _resolvingLocation = false);
    }
  }

  List<DestinationItem> _applyFilters(List<DestinationItem> items) {
    var filtered = widget.category == null
        ? items
        : items.where((d) => d.category.toLowerCase() == widget.category!.toLowerCase()).toList();

    if (_search.trim().isNotEmpty) {
      final q = _search.trim().toLowerCase();
      filtered = filtered.where((d) => d.title.toLowerCase().contains(q)).toList();
    }

    if (_municipalityFilter != null) {
      filtered = filtered.where((d) => d.municipality == _municipalityFilter).toList();
    }

    final sorted = List<DestinationItem>.from(filtered);
    switch (_sort) {
      case _SortMode.none:
        break;
      case _SortMode.rating:
        sorted.sort((a, b) => b.rating.compareTo(a.rating));
        break;
      case _SortMode.name:
        sorted.sort((a, b) => a.title.compareTo(b.title));
        break;
      case _SortMode.nearest:
        final pos = _userPosition;
        if (pos != null) {
          sorted.sort((a, b) {
            final da = Geolocator.distanceBetween(pos.latitude, pos.longitude, a.lat, a.lng);
            final db = Geolocator.distanceBetween(pos.latitude, pos.longitude, b.lat, b.lng);
            return da.compareTo(db);
          });
        }
        break;
    }
    return sorted;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: AppColors.backgroundStart,
      appBar: AppBar(
        backgroundColor:  Colors.white,
        elevation:        0,
        surfaceTintColor: Colors.transparent,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_rounded,
              size: 18.sp, color: AppColors.textPrimary),
          tooltip: MaterialLocalizations.of(context).backButtonTooltip,
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          widget.category != null
              ? categoryStyle(widget.category!, l10n).$1
              : ListingTabs.listTitle(widget.listingType, goTitle: l10n.allDestinations),
          style: TextStyle(
            fontSize:   17.sp,
            fontWeight: FontWeight.w800,
            color:      AppColors.textPrimary,
          ),
        ),
        centerTitle: true,
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Divider(height: 1, color: AppColors.divider),
        ),
      ),
      body: Consumer<TouristDestinationRepository>(
        builder: (context, repo, child) {
          final all = repo.listingsOf(widget.listingType);
          if (repo.isLoadingOf(widget.listingType) && all.isEmpty) {
            return SectionStateCard(message: l10n.loading, isLoading: true);
          }
          final items = _applyFilters(all);
          final municipalities = all.map((d) => d.municipality).toSet().toList()..sort();

          return Column(
            children: [
              if (repo.isUsingFallbackOf(widget.listingType))
                SectionStateCard(
                  isError: true,
                  message: l10n.offlineDataNotice,
                  onRetry: () => repo.fetchListings(widget.listingType),
                ),
              Padding(
                padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                child: TextField(
                  controller: _searchController,
                  onChanged: (v) => setState(() => _search = v),
                  decoration: InputDecoration(
                    hintText: ListingTabs.searchHint(widget.listingType),
                    prefixIcon: Icon(Icons.search_rounded, size: 20.sp),
                    suffixIcon: _search.isEmpty
                        ? null
                        : IconButton(
                            icon: Icon(Icons.clear_rounded, size: 18.sp),
                            onPressed: () => setState(() {
                              _searchController.clear();
                              _search = '';
                            }),
                          ),
                    isDense: true,
                    filled: true,
                    fillColor: Colors.white,
                    contentPadding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12.r),
                      borderSide: BorderSide(color: AppColors.divider),
                    ),
                  ),
                ),
              ),
              SizedBox(height: 10.h),
              SizedBox(
                height: 36.h,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  children: [
                    _FilterChip(
                      label: _municipalityFilter ?? 'All municipalities',
                      selected: _municipalityFilter != null,
                      icon: Icons.place_outlined,
                      onTap: () => _pickMunicipality(municipalities),
                    ),
                    SizedBox(width: 8.w),
                    _FilterChip(
                      label: _resolvingLocation
                          ? 'Locating…'
                          : (_sort == _SortMode.nearest ? 'Nearest to me' : 'Nearest'),
                      selected: _sort == _SortMode.nearest,
                      icon: Icons.near_me_rounded,
                      onTap: _resolvingLocation
                          ? null
                          : () => _sort == _SortMode.nearest
                              ? setState(() => _sort = _SortMode.none)
                              : _useMyLocation(),
                    ),
                    SizedBox(width: 8.w),
                    _FilterChip(
                      label: 'Highest rated',
                      selected: _sort == _SortMode.rating,
                      icon: Icons.star_outline_rounded,
                      onTap: () => setState(
                          () => _sort = _sort == _SortMode.rating ? _SortMode.none : _SortMode.rating),
                    ),
                    SizedBox(width: 8.w),
                    _FilterChip(
                      label: 'Name',
                      selected: _sort == _SortMode.name,
                      icon: Icons.sort_by_alpha_rounded,
                      onTap: () => setState(
                          () => _sort = _sort == _SortMode.name ? _SortMode.none : _SortMode.name),
                    ),
                  ],
                ),
              ),
              SizedBox(height: 8.h),
              Expanded(
                child: items.isEmpty
                    ? SectionStateCard(
                        icon:    Icons.search_off_rounded,
                        message: all.isEmpty
                            ? ListingTabs.empty(widget.listingType, goText: l10n.noDestinationsAvailable)
                            : 'Nothing in ${ListingTabs.label(widget.listingType)} matches your search.',
                        onRetry: all.isEmpty ? () => repo.fetchListings(widget.listingType) : null,
                      )
                    : ListView.separated(
                        physics:  const BouncingScrollPhysics(),
                        padding:  EdgeInsets.fromLTRB(16.w, 0, 16.w, 80.h),
                        itemCount: items.length,
                        separatorBuilder: (_, _) => SizedBox(height: 12.h),
                        itemBuilder: (context, i) =>
                            _DestinationListTile(item: items[i]),
                      ),
              ),
            ],
          );
        },
      ),
    );
  }

  Future<void> _pickMunicipality(List<String> municipalities) async {
    final picked = await showModalBottomSheet<String?>(
      context: context,
      builder: (ctx) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            ListTile(
              title: const Text('All municipalities'),
              onTap: () => Navigator.pop(ctx, null),
            ),
            for (final m in municipalities)
              ListTile(
                title: Text(m),
                onTap: () => Navigator.pop(ctx, m),
              ),
          ],
        ),
      ),
    );
    if (!mounted) return;
    setState(() => _municipalityFilter = picked);
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({
    required this.label,
    required this.selected,
    required this.icon,
    required this.onTap,
  });
  final String label;
  final bool selected;
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: selected ? AppColors.primary : Colors.white,
          borderRadius: BorderRadius.circular(18.r),
          border: Border.all(color: selected ? AppColors.primary : AppColors.divider),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14.sp, color: selected ? Colors.white : AppColors.textSecondary),
            SizedBox(width: 5.w),
            Text(
              label,
              style: TextStyle(
                fontSize: 11.5.sp,
                fontWeight: FontWeight.w600,
                color: selected ? Colors.white : AppColors.textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── List tile card ────────────────────────────────────────────────────────────

class _DestinationListTile extends StatelessWidget {
  const _DestinationListTile({required this.item});
  final DestinationItem item;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return GestureDetector(
      onTap: () => context.push(AppRouter.destinationDetails, extra: item),
      child: Container(
        decoration: BoxDecoration(
          color:        Colors.white,
          borderRadius: BorderRadius.circular(18.r),
          boxShadow: [
            BoxShadow(
              color:      Colors.black.withValues(alpha: 0.06),
              blurRadius: 12,
              offset:     const Offset(0, 3),
            ),
          ],
        ),
        child: Row(
          children: [
            // Hero-tagged image
            Hero(
              tag: item.heroTag,
              child: ClipRRect(
                borderRadius: BorderRadius.only(
                  topLeft:    Radius.circular(18.r),
                  bottomLeft: Radius.circular(18.r),
                ),
                child: item.imageAsset.startsWith('http')
                    ? Image.network(
                        item.imageAsset,
                        width:  100.w,
                        height: 110.h,
                        fit:    BoxFit.cover,
                        errorBuilder: (_, e, s) => Container(
                          width:  100.w,
                          height: 110.h,
                          color:  AppColors.divider,
                          child:  Icon(Icons.image_rounded,
                              color: AppColors.textSecondary, size: 28.sp),
                        ),
                      )
                    : Image.asset(
                        item.imageAsset,
                        width:  100.w,
                        height: 110.h,
                        fit:    BoxFit.cover,
                        errorBuilder: (_, e, s) => Container(
                          width:  100.w,
                          height: 110.h,
                          color:  AppColors.divider,
                          child:  Icon(Icons.image_rounded,
                              color: AppColors.textSecondary, size: 28.sp),
                        ),
                      ),
              ),
            ),

            // Info
            Expanded(
              child: Padding(
                padding: EdgeInsets.all(12.r),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Category badge
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                      decoration: BoxDecoration(
                        color:        item.categoryColor.withValues(alpha: 0.10),
                        borderRadius: BorderRadius.circular(6.r),
                      ),
                      child: Text(
                        categoryStyle(item.category, l10n).$1,
                        style: TextStyle(
                          fontSize:   9.5.sp,
                          fontWeight: FontWeight.w600,
                          color:      item.categoryColor,
                        ),
                      ),
                    ),

                    SizedBox(height: 5.h),

                    // Title
                    Text(
                      item.localizedTitle(l10n.localeName),
                      style: TextStyle(
                        fontSize:   13.5.sp,
                        fontWeight: FontWeight.w800,
                        color:      AppColors.textPrimary,
                      ),
                    ),

                    SizedBox(height: 3.h),

                    // Description
                    Text(
                      item.description,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 10.5.sp,
                        color:    AppColors.textSecondary,
                        height:   1.4,
                      ),
                    ),

                    SizedBox(height: 8.h),

                    // Location + Rating row
                    Row(
                      children: [
                        Icon(Icons.location_on_rounded,
                            color: AppColors.textSecondary, size: 11.sp),
                        SizedBox(width: 2.w),
                        Expanded(
                          child: Text(
                            item.location,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 10.sp,
                              color:    AppColors.textSecondary,
                            ),
                          ),
                        ),
                        Icon(Icons.star_rounded,
                            color: AppColors.warning, size: 12.sp),
                        SizedBox(width: 2.w),
                        Text(
                          item.ratingLabel,
                          style: TextStyle(
                            fontSize:   10.5.sp,
                            fontWeight: FontWeight.w700,
                            color:      AppColors.warning,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),

            Padding(
              padding: EdgeInsets.only(right: 12.w),
              child: Icon(Icons.arrow_forward_ios_rounded,
                  size: 13.sp, color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}
