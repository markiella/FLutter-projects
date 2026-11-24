/// Carries shared transition metadata through the GoRouter `extra` parameter
/// across the full BiliRoute tourism flow:
///
///   Map Modal → Route Selection → Generating → Itinerary Result
///
/// Keeping a single `heroTag` ensures Flutter's Hero widget animates the
/// destination image seamlessly across all four screens.
class TransitionPayload {
  const TransitionPayload({
    required this.destinationName,
    required this.heroTag,
    this.destinationId,
    this.imageAsset,
    this.originName,
    this.originResolvedByGps = false,
    this.originLatitude,
    this.originLongitude,
    this.preferenceProfile,
    this.useDirectRoute = false,
    this.travelDate,
    this.selectedRouteId,
  });

  /// e.g. "Sambawan Island"
  final String  destinationName;

  /// The listing's id (slug) when known. Several listings can share a name (one place listed as Go, Eat and Stay), so
  /// the trip screens find the destination by this id first and by [destinationName] only when it is missing.
  final String? destinationId;

  /// Unique hero tag, e.g. "dest_image_sambawan"
  final String  heroTag;

  /// Path to the local asset, e.g. "assets/images/sambawan.jpg"
  final String? imageAsset;

  /// Starting point chosen by the tourist (an `originName` that has published
  /// routes). Null means "not chosen yet" — it is never defaulted.
  final String? originName;

  /// True when [originName] was auto-resolved from the tourist's live GPS fix (nearest active
  /// StartingPoint) rather than picked manually from the chip list. Purely informational — later
  /// screens may use it to redisplay "via your location" context; it never changes how the
  /// recommendation request itself is built.
  final bool originResolvedByGps;

  /// The resolved starting point's own coordinates, carried forward only for display purposes
  /// (e.g. redrawing the GPS→starting-point line on a later screen). Null whenever [originName]
  /// was picked manually, or GPS resolution wasn't attempted/succeeded.
  final double? originLatitude;
  final double? originLongitude;

  /// The tourist's chosen ranking preference ('budget' | 'fastest' | 'fewer_transfers' |
  /// 'recommended' — matches `RecommendationSettings.profileKey` on the backend exactly). Null
  /// means "not chosen on this screen" — downstream code falls back to the signed-in account's
  /// own preference setting, then to 'recommended', exactly as it already did before this field
  /// existed; this is purely an override when a screen collects it explicitly (PlanTripScreen).
  final String? preferenceProfile;

  /// True for the revised Commute flow (PlanTripScreen): skip preference-weighted scoring/ranking
  /// entirely and ask the backend for just the single most direct route (fewest transfers, tie-
  /// broken by duration) via `GET /recommendations/direct`, instead of `POST /recommendations/query`.
  /// [preferenceProfile] is ignored downstream whenever this is true.
  final bool useDirectRoute;

  /// The route option the tourist tapped on the route-selection screen. The result screen shows
  /// this one (falling back to the top-ranked route when null or no longer in the list).
  final String? selectedRouteId;

  /// The tourist's chosen travel date (F7) — checked server-side against fixed schedules
  /// (e.g. a boat that doesn't run every day). Null means "not chosen on this screen"; downstream
  /// code defaults to today, Asia/Manila, same as the backend's own default.
  final DateTime? travelDate;

  /// Convenience factory for map destination IDs.
  factory TransitionPayload.fromDestination({
    required String id,
    required String name,
    String? imageAsset,
  }) =>
      TransitionPayload(
        destinationName: name,
        destinationId:   id,
        heroTag:         'dest_image_$id',
        imageAsset:      imageAsset,
      );

  /// Creates a copy with optional field overrides.
  TransitionPayload copyWith({
    String? destinationName,
    String? destinationId,
    String? heroTag,
    String? imageAsset,
    String? originName,
    bool?   originResolvedByGps,
    double? originLatitude,
    double? originLongitude,
    String? preferenceProfile,
    bool?   useDirectRoute,
    DateTime? travelDate,
    String? selectedRouteId,
  }) =>
      TransitionPayload(
        originName:          originName          ?? this.originName,
        destinationName:     destinationName     ?? this.destinationName,
        destinationId:       destinationId       ?? this.destinationId,
        heroTag:             heroTag             ?? this.heroTag,
        imageAsset:          imageAsset          ?? this.imageAsset,
        originResolvedByGps: originResolvedByGps ?? this.originResolvedByGps,
        originLatitude:      originLatitude      ?? this.originLatitude,
        originLongitude:     originLongitude     ?? this.originLongitude,
        preferenceProfile:   preferenceProfile   ?? this.preferenceProfile,
        useDirectRoute:      useDirectRoute      ?? this.useDirectRoute,
        travelDate:          travelDate          ?? this.travelDate,
        selectedRouteId:     selectedRouteId     ?? this.selectedRouteId,
      );

  @override
  String toString() =>
      'TransitionPayload(dest: $destinationName, origin: $originName'
      '${originResolvedByGps ? ' (gps)' : ''}, tag: $heroTag)';
}
