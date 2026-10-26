/// MapStyle
/// Holds the tile/style sources used by every MapLibre map in the app — no API key/token needed
/// for any of them, per the instructor-specified stack (MapLibre GL + OSM/OpenFreeMap tiles,
/// replacing the previous Mapbox GL setup).
class MapStyle {
  MapStyle._();

  /// OpenFreeMap's "Liberty" vector style — free, tokenless, no request quota. Confirmed live
  /// (returns a valid style JSON document) before adopting it.
  static const String standard = 'https://tiles.openfreemap.org/styles/liberty';

  /// Esri World Imagery — a free, tokenless satellite raster tile source, used for the map's
  /// "hybrid/satellite" toggle. OpenFreeMap only ships vector street styles, not a satellite
  /// style, so the toggle swaps in this raster source/layer on top of the vector style rather
  /// than switching to a second full style (see `map_preview_screen.dart`'s hybrid-mode code).
  static const String satelliteTileUrlTemplate =
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

  /// A minimal, self-contained MapLibre style — just the Esri World Imagery raster source as its
  /// only layer — for screens that want a satellite-only basemap (the previous Mapbox
  /// `SATELLITE_STREETS` style's closest tokenless equivalent) without needing the full
  /// vector-style + raster-overlay toggle machinery `map_preview_screen.dart` uses.
  static const String satelliteOnly = '''
{
  "version": 8,
  "sources": {
    "satellite": {
      "type": "raster",
      "tiles": ["$satelliteTileUrlTemplate"],
      "tileSize": 256,
      "attribution": "Esri, Maxar, Earthstar Geographics"
    }
  },
  "layers": [
    {"id": "satellite", "type": "raster", "source": "satellite"}
  ]
}''';
}
