// OpenFreeMap's "liberty" vector style — free, tokenless, no usage quota, used with MapLibre GL
// (a drop-in open-source fork of Mapbox GL JS) instead of a vendor-locked Mapbox account. Matches
// the same style the mobile app's map now uses for visual consistency.
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

// Plain OpenStreetMap raster tiles (the standard "OSM" layer) — used by the route path tracer, where
// the coastline and open water must be clearly visible at every zoom level. Raster tiles need no
// vector-tile rendering, so they draw reliably wherever the vector style above doesn't.
export const OSM_RASTER_STYLE = {
  version: 8 as const,
  sources: {
    osm: {
      type: 'raster' as const,
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster' as const, source: 'osm' }],
};
