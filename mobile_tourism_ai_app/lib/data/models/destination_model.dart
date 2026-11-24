import 'package:flutter/material.dart';

// MIGRATION PENDING — replaced by API after backend validation
// ------------------------------------------------------------------
// FIELD DATA COLLECTION
// GPS coordinates and destination information are gradually being
// replaced with researcher-collected primary data gathered through
// on-site visits across Biliran Province.
//
// Sambawan Island serves as the first validated destination in the
// BiliRoute tourism mobility database.
// ------------------------------------------------------------------

// ─────────────────────────────────────────────────────────────────────────────
// Destination Location (reusable, field-verification aware)
// ─────────────────────────────────────────────────────────────────────────────

class DestinationLocation {
  const DestinationLocation({
    required this.municipality,
    required this.province,
    required this.latitude,
    required this.longitude,
    this.isFieldVerified = false,
  });

  final String municipality;
  final String province;
  final double latitude;
  final double longitude;

  /// True when GPS was collected through on-site BiliRoute field survey.
  final bool isFieldVerified;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tour Package
// ─────────────────────────────────────────────────────────────────────────────

class TourPackage {
  const TourPackage({
    required this.name,
    required this.price,
    required this.duration,
    required this.inclusions,
    this.isPopular = false,
  });
  final String       name;
  final int          price;      // ₱ per person
  final String       duration;
  final List<String> inclusions;
  final bool         isPopular;

