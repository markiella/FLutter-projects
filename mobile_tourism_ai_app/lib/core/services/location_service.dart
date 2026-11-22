import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

/// Status enum representing location check / retrieval outcome
enum LocationResultStatus {
  success,
  serviceDisabled,
  permissionDenied,
  permissionDeniedForever,
  error,
}

/// Result object holding location retrieval status and position data
class LocationResult {
  final LocationResultStatus status;
  final Position? position;
  final String message;

  const LocationResult({
    required this.status,
    this.position,
    required this.message,
  });

  bool get isSuccess => status == LocationResultStatus.success && position != null;
}

/// Where positions and permissions come from. The app always uses [GeolocatorLocationSource]; tests on a device can
/// put a fake one in [LocationService.testSource] to give the app a fixed position, or none.
abstract class LocationSource {
  Future<bool> isLocationServiceEnabled();
  Future<LocationPermission> checkPermission();
  Future<LocationPermission> requestPermission();
  Future<Position> getCurrentPosition({required LocationSettings locationSettings});
  Future<Position?> getLastKnownPosition();
  Stream<Position> getPositionStream({required LocationSettings locationSettings});
}

/// The device's real GPS, through the geolocator plugin.
class GeolocatorLocationSource implements LocationSource {
  const GeolocatorLocationSource();
  @override
  Future<bool> isLocationServiceEnabled() => Geolocator.isLocationServiceEnabled();
  @override
  Future<LocationPermission> checkPermission() => Geolocator.checkPermission();
  @override
  Future<LocationPermission> requestPermission() => Geolocator.requestPermission();
  @override
  Future<Position> getCurrentPosition({required LocationSettings locationSettings}) =>
      Geolocator.getCurrentPosition(locationSettings: locationSettings);
  @override
  Future<Position?> getLastKnownPosition() => Geolocator.getLastKnownPosition();
  @override
  Stream<Position> getPositionStream({required LocationSettings locationSettings}) =>
      Geolocator.getPositionStream(locationSettings: locationSettings);
}

/// LocationService
/// Dedicated helper service for BiliRoute location & GPS permissions management.
class LocationService {
  /// Set only by on-device tests (integration_test). Null in the app: the real GPS is used.
  @visibleForTesting
  static LocationSource? testSource;

  LocationSource get _source => testSource ?? const GeolocatorLocationSource();

  /// Checks whether location service is enabled on the device
  Future<bool> isLocationServiceEnabled() async {
    return await _source.isLocationServiceEnabled();
  }

  /// Checks current location permission state
  Future<LocationPermission> checkPermission() async {
    return await _source.checkPermission();
  }

  /// Requests foreground location permission from the user
  Future<LocationPermission> requestPermission() async {
    return await _source.requestPermission();
  }

  /// Requests permission (if needed) and fetches the current device position.
  ///
  /// A cold GPS fix (no A-GPS assistance data cached yet — e.g. the device's first-ever fix, or
  /// its first fix in a new location) can easily take longer than 10s, especially indoors.
  /// [timeLimit] was raised from 10s to 20s for that reason. If the high-accuracy fix still times
  /// out, this falls back to the device's last known position (instant, no wait) rather than
  /// failing outright — a recent cached fix is far better UX than a hard error, even if it's not
  /// perfectly current. Only a genuinely missing permission/service, or no cached fix at all,
  /// results in [LocationResultStatus.error].
  Future<LocationResult> getCurrentPosition({
    LocationAccuracy accuracy = LocationAccuracy.high,
    Duration timeLimit = const Duration(seconds: 20),
  }) async {
    try {
      // 1. Check if device location services (GPS) are enabled
      final serviceEnabled = await _source.isLocationServiceEnabled();
      if (!serviceEnabled) {
        return const LocationResult(
          status: LocationResultStatus.serviceDisabled,
          message: 'Location services are disabled on your device. Please enable GPS.',
        );
      }

      // 2. Check location permissions
      LocationPermission permission = await _source.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await _source.requestPermission();
        if (permission == LocationPermission.denied) {
          return const LocationResult(
            status: LocationResultStatus.permissionDenied,
            message: 'Location permission denied. Enable location permission to show your current position.',
          );
        }
      }

      if (permission == LocationPermission.deniedForever) {
        return const LocationResult(
          status: LocationResultStatus.permissionDeniedForever,
          message: 'Location permissions are permanently denied. Enable them in device settings.',
        );
      }

      // 3. Obtain current high-accuracy position
      final position = await _source.getCurrentPosition(
        locationSettings: LocationSettings(
          accuracy: accuracy,
          timeLimit: timeLimit,
        ),
      );

      return LocationResult(
        status: LocationResultStatus.success,
        position: position,
        message: 'Position retrieved successfully.',
      );
    } catch (e, st) {
      // Previously only ever shown in a space-limited SnackBar and never logged anywhere —
      // made this impossible to diagnose from device logs. Logging the full exception (and type,
      // since `e.toString()` on a PlatformException often omits the native error code/details)
      // so `flutter logs` / `adb logcat` actually shows what failed.
      debugPrint('[LocationService] getCurrentPosition failed (${e.runtimeType}): $e');
      debugPrint('$st');

      // A timed-out precise fix doesn't necessarily mean "no idea where you are" — try the last
      // known position (instant, cached by the OS from any prior app's fix) before giving up.
      if (e is TimeoutException) {
        try {
          final lastKnown = await _source.getLastKnownPosition();
          if (lastKnown != null) {
            debugPrint('[LocationService] Falling back to last known position from ${lastKnown.timestamp}');
            return LocationResult(
              status: LocationResultStatus.success,
              position: lastKnown,
              message: 'Using last known position (fresh GPS fix timed out).',
            );
          }
        } catch (fallbackError) {
          debugPrint('[LocationService] getLastKnownPosition also failed: $fallbackError');
        }
      }

      return LocationResult(
        status: LocationResultStatus.error,
        message: 'Could not obtain location: ${e.toString()}',
      );
    }
  }

  /// Exposes live location updates via Geolocator position stream.
  Stream<Position> getPositionStream({
    LocationAccuracy accuracy = LocationAccuracy.high,
    int distanceFilter = 5,
  }) {
    return _source.getPositionStream(
      locationSettings: LocationSettings(
        accuracy: accuracy,
        distanceFilter: distanceFilter,
      ),
    );
  }
}
