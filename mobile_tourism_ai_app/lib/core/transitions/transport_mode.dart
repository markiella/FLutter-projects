/// How a tourist intends to travel: riding public/informal transport (an officially recommended,
/// weighted-ranked route) versus driving/being driven directly (a real Mapbox road route from the
/// tourist's live GPS straight to the destination, with no route-options step in between).
///
/// Shared between [PlanTripScreen]-style flows and the destination-details "how are you
/// traveling?" choice, so both speak the same type instead of each keeping a private copy.
enum TransportMode { commute, personal }
