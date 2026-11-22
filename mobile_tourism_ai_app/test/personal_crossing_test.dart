import 'package:flutter_test/flutter_test.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show LatLng;
import 'package:mobile_tourism_ai_app/core/services/directions_service.dart';
import 'package:mobile_tourism_ai_app/core/services/route_path_builder.dart';
import 'package:mobile_tourism_ai_app/features/routes/services/route_api_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Roads extends DirectionsService {
  final asked = <List<LatLng>>[];

  @override
  Future<List<LatLng>?> getDrivingRoute({required LatLng origin, required LatLng destination}) async {
    asked.add([origin, destination]);
    // A bent road, so it is told apart from a straight line.
    return [origin, LatLng(origin.latitude, destination.longitude), destination];
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('Personal transport to an island drives to the port first, then crosses the sea (no straight line from the tourist)', () async {
    final roads = _Roads();
    const naval = LatLng(11.5612, 124.3946);
    const port = LatLng(11.5880, 124.3900);
    const mabini = LatLng(11.7000, 124.3900);
    const island = LatLng(11.7050, 124.3910);
    final builder = RoutePathBuilder(directions: roads, startingPoints: const [
      NearestStartingPointResult(name: 'Naval Port', municipality: 'Naval', distanceKm: 0, latitude: 11.5880, longitude: 124.3900),
      NearestStartingPointResult(name: 'Higatangan Port (Mabini)', municipality: 'Culaba', distanceKm: 0, latitude: 11.7000, longitude: 124.3900),
    ]);

    final plan = await builder.buildPersonalCrossing(
      start: naval,
      crossing: [(from: 'Naval Port', to: 'Higatangan Port (Mabini)')],
      destinationName: 'Higatangan Island',
      destinationPosition: island,
    );

    expect(plan, isNotNull);
    expect(roads.asked.first, [naval, port]); // the car is routed to the pier, on the street router
    expect(roads.asked.last, [mabini, island]); // and from the landing port to the pin by road, not more sea
    expect(plan!.segs.first.isSea, isFalse); // the first stretch is the road
    expect(plan.segs.any((s) => s.isSea), isTrue); // then the sea
    expect(plan.points.length, greaterThan(3)); // not a two-point line
    expect(plan.points.contains(port), isTrue); // and it lands on the port before the sea starts
    expect(plan.points.contains(mabini), isTrue);
    expect(plan.points.last, island);
    expect(plan.departurePort, 'Naval Port'); // the boarding message names the port, never "null" (B-39)
  });

  test('a port that is not on the map gives no plan, so the caller falls back instead of guessing', () async {
    final plan = await RoutePathBuilder(directions: _Roads(), startingPoints: const []).buildPersonalCrossing(
      start: const LatLng(11.56, 124.39),
      crossing: [(from: 'Nowhere Port', to: 'Higatangan Port (Mabini)')],
      destinationName: 'Higatangan Island',
      destinationPosition: const LatLng(11.7, 124.39),
    );
    expect(plan, isNull);
  });
}
