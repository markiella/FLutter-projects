import 'dart:io';
import 'package:flutter/foundation.dart';

/// ApiConfig
/// Manages environment configuration and API base URL resolution.
/// Supports Localhost (Desktop/Web), Android Emulator (10.0.2.2), and Custom LAN IP.
class ApiConfig {
  ApiConfig._();

  // Port configured in Node.js server.js (.env)
  static const int port = 5000;
  static const String apiVersion = 'v1';

  // Override this string if testing on a physical mobile device over local Wi-Fi LAN
  // e.g., '192.168.1.18'
  //
  // Currently 'localhost': the router's WiFi has AP/client isolation enabled (confirmed —
  // phone and PC are on the same 192.168.1.0/24 subnet but still got ERR_ADDRESS_UNREACHABLE
  // over WiFi), so the phone can't reach the PC's LAN IP directly. Routing through 'localhost'
  // instead works because `adb reverse tcp:5000 tcp:5000` forwards the phone's own
  // localhost:5000 to the PC's localhost:5000 over the USB cable — bypassing WiFi entirely for
  // this connection. Re-run `adb reverse tcp:5000 tcp:5000` after every reconnect/reboot (it
  // doesn't persist), or switch this back to the LAN IP once AP isolation is turned off on the
  // router.
  static String? customLanIp = 'localhost';

  /// Build-time address of the API, for a hosted server, e.g.
  /// `flutter build apk --dart-define=API_BASE_URL=https://api.example.com/api/v1`. When set it wins over everything
  /// below; when empty the development addresses below are used.
  static const String _definedBaseUrl = String.fromEnvironment('API_BASE_URL');


  /// Dynamically computes the appropriate API base URL based on execution platform
  static String get baseUrl {
    if (_definedBaseUrl.isNotEmpty) return _definedBaseUrl;
    if (customLanIp != null && customLanIp!.isNotEmpty) {
      return 'http://$customLanIp:$port/api/$apiVersion';
    }

    if (kIsWeb) {
      return 'http://localhost:$port/api/$apiVersion';
    }

    if (Platform.isAndroid) {
      // Android Emulator loopback alias
      return 'http://10.0.2.2:$port/api/$apiVersion';
    }

    // Windows Desktop, macOS, iOS simulator
    return 'http://localhost:$port/api/$apiVersion';
  }

  // Network Timeouts
  static const Duration connectTimeout = Duration(seconds: 5);
  static const Duration receiveTimeout = Duration(seconds: 15);
  static const Duration sendTimeout = Duration(seconds: 10);

  // Headers
  static const Map<String, String> defaultHeaders = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
}
