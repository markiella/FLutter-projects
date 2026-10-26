import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../core/services/weather_service.dart';
import '../../../l10n/app_localizations.dart';
import 'section_state_card.dart';

/// Real, live current weather for Biliran (Open-Meteo — free, no API key) shown at the top of
/// "Live Travel Conditions", above the Tourism Office's admin-curated advisories. Deliberately a
/// visually distinct card from the advisories below it: this is raw live weather data, not an
/// official bulletin, and the two shouldn't be mistaken for each other.
class WeatherWidget extends StatefulWidget {
  const WeatherWidget({super.key, this.service});

  /// Injectable for tests; defaults to the real Open-Meteo-backed service.
  final WeatherService? service;

  @override
  State<WeatherWidget> createState() => _WeatherWidgetState();
}

class _WeatherWidgetState extends State<WeatherWidget> {
  late final WeatherService _service = widget.service ?? WeatherService();

  bool _loading = true;
  WeatherSnapshot? _weather;

  // Naval, Biliran — the provincial capital; the same coordinate already used elsewhere in this
  // project as the real-world starting point for "Biliran" in general.
  static const _lat = 11.56055687;
  static const _lng = 124.391533768505;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final w = await _service.getCurrentWeather(latitude: _lat, longitude: _lng);
    if (!mounted) return;
    setState(() { _weather = w; _loading = false; });
  }

  IconData _iconFor(int code) {
    if (code == 0) return Icons.wb_sunny_rounded;
    if (code <= 2) return Icons.wb_cloudy_rounded;
    if (code == 3) return Icons.cloud_rounded;
    if (code == 45 || code == 48) return Icons.foggy;
    if (code >= 51 && code <= 65) return Icons.water_drop_rounded;
    if (code >= 80 && code <= 82) return Icons.beach_access_rounded;
    if (code >= 95) return Icons.thunderstorm_rounded;
    return Icons.cloud_queue_rounded;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    if (_loading) {
      return SectionStateCard(message: l10n.loading, isLoading: true);
    }
    final w = _weather;
    if (w == null) {
      return SectionStateCard(isError: true, message: l10n.serverUnreachable, onRetry: _load);
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
      child: Container(
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: isDark
                ? [const Color(0xFF0C4A6E), const Color(0xFF075985)]
                : [const Color(0xFF38BDF8), const Color(0xFF0EA5E9)],
          ),
          borderRadius: BorderRadius.circular(18.r),
        ),
        child: Row(
          children: [
            Icon(_iconFor(w.weatherCode), color: Colors.white, size: 40.sp),
            SizedBox(width: 14.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    children: [
                      Text(
                        '${w.temperatureC.round()}°C',
                        style: TextStyle(fontSize: 22.sp, fontWeight: FontWeight.w800, color: Colors.white),
                      ),
                      SizedBox(width: 8.w),
                      Expanded(
                        child: Text(
                          w.description,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12.5.sp, color: Colors.white.withValues(alpha: 0.92)),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 4.h),
                  Text(
                    'Naval, Biliran',
                    style: TextStyle(fontSize: 11.sp, color: Colors.white.withValues(alpha: 0.78)),
                  ),
                  SizedBox(height: 8.h),
                  Row(
                    children: [
                      Icon(Icons.water_drop_outlined, size: 13.sp, color: Colors.white.withValues(alpha: 0.85)),
                      SizedBox(width: 4.w),
                      Text('${w.humidityPercent}%',
                          style: TextStyle(fontSize: 11.sp, color: Colors.white.withValues(alpha: 0.92))),
                      SizedBox(width: 14.w),
                      Icon(Icons.air_rounded, size: 13.sp, color: Colors.white.withValues(alpha: 0.85)),
                      SizedBox(width: 4.w),
                      Text('${w.windSpeedKmh.round()} km/h',
                          style: TextStyle(fontSize: 11.sp, color: Colors.white.withValues(alpha: 0.92))),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
