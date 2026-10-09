/// MapboxConfig
/// Holds the access token used to fetch REAL, road-following driving routes from the Mapbox
/// Directions API (https://docs.mapbox.com/api/navigation/directions/). This is a different
/// product from `google_maps_flutter` (which only renders the map tiles/markers) — Mapbox's
/// free tier (100,000 requests/month as of this writing) is what actually computes a route that
/// follows real roads, instead of a straight line between two points.
///
/// Get a free token (no Google-style ~$100 billing requirement for this usage level):
///   1. Create a free account at https://account.mapbox.com/
///   2. Copy your "Default public token" (starts with `pk.`) from
///      https://account.mapbox.com/access-tokens/
///   3. Paste it below.
///
/// Left blank on purpose by default — nothing breaks without it. Every caller of
/// DirectionsService checks `MapboxConfig.isConfigured` first and falls back to the existing
/// straight-line polyline if it's empty, so this is safe to leave unset while you get a token.
class MapboxConfig {
  MapboxConfig._();

  static const String accessToken = 'pk.eyJ1IjoibWFya2llbGxhIiwiYSI6ImNtdXRrcHI4dTBtY2syd3BxcTRna29jaHUifQ.Q191_FhEQVZRJtWcZaHM3A';

  static bool get isConfigured => accessToken.trim().isNotEmpty;
}
