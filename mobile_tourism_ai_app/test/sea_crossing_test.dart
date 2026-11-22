import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/features/destinations/services/destination_api_service.dart';

/// Records what the app asks and answers like the server.
class _SeaClient extends ApiClient {
  _SeaClient(this.answer);
  final Map<String, dynamic> answer;
  final asked = <Map<String, dynamic>?>[];

  @override
  Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters, Options? options}) async {
    asked.add(queryParameters);
    return answer;
  }
}

void main() {
  group('sea crossing: a boat only between two different islands', () {
    test('the tourist position is sent when it is known', () async {
      final client = _SeaClient({'needsBoat': false, 'requiresSeaCrossing': false, 'touristIsland': 'Biliran Mainland', 'destinationIsland': 'Biliran Mainland', 'legs': []});
      final info = await DestinationApiService(apiClient: client).getSeaCrossingInfo('agta', latitude: 11.5607, longitude: 124.3915);
      expect(client.asked.single, {'lat': 11.5607, 'lng': 124.3915});
      expect(info.requiresSeaCrossing, isFalse);
      expect(info.touristIsland, 'Biliran Mainland');
    });

    test('no GPS: nothing is sent, so the server never guesses the island', () async {
      final client = _SeaClient({'needsBoat': true, 'touristIsland': null, 'destinationIsland': 'Higatangan', 'legs': []});
      final info = await DestinationApiService(apiClient: client).getSeaCrossingInfo('higatangan');
      expect(client.asked.single, isNull);
      expect(info.requiresSeaCrossing, isTrue);
      expect(info.touristIsland, isNull);
    });

    test('needsBoat decides; an older server that only sends requiresSeaCrossing still works', () {
      expect(SeaCrossingInfo.fromJson({'data': {'needsBoat': false, 'requiresSeaCrossing': true, 'legs': []}}).requiresSeaCrossing, isFalse);
      expect(SeaCrossingInfo.fromJson({'data': {'requiresSeaCrossing': true, 'portName': 'Naval Port', 'legs': []}}).requiresSeaCrossing, isTrue);
    });

    test('the boat legs come through for an island trip', () {
      final info = SeaCrossingInfo.fromJson({
        'data': {
          'needsBoat': true,
          'portName': 'Naval Port',
          'legs': [
            {'fromName': 'Naval Port', 'toName': 'Higatangan Port (Mabini)', 'transportMode': 'Boat', 'farePHP': 200, 'durationMinutes': 40},
          ],
        },
      });
      expect(info.legs.single.toName, 'Higatangan Port (Mabini)');
      expect(info.portName, 'Naval Port');
    });
  });
}
