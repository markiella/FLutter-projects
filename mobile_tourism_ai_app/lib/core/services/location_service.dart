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

/// LocationService
/// Dedicated helper service for BiliRoute location & GPS permissions management.
class LocationService {
  /// Checks whether location service is enabled on the device
  Future<bool> isLocationServiceEnabled() async {
    return await Geolocator.isLocationServiceEnabled();
  }

  /// Checks current location permission state
  Future<LocationPermission> checkPermission() async {
    return await Geolocator.checkPermission();
  }

  /// Requests foreground location permission from the user
  Future<LocationPermission> requestPermission() async {
    return await Geolocator.requestPermission();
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
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        return const LocationResult(
          status: LocationResultStatus.serviceDisabled,
          message: 'Location services are disabled on your device. Please enable GPS.',
        );
      }

      // 2. Check location permissions
      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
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
      final position = await Geolocator.getCurrentPosition(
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
          final lastKnown = await Geolocator.getLastKnownPosition();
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
    return Geolocator.getPositionStream(
      locationSettings: LocationSettings(
        accuracy: accuracy,
        distanceFilter: distanceFilter,
      ),
    );
  }
}
