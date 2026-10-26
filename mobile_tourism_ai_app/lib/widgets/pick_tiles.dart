import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../core/theme/app_colors.dart';

/// Shared "pick one" building blocks used by the Routes tab and the Home route suggestions:
/// photo tiles for destinations, icon tiles for starting points, and a 3-column grid that shows
/// only the first few options with a "View all" sheet — so a long list never turns into an
/// endless scroll.

// ─────────────────────────────────────────────────────────────────────────────
// PickGrid — 3-column preview + "View all" bottom sheet with search
// ─────────────────────────────────────────────────────────────────────────────

class PickGrid<T> extends StatelessWidget {
  const PickGrid({
    super.key,
    required this.items,
    required this.selected,
    required this.keyOf,
    required this.labelOf,
    required this.tileBuilder,
    required this.onSelected,
    required this.sheetTitle,
    this.previewCount = 6,
    this.childAspectRatio = 0.82,
    this.mainAxisExtent,
  });

  final List<T> items;

  /// The currently chosen item, if any. Kept visible in the preview even when it isn't among
  /// the first [previewCount] (it swaps into the last slot).
  final T? selected;

  /// Stable identity for [selected] comparison.
  final Object Function(T item) keyOf;

  /// Text the "View all" search matches against.
  final String Function(T item) labelOf;

  final Widget Function(T item, bool selected, VoidCallback onTap) tileBuilder;
  final ValueChanged<T> onSelected;
  final String sheetTitle;
  final int previewCount;

  /// Tile shape — either a fixed ratio or (taking priority) a fixed row height.
  final double childAspectRatio;
  final double? mainAxisExtent;

  bool _isSel(T item) => selected != null && keyOf(item) == keyOf(selected as T);

  SliverGridDelegate get _delegate => SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        mainAxisSpacing: 8.h,
        crossAxisSpacing: 8.w,
        childAspectRatio: childAspectRatio,
        mainAxisExtent: mainAxisExtent,
      );

  List<T> get _preview {
    if (items.length <= previewCount) return items;
    final p = items.take(previewCount).toList();
    final sel = selected;
    if (sel != null && !p.any(_isSel)) {
      final match = items.where(_isSel);
      p[previewCount - 1] = match.isNotEmpty ? match.first : sel;
    }
    return p;
  }

  @override
  Widget build(BuildContext context) {
    final preview = _preview;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        GridView.builder(
          shrinkWrap: true,
          padding: EdgeInsets.zero,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: _delegate,
          itemCount: preview.length,
          itemBuilder: (_, i) {
            final item = preview[i];
            return tileBuilder(item, _isSel(item), () => onSelected(item));
          },
        ),
        if (items.length > previewCount)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              onPressed: () => _openAll(context),
              icon: Icon(Icons.grid_view_rounded, size: 16.sp),
              label: Text('View all (${items.length})',
                  style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700)),
              style: TextButton.styleFrom(
                foregroundColor: AppColors.primary,
                minimumSize: const Size(48, 40),
              ),
            ),
          ),
      ],
    );
  }

  void _openAll(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _PickAllSheet<T>(grid: this),
    );
  }
}

class _PickAllSheet<T> extends StatefulWidget {
  const _PickAllSheet({required this.grid});
  final PickGrid<T> grid;

  @override
  State<_PickAllSheet<T>> createState() => _PickAllSheetState<T>();
}