  factory TourPackage.fromJson(Map<String, dynamic> json) {
    return TourPackage(
      name: json['name'] as String? ?? '',
      price: (json['pricePerPerson'] as num?)?.toInt() ?? (json['price'] as num?)?.toInt() ?? 0,
      duration: json['duration'] as String? ?? '',
      inclusions: (json['inclusions'] as List?)?.map((e) => e.toString()).toList() ?? [],
      isPopular: json['isPopular'] as bool? ?? false,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'pricePerPerson': price,
      'duration': duration,
      'inclusions': inclusions,
      'isPopular': isPopular,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Route Step
// ─────────────────────────────────────────────────────────────────────────────

class RouteStep {
  const RouteStep({
    required this.from,
    required this.to,
    required this.mode,
    required this.fare,
    required this.duration,
    required this.icon,
    this.isSeaRoute = false,
  });
  final String   from;
  final String   to;
  final String   mode;
  final int      fare;
  final String   duration;
  final IconData icon;
  final bool     isSeaRoute;
}

// ─────────────────────────────────────────────────────────────────────────────
// Recommended Route
// ─────────────────────────────────────────────────────────────────────────────

class RecommendedRoute {
  const RecommendedRoute({
    required this.label,
    required this.badge,
    required this.badgeColor,
    required this.totalFare,
    required this.totalDuration,
    required this.steps,
    this.isHighlighted = false,
  });
  final String          label;
  final String          badge;
  final Color           badgeColor;
  final int             totalFare;
  final String          totalDuration;
  final List<RouteStep> steps;
  final bool            isHighlighted;
}

// ─────────────────────────────────────────────────────────────────────────────
// Destination Item
// ─────────────────────────────────────────────────────────────────────────────

class DestinationItem {
  const DestinationItem({
    this.backendId,
    required this.id,
    required this.title,
    required this.location,
    required this.municipality,
    required this.province,
    required this.category,
    required this.rating,
    this.ratingCount = 0,
    required this.imageAsset,
    required this.description,
    required this.categoryColor,
    required this.lat,
    required this.lng,
    this.isFieldVerified = false,
    required this.entranceFee,
    this.cottageFee,
    required this.envFee,
    required this.bestSeason,
    required this.difficulty,
    required this.difficultyColor,
    required this.travelTime,
    required this.estimatedFare,
    required this.signal,
    required this.thingsToDo,
    required this.whatToBring,
    required this.safetyReminders,
    required this.galleryAssets,
    required this.packages,
    required this.recommendedRoutes,
    this.listingType = 'Go',
    this.relatedListingIds = const [],
  });

  final String id;

  /// 'Go' (a place to visit), 'Eat' or 'Stay' — the Home tab and map filter it belongs to.
  final String listingType;

  /// The backend ids ([backendId]) of the same place's other listings (e.g. its Stay listing), linked both ways.
  final List<String> relatedListingIds;

  /// MongoDB `_id` — what the REST API expects as `destinationId` (route and
  /// recommendation queries). Null for offline sample destinations. [id] is the slug.
  final String? backendId;
  final String title;
  final String location;      // e.g. "Maripipi, Biliran Province"
  final String municipality;
  final String province;
  final String category;
  final double rating;

  /// Number of visible reviews behind [rating] once real reviews exist (F18). 0 for a
  /// destination with no reviews yet — [rating] in that case is still the legacy hand-set value.
  final int ratingCount;
  final String imageAsset;
  final String description;
  final Color  categoryColor;
  // GPS coordinates
  // Sambawan Island: field-verified via BiliRoute on-site survey
  // All others: estimated — to be replaced with field data
  final double lat;
  final double lng;
  /// True when coordinates were collected during a BiliRoute field survey.
  final bool   isFieldVerified;
  // Fees
  final int    entranceFee;
  final int?   cottageFee;
  final int    envFee;
  // Travel info
  final String bestSeason;
  final String difficulty;
  final Color  difficultyColor;
  final String travelTime;
  final int    estimatedFare;
  final String signal;
  // Content lists
  final List<String>           thingsToDo;
  final List<String>           whatToBring;
  final List<String>           safetyReminders;
  final List<String>           galleryAssets;
  final List<TourPackage>      packages;
  final List<RecommendedRoute> recommendedRoutes;

  /// Consistent hero tag used across List → Details transition.
  String get heroTag => 'dest_$id';

  /// Returns a localized title based on active languageCode (e.g. 'es', 'fr', 'de', 'ja', 'ko').
  String localizedTitle(String languageCode) {
    switch (languageCode) {
      case 'es':
        switch (id.toLowerCase()) {
          case 'sambawan':     return 'Isla Sambawan';
          case 'tinago':        return 'Cascadas Tinago';
          case 'higatangan':   return 'Isla Higatangan';
          case 'ulan_ulan':
          case 'ulan-ulan':    return 'Cascadas Ulan-Ulan';
          case 'canaan':       return 'Granja Canaan Hill';
          case 'mainit':       return 'Aguas Termales Mainit';
          case 'tomalistalis': return 'Cascadas Tomalistalis';
          case 'iyusan':       return 'Terrazas de Arroz de Iyusan';
          case 'agta':         return 'Playa Agta';
          case 'recoletos':    return 'Cascadas Recoletos';
          case 'maripipi':     return 'Isla Maripipi';
          case 'cabilao':      return 'Isla Cabilao';
          default:             return title;
        }
      case 'fr':
        switch (id.toLowerCase()) {
          case 'sambawan':     return 'Île de Sambawan';
          case 'tinago':        return 'Chutes de Tinago';
          case 'higatangan':   return 'Île de Higatangan';
          case 'ulan_ulan':
          case 'ulan-ulan':    return 'Chutes de Ulan-Ulan';
          case 'canaan':       return 'Ferme Canaan Hill';
          case 'mainit':       return 'Sources Chaudes de Mainit';
          case 'tomalistalis': return 'Chutes de Tomalistalis';
          case 'iyusan':       return 'Rizières de Iyusan';
          case 'agta':         return 'Plage de Agta';
          case 'recoletos':    return 'Chutes de Recoletos';
          case 'maripipi':     return 'Île de Maripipi';
          case 'cabilao':      return 'Île de Cabilao';
          default:             return title;
        }
      case 'de':
        switch (id.toLowerCase()) {
          case 'sambawan':     return 'Insel Sambawan';
          case 'tinago':        return 'Tinago-Wasserfall';
          case 'higatangan':   return 'Insel Higatangan';
          case 'ulan_ulan':
          case 'ulan-ulan':    return 'Ulan-Ulan-Wasserfall';
          case 'canaan':       return 'Canaan Hill Farm';
          case 'mainit':       return 'Heiße Quellen Mainit';
          case 'tomalistalis': return 'Tomalistalis-Wasserfall';
          case 'iyusan':       return 'Reisterrassen von Iyusan';
          case 'agta':         return 'Strand Agta';
          case 'recoletos':    return 'Recoletos-Wasserfall';
          case 'maripipi':     return 'Insel Maripipi';
          case 'cabilao':      return 'Insel Cabilao';
          default:             return title;
        }
      case 'ja':
        switch (id.toLowerCase()) {
          case 'sambawan':     return 'サンバワン島';
          case 'tinago':        return 'ティナゴの滝';
          case 'higatangan':   return 'ヒガタンガン島';
          case 'ulan_ulan':
          case 'ulan-ulan':    return 'ウランウランの滝';
          case 'canaan':       return 'カナンヒル農園';
          case 'mainit':       return 'マイニット温泉';
          case 'tomalistalis': return 'トマリスタリスの滝';
          case 'iyusan':       return 'イユサン棚田';
          case 'agta':         return 'アグタビーチ';
          case 'recoletos':    return 'レコレトスの滝';
          case 'maripipi':     return 'マリピピ島';
          case 'cabilao':      return 'カビラオ島';
          default:             return title;
        }
      case 'ko':
        switch (id.toLowerCase()) {
          case 'sambawan':     return '삼바완 섬';
          case 'tinago':        return '티나고 폭포';
          case 'higatangan':   return '히가탕간 섬';
          case 'ulan_ulan':
          case 'ulan-ulan':    return '울란울란 폭포';
          case 'canaan':       return '가나안 힐 농장';
          case 'mainit':       return '마이닛 온천';
          case 'tomalistalis': return '토말리스타리스 폭포';
          case 'iyusan':       return '이유산 계단식 논';
          case 'agta':         return '악타 해변';
          case 'recoletos':    return '레콜레토스 폭포';
          case 'maripipi':     return '마리피피 섬';
          case 'cabilao':      return '카빌라오 섬';
          default:             return title;
        }
      case 'en':
      default:
        return title;
    }
  }

  /// Convenience accessor for map widgets.
  DestinationLocation get destinationLocation => DestinationLocation(
    municipality:    municipality,
    province:        province,
    latitude:        lat,
    longitude:       lng,
    isFieldVerified: isFieldVerified,
  );

  /// Factory constructor to parse MongoDB REST API JSON documents safely.
  factory DestinationItem.fromJson(Map<String, dynamic> json) {
    final locationMap = json['location'] as Map<String, dynamic>?;
    final geoJsonMap = json['geoJson'] as Map<String, dynamic>?;
    final coordinates = geoJsonMap?['coordinates'] as List?;

    // CRITICAL: MongoDB GeoJSON coordinates are [longitude, latitude]
    final double lng = (coordinates != null && coordinates.isNotEmpty)
        ? (coordinates[0] as num).toDouble()
        : (json['lng'] as num?)?.toDouble() ?? 0.0;
    final double lat = (coordinates != null && coordinates.length > 1)
        ? (coordinates[1] as num).toDouble()
        : (json['lat'] as num?)?.toDouble() ?? 0.0;

    final feesMap = json['fees'] as Map<String, dynamic>?;
    final travelInfoMap = json['travelInfo'] as Map<String, dynamic>?;
    final contentMap = json['content'] as Map<String, dynamic>?;
    final galleryList = json['gallery'] as List?;

    List<String> galleryUrls = [];
    String coverUrl = _noPhotoAsset;

    if (galleryList != null && galleryList.isNotEmpty) {
      for (final item in galleryList) {
        if (item is Map<String, dynamic> && item['url'] != null) {
          final url = item['url'] as String;
          galleryUrls.add(url);
          if (item['isPrimary'] == true) {
            coverUrl = url;
          }
        }
      }
      if (coverUrl == _noPhotoAsset && galleryUrls.isNotEmpty) {
        coverUrl = galleryUrls.first;
      }
    }

    final categoryStr = json['category'] as String? ?? 'Island';
    final difficultyStr = travelInfoMap?['difficulty'] as String? ?? 'Moderate';

    return DestinationItem(
      backendId: json['_id'] as String?,
      id: json['slug'] as String? ?? json['_id'] as String? ?? '',
      title: json['name'] as String? ?? json['title'] as String? ?? '',
      location: '${locationMap?['municipality'] ?? json['municipality'] ?? ''}, ${locationMap?['province'] ?? json['province'] ?? 'Biliran Province'}',
      municipality: locationMap?['municipality'] as String? ?? json['municipality'] as String? ?? '',
      province: locationMap?['province'] as String? ?? json['province'] as String? ?? 'Biliran Province',
      category: categoryStr,
      // F18: a real review-based average takes priority over the legacy hand-set `rating` once
      // the destination has at least one visible review; falls back to the old field, then a
      // neutral default, exactly as before for destinations nobody has reviewed yet.
      rating: (json['ratingAverage'] as num?)?.toDouble() ??
          (json['rating'] as num?)?.toDouble() ??
          0.0, // no rating anywhere: nothing is invented, the screens show "New"
      ratingCount: (json['ratingCount'] as num?)?.toInt() ?? 0,
      imageAsset: coverUrl,
      description: json['description'] as String? ?? '',
      categoryColor: _resolveCategoryColor(categoryStr),
      lat: lat,
      lng: lng,
      isFieldVerified: json['isFieldVerified'] as bool? ?? false,
      entranceFee: (feesMap?['entrance'] as num?)?.toInt() ?? (json['entranceFee'] as num?)?.toInt() ?? 0,
      cottageFee: (feesMap?['cottage'] as num?)?.toInt() ?? (json['cottageFee'] as num?)?.toInt(),
      envFee: (feesMap?['environmental'] as num?)?.toInt() ?? (json['envFee'] as num?)?.toInt() ?? 0,
      bestSeason: travelInfoMap?['bestVisitingSeason'] as String? ?? json['bestSeason'] as String? ?? '',
      difficulty: difficultyStr,
      difficultyColor: _resolveDifficultyColor(difficultyStr),
      travelTime: travelInfoMap?['estimatedTravelTimeFromNaval'] as String? ?? json['travelTime'] as String? ?? '',
      estimatedFare: (travelInfoMap?['estimatedFareFromNaval'] as num?)?.toInt() ?? (json['estimatedFare'] as num?)?.toInt() ?? 0,
      signal: travelInfoMap?['mobileSignal'] as String? ?? json['signal'] as String? ?? '',
      thingsToDo: (contentMap?['thingsToDo'] as List?)?.map((e) => e.toString()).toList() ??
          (json['thingsToDo'] as List?)?.map((e) => e.toString()).toList() ??
          [],
      whatToBring: (contentMap?['whatToBring'] as List?)?.map((e) => e.toString()).toList() ??
          (json['whatToBring'] as List?)?.map((e) => e.toString()).toList() ??
          [],
      safetyReminders: (contentMap?['safetyReminders'] as List?)?.map((e) => e.toString()).toList() ??
          (json['safetyReminders'] as List?)?.map((e) => e.toString()).toList() ??
          [],
      galleryAssets: galleryUrls.isNotEmpty
          ? galleryUrls
          : (json['galleryAssets'] as List?)?.map((e) => e.toString()).toList() ?? [],
      packages: (json['packages'] as List?)
              ?.map((e) => TourPackage.fromJson(e as Map<String, dynamic>))
              .toList() ??
          [],
      recommendedRoutes: const [],
      listingType: json['listingType'] as String? ?? 'Go',
      relatedListingIds: (json['relatedListingIds'] as List?)?.map((e) => e.toString()).toList() ?? const [],
    );
  }

  /// Shown for a destination that has no photo yet: the app logo, never another place's picture.
  static const String _noPhotoAsset = 'assets/images/logo.png';

  /// What the rating chips show: the average (with the review count once there are reviews), or "New".
  String get ratingLabel => rating <= 0
      ? 'New'
      : (ratingCount > 0 ? '${rating.toStringAsFixed(1)} ($ratingCount)' : rating.toStringAsFixed(1));

  static Color _resolveCategoryColor(String category) {
    switch (category.toLowerCase()) {
      case 'island':
        return const Color(0xFF14B8A6);
      case 'beach':
        return const Color(0xFF3B82F6);
      case 'falls':
      case 'waterfall':
        return const Color(0xFF06B6D4);
      case 'forest':
      case 'mountain':
        return const Color(0xFF10B981);
      case 'historical':
        return const Color(0xFFD97706);
      default:
        return const Color(0xFF8B5CF6);
    }
  }

  static Color _resolveDifficultyColor(String difficulty) {
    switch (difficulty.toLowerCase()) {
      case 'easy':
        return const Color(0xFF10B981);
      case 'moderate':
        return const Color(0xFFF59E0B);
      case 'difficult':
      case 'extreme':
        return const Color(0xFFEF4444);
      default:
        return const Color(0xFF10B981);
    }
  }
}
