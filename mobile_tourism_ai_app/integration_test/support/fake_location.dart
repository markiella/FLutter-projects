import 'dart:async';

import 'package:geolocator/geolocator.dart';
import 'package:mobile_tourism_ai_app/core/services/location_service.dart';

/// A fixed GPS position (5 m accuracy, time = now), or location switched off ([FakeLocationSource.off]).
class FakeLocationSource implements LocationSource {
  FakeLocationSource(this.latitude, this.longitude) : enabled = true;
  FakeLocationSource.off()
      : latitude = 0,
        longitude = 0,
        enabled = false;

  final double latitude;
  final double longitude;
  final bool enabled;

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
      enabled ? Stream.value(_now()) : const Stream.empty();
}
