import 'dart:math' as math;

import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;

/// Copy of the island circles in biliroute-api/src/constants/islands.js (ISLAND_ZONES) — keep both in sync.
/// A point inside a circle is on that island; everything else is the Biliran mainland.
class IslandZone {
  const IslandZone(this.island, this.center, this.radiusKm);
  final String island;
  final LatLng center;
  final double radiusKm;
}

const sambawanZone = IslandZone('Sambawan', LatLng(11.766, 124.264), 2.0);
const higatanganZone = IslandZone('Higatangan', LatLng(11.570, 124.276), 3.0);
const maripipiZone = IslandZone('Maripipi', LatLng(11.790, 124.333), 5.0);
const islandZones = [sambawanZone, higatanganZone, maripipiZone];
const mainland = 'Biliran Mainland';

double haversineKm(LatLng a, LatLng b) {
  double rad(double d) => d * math.pi / 180;
  final dLat = rad(b.latitude - a.latitude);
  final dLng = rad(b.longitude - a.longitude);
  final h = math.pow(math.sin(dLat / 2), 2) +
      math.cos(rad(a.latitude)) * math.cos(rad(b.latitude)) * math.pow(math.sin(dLng / 2), 2);
  return 2 * 6371 * math.asin(math.sqrt(h));
}

double haversineM(LatLng a, LatLng b) => haversineKm(a, b) * 1000;

bool insideZone(LatLng p, IslandZone zone) => haversineKm(p, zone.center) <= zone.radiusKm;

String islandAt(LatLng p) {
  for (final z in islandZones) {
    if (insideZone(p, z)) return z.island;
  }
  return mainland;
}
