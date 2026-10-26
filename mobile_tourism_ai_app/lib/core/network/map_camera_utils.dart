import 'package:maplibre_gl/maplibre_gl.dart';

/// Animates [controller]'s camera to frame every point in [points] with [padding] logical
/// pixels of breathing room on each side — the MapLibre equivalent of Mapbox's
/// `cameraForCoordinates` + `flyTo` combo used throughout the map screens for "fit these points
/// on screen" moments (bounds-fit on load, re-centering after a route draws, etc).
Future<void> flyToBounds(
  MapLibreMapController controller,
  List<LatLng> points, {
  double padding = 40,
  Duration duration = const Duration(milliseconds: 400),
}) async {
  if (points.isEmpty) return;
  if (points.length == 1) {
    await controller.animateCamera(
      CameraUpdate.newLatLngZoom(points.first, 14),
      duration: duration,
    );
    return;
  }

  var minLat = points.first.latitude, maxLat = points.first.latitude;
  var minLng = points.first.longitude, maxLng = points.first.longitude;
  for (final p in points) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }

  final bounds = LatLngBounds(
    southwest: LatLng(minLat, minLng),
    northeast: LatLng(maxLat, maxLng),
  );
  await controller.animateCamera(
    CameraUpdate.newLatLngBounds(bounds, left: padding, top: padding, right: padding, bottom: padding),
    duration: duration,
  );
}
