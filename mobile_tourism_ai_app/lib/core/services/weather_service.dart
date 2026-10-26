import 'package:dio/dio.dart';

/// A single point-in-time weather reading from Open-Meteo.
class WeatherSnapshot {
  const WeatherSnapshot({
    required this.temperatureC,
    required this.humidityPercent,
    required this.windSpeedKmh,
    required this.precipitationMm,
    required this.weatherCode,
  });

  final double temperatureC;
  final int humidityPercent;
  final double windSpeedKmh;
  final double precipitationMm;

  /// WMO weather interpretation code (https://open-meteo.com/en/docs — "WMO Weather interpretation codes").
  final int weatherCode;

  /// Short human label for [weatherCode]. Only the subset of codes that actually occur in the
  /// Philippines' tropical climate is named individually; anything else falls back to a generic
  /// label rather than guessing.
  String get description {
    switch (weatherCode) {
      case 0: return 'Clear sky';
      case 1: return 'Mostly clear';
      case 2: return 'Partly cloudy';
      case 3: return 'Overcast';
      case 45: case 48: return 'Foggy';
      case 51: case 53: case 55: return 'Drizzle';
      case 61: case 63: case 65: return 'Rain';
      case 80: case 81: case 82: return 'Rain showers';
      case 95: case 96: case 99: return 'Thunderstorm';
      default: return 'Variable conditions';
    }
  }
}

/// Fetches real, live current-weather data from Open-Meteo (https://open-meteo.com) — free,
/// no API key required, no account needed. A separate, independent service from [ApiClient]:
/// this talks to a different host (Open-Meteo, not the BiliRoute backend) and has its own
/// response shape, so it deliberately doesn't share that client's base URL/auth/error handling.
class WeatherService {
  WeatherService({Dio? dio}) : _dio = dio ?? Dio();
  final Dio _dio;

  static const _baseUrl = 'https://api.open-meteo.com/v1/forecast';

  /// Returns null on any failure (offline, API down, unexpected shape) — the caller shows an
  /// honest "unavailable" state rather than a stale or fabricated reading.
  Future<WeatherSnapshot?> getCurrentWeather({
    required double latitude,
    required double longitude,
  }) async {
    try {
      final response = await _dio.get(
        _baseUrl,
        queryParameters: {
          'latitude': latitude,
          'longitude': longitude,
          'current': 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,precipitation',
          'timezone': 'auto',
        },
        options: Options(sendTimeout: const Duration(seconds: 8), receiveTimeout: const Duration(seconds: 8)),
      );
      final current = response.data is Map ? response.data['current'] as Map? : null;
      if (current == null) return null;
      final temp = (current['temperature_2m'] as num?)?.toDouble();
      final code = (current['weather_code'] as num?)?.toInt();
      if (temp == null || code == null) return null;
      return WeatherSnapshot(
        temperatureC: temp,
        humidityPercent: (current['relative_humidity_2m'] as num?)?.toInt() ?? 0,
        windSpeedKmh: (current['wind_speed_10m'] as num?)?.toDouble() ?? 0,
        precipitationMm: (current['precipitation'] as num?)?.toDouble() ?? 0,
        weatherCode: code,
      );
    } catch (_) {
      return null;
    }
  }
}
