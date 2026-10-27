import 'dart:io';

import 'package:dio/dio.dart' show FormData, Options;
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/core/network/api_client.dart';
import 'package:mobile_tourism_ai_app/features/auth/models/auth_response.dart';
import 'package:mobile_tourism_ai_app/features/auth/services/auth_api_service.dart';

class _CapturingClient extends ApiClient {
  _CapturingClient(this.reply);
  final dynamic reply;
  String? path;
  dynamic data;

  @override
  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? queryParameters, Options? options}) async {
    this.path = path;
    this.data = data;
    return reply;
  }
}

void main() {
  group('uploading the profile photo', () {
    late File photo;
    setUp(() {
      photo = File('${Directory.systemTemp.path}${Platform.pathSeparator}biliroute_test_photo.png')..writeAsBytesSync([137, 80, 78, 71]);
    });
    tearDown(() {
      if (photo.existsSync()) photo.deleteSync();
    });

    test('sends the file and its kind to the server and returns the address it answers with', () async {
      final client = _CapturingClient({'data': {'url': 'https://res.cloudinary.com/demo/me.png', 'kind': 'cover'}});
      final url = await AuthApiService(apiClient: client).uploadProfileImage(filePath: photo.path, kind: 'cover');

      expect(url, 'https://res.cloudinary.com/demo/me.png');
      expect(client.path, '/uploads/profile-image');
      final form = client.data as FormData;
      expect(form.fields.map((f) => '${f.key}=${f.value}'), ['kind=cover']);
      expect(form.files.single.key, 'image');
      expect(form.files.single.value.contentType.toString(), contains('image/png')); // the server only accepts real images
      expect(form.files.single.value.filename, 'biliroute_test_photo.png');
    });

    test('an answer without an address is an error, not a silent success', () async {
      final client = _CapturingClient({'data': <String, dynamic>{}});
      expect(AuthApiService(apiClient: client).uploadProfileImage(filePath: photo.path, kind: 'avatar'), throwsException);
    });
  });

  group('reading the profile the server sends', () {
    test('the server\'s names (avatarUrl, coverUrl, hometown) are used; an empty text means none', () {
      final r = AuthResponse.fromJson({
        'data': {
          'user': {
            '_id': 'u1', 'fullName': 'Ana', 'role': 'tourist', 'email': 'a@b.c',
            'avatarUrl': 'https://x/a.png', 'coverUrl': '', 'hometown': 'Naval', 'emergencyContact': 'Ben 0917 000 0000', 'bio': '',
          },
        },
      });
      expect(r.profilePic, 'https://x/a.png');
      expect(r.coverPic, isNull);
      expect(r.location, 'Naval');
      expect(r.emergencyContact, 'Ben 0917 000 0000');
      expect(r.bio, isNull);
    });

    test('the older names are still read', () {
      final r = AuthResponse.fromJson({'user': {'_id': 'u1', 'profilePic': 'avatar_3', 'coverPic': 'default_blue', 'location': 'Almeria'}});
      expect(r.profilePic, 'avatar_3');
      expect(r.coverPic, 'default_blue');
      expect(r.location, 'Almeria');
    });
  });
}