class _PickAllSheetState<T> extends State<_PickAllSheet<T>> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final g = widget.grid;
    final q = _query.trim().toLowerCase();
    final filtered = q.isEmpty
        ? g.items
        : g.items.where((e) => g.labelOf(e).toLowerCase().contains(q)).toList();

    return DraggableScrollableSheet(
      initialChildSize: 0.85,
      minChildSize: 0.5,
      maxChildSize: 0.95,
      expand: false,
      builder: (ctx, scroll) => Container(
        decoration: BoxDecoration(
          color: Theme.of(ctx).scaffoldBackgroundColor,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24.r)),
        ),
        child: Column(
          children: [
            SizedBox(height: 10.h),
            Container(
              width: 40.w,
              height: 4.h,
              decoration: BoxDecoration(
                color: AppColors.divider,
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(20.w, 14.h, 12.w, 6.h),
              child: Row(
                children: [
                  Expanded(
                    child: Text(g.sheetTitle,
                        style: TextStyle(
                            fontSize: 17.sp,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textPrimary)),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(ctx),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 10.h),
              child: TextField(
                onChanged: (v) => setState(() => _query = v),
                decoration: InputDecoration(
                  hintText: 'Search',
                  prefixIcon: const Icon(Icons.search_rounded),
                  isDense: true,
                  filled: true,
                  fillColor: Colors.white,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14.r),
                    borderSide: BorderSide(color: AppColors.divider),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14.r),
                    borderSide: BorderSide(color: AppColors.divider),
                  ),
                ),
              ),
            ),
            Expanded(
              child: filtered.isEmpty
                  ? Center(
                      child: Text('Nothing matches "$_query"',
                          style: TextStyle(fontSize: 13.sp, color: AppColors.textSecondary)),
                    )
                  : GridView.builder(
                      controller: scroll,
                      padding: EdgeInsets.fromLTRB(16.w, 4.h, 16.w, 24.h),
                      gridDelegate: g._delegate,
                      itemCount: filtered.length,
                      itemBuilder: (_, i) {
                        final item = filtered[i];
                        return g.tileBuilder(item, g._isSel(item), () {
                          g.onSelected(item);
                          Navigator.pop(ctx);
                        });
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PickImageTile — photo + title (+ optional category badge / subtitle)
// ─────────────────────────────────────────────────────────────────────────────

/// Photo tile with a title (and optional category badge/subtitle) so a tourist can tell a beach
/// from a waterfall at a glance. Falls back to a tinted placeholder when there's no/failed image.
class PickImageTile extends StatelessWidget {
  const PickImageTile({
    super.key,
    required this.title,
    required this.onTap,
    this.imagePath,
    this.subtitle,
    this.badge,
    this.selected = false,
  });

  final String?      imagePath;
  final String       title;
  final String?      subtitle;
  final String?      badge;
  final bool         selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final placeholder = Container(
      color: AppColors.primary.withValues(alpha: 0.12),
      child: Icon(Icons.landscape_rounded, size: 28.sp, color: AppColors.primary.withValues(alpha: 0.4)),
    );
    final path = imagePath;
    final Widget image = (path == null || path.isEmpty)
        ? placeholder
        : path.startsWith('http')
            ? Image.network(path, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder)
            : Image.asset(path, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder);

    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(
            color: selected ? AppColors.primary : Colors.transparent,
            width: 2.5,
          ),
          boxShadow: selected
              ? [BoxShadow(color: AppColors.primary.withValues(alpha: 0.30), blurRadius: 10, offset: const Offset(0, 3))]
              : null,
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(11.r),
          child: Stack(
            fit: StackFit.expand,
            children: [
              image,
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Color(0xCC000000)],
                    stops: [0.45, 1.0],
                  ),
                ),
              ),
              if (badge != null && badge!.isNotEmpty)
                Positioned(
                  top: 5.h, left: 5.w,
                  child: Container(
                    padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.45),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(badge!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: Colors.white, fontSize: 8.sp, fontWeight: FontWeight.w700)),
                  ),
                ),
              if (selected)
                Positioned(
                  top: 5.h, right: 5.w,
                  child: Container(
                    padding: EdgeInsets.all(2.r),
                    decoration: const BoxDecoration(color: AppColors.primary, shape: BoxShape.circle),
                    child: Icon(Icons.check_rounded, size: 12.sp, color: Colors.white),
                  ),
                ),
              Positioned(
                left: 6.w, right: 6.w, bottom: 6.h,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: Colors.white, fontSize: 10.5.sp, fontWeight: FontWeight.w800, height: 1.15)),
                    if (subtitle != null)
                      Text(subtitle!,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: Colors.white70, fontSize: 9.sp, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PickOriginTile — icon + name for a starting point
// ─────────────────────────────────────────────────────────────────────────────

/// Icon tile for a starting point (terminal/port/waiting shed) — these have no photos, so the
/// icon (matching the map's pins) plus the name tells the tourist what kind of place it is.
/// Fills whatever cell it's given.
class PickOriginTile extends StatelessWidget {
  const PickOriginTile({
    super.key,
    required this.name,
    required this.type,
    required this.selected,
    required this.onTap,
  });

  final String       name;
  final String?      type;
  final bool         selected;
  final VoidCallback onTap;

  (IconData, Color) get _style {
    switch (type) {
      case 'Main Terminal': return (Icons.directions_bus_rounded, const Color(0xFF1458D4));
      case 'Sub Terminal':  return (Icons.two_wheeler_rounded,    const Color(0xFF16A34A));
      case 'Port':          return (Icons.directions_boat_rounded, const Color(0xFF64748B));
      case 'Waiting Shed':  return (Icons.holiday_village_outlined, const Color(0xFFF59E0B));
      default:              return (Icons.place_rounded,          AppColors.primary);
    }
  }

  @override
  Widget build(BuildContext context) {
    final (icon, color) = _style;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        alignment: Alignment.center,
        padding: EdgeInsets.symmetric(vertical: 8.h, horizontal: 6.w),
        decoration: BoxDecoration(
          color: selected ? color.withValues(alpha: 0.10) : AppColors.backgroundStart,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: selected ? color : AppColors.divider, width: selected ? 2 : 1),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 38.r, height: 38.r,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
              child: Icon(icon, size: 19.sp, color: Colors.white),
            ),
            SizedBox(height: 6.h),
            Text(name,
                maxLines: 2,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 10.5.sp,
                  fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                  color: AppColors.textPrimary,
                  height: 1.15,
                )),
          ],
        ),
      ),
    );
  }
}
