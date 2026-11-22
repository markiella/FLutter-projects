import 'dart:async';

import 'package:geolocator/geolocator.dart';
import 'package:mobile_tourism_ai_app/core/services/location_service.dart';

/// A fake GPS (5 m accuracy, time = now). [moveTo] sends a new fix to the live position stream, like a tourist who
/// moved; [FakeLocationSource.off] is location switched off.
class FakeLocationSource implements LocationSource {
  FakeLocationSource(this.latitude, this.longitude) : enabled = true;
  FakeLocationSource.off()
      : latitude = 0,
        longitude = 0,
        enabled = false;

  double latitude;
  double longitude;
  final bool enabled;
  final _moves = StreamController<Position>.broadcast();

  void moveTo(double lat, double lng) {
    latitude = lat;
    longitude = lng;
    _moves.add(_now());
  }

  Position _now() => Position(
        latitude: latitude,
        longitude: longitude,
        timestamp: DateTime.now(),
        accuracy: 5,
        altitude: 0,
        altitudeAccuracy: 0,
        heading: 0,
        headingAccuracy: 0,
        speed: 0,
        speedAccuracy: 0,
      );

  @override
  Future<bool> isLocationServiceEnabled() async => enabled;

  @override
  Future<LocationPermission> checkPermission() async => LocationPermission.whileInUse;

  @override
  Future<LocationPermission> requestPermission() async => LocationPermission.whileInUse;

  @override
  Future<Position> getCurrentPosition({required LocationSettings locationSettings}) async {
    if (!enabled) throw const LocationServiceDisabledException();
    return _now();
  }

  @override
  Future<Position?> getLastKnownPosition() async => enabled ? _now() : null;

  @override
  Stream<Position> getPositionStream({required LocationSettings locationSettings}) =>
      enabled ? _moves.stream : const Stream.empty();
}
