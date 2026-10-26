import 'package:flutter/material.dart';

import '../../../l10n/app_localizations.dart';

/// Label / icon / colour for a backend destination category value.
/// Known values use localized labels; unknown values show the raw backend value.
(String label, IconData icon, Color color) categoryStyle(String raw, AppLocalizations l10n) {
  switch (raw.toLowerCase()) {
    case 'beach':         return (l10n.categoryBeach,      Icons.beach_access_rounded,    const Color(0xFF3B82F6));
    case 'pools':
    case 'pool':          return ('Pools',                 Icons.pool_rounded,            const Color(0xFF06B6D4));
    case 'falls':
    case 'waterfall':
    case 'waterfalls':    return (l10n.categoryWaterfall,   Icons.water_rounded,           const Color(0xFF6366F1));
    case 'highland views':
    case 'highland view':
    case 'mountain':      return ('Highland',               Icons.landscape_rounded,       const Color(0xFF10B981));
    case 'hot springs':
    case 'hot spring':    return ('Hot Springs',            Icons.hot_tub_rounded,         const Color(0xFFEF4444));
    case 'hiking':        return ('Hiking',                 Icons.hiking_rounded,          const Color(0xFF84CC16));
    case 'island':
    case 'islands':       return ('Islands',                Icons.holiday_village_rounded, const Color(0xFF14B8A6));
    case 'culture':       return (l10n.categoryCulture,      Icons.museum_rounded,          const Color(0xFFF59E0B));
    case 'food':          return (l10n.categoryFood,         Icons.restaurant_rounded,      const Color(0xFFFB923C));
    case 'forest':        return (l10n.categoryForest,       Icons.park_rounded,            const Color(0xFF16A34A));
    case 'historical':    return (l10n.categoryHistorical,   Icons.account_balance_rounded, const Color(0xFFB45309));
    case 'others':        return (l10n.categoryOthers,       Icons.explore_rounded,         const Color(0xFF64748B));
    default:              return (raw,                       Icons.place_rounded,           const Color(0xFF64748B));
  }
}
