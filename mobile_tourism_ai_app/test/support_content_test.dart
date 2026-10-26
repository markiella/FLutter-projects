import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mobile_tourism_ai_app/core/network/api_exception.dart';
import 'package:mobile_tourism_ai_app/features/support/models/support_models.dart';
import 'package:mobile_tourism_ai_app/features/support/repositories/support_repository.dart';
import 'package:mobile_tourism_ai_app/features/support/services/support_api_service.dart';
import 'package:mobile_tourism_ai_app/features/support/widgets/support_widgets.dart';

/// Fake API whose behaviour each test scripts — no network, no real backend.
class _FakeApi extends SupportApiService {
  _FakeApi({this.contacts, this.error});
  List<EmergencyContactItem>? contacts;
  Object? error;
  int calls = 0;

  @override
  Future<List<EmergencyContactItem>> getEmergencyContacts() async {
    calls++;
    if (error != null) throw error!;
    return contacts ?? [];
  }

  @override
  Future<ContentPageData?> getContentPage(String slug) async {
    if (error != null) throw error!;
    return null; // unpublished
  }
}

const _hotline = EmergencyContactItem(
    id: '1', name: 'National Emergency Hotline', category: 'National Hotline', phone: '911');
const _placeholder = EmergencyContactItem(
    id: '2', name: 'Coast Guard', category: 'Coast Guard', phone: '');

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('EmergencyContactItem', () {
    test('placeholder (empty phone) has no number to call', () {
      expect(_hotline.hasPhone, isTrue);
      expect(_placeholder.hasPhone, isFalse);
    });

    test('dialable strips spacing the admin typed for readability but keeps + # *', () {
      const c = EmergencyContactItem(
          id: 'x', name: 'n', category: 'Other', phone: '+63 (53) 123-4567');
      expect(c.dialable, '+63531234567');
    });
  });

  group('SupportRepository offline behaviour', () {
    test('a successful fetch is saved and served later when offline', () async {
      final online = SupportRepository(api: _FakeApi(contacts: [_hotline, _placeholder]));
      final fresh = await online.emergencyContacts();
      expect(fresh.fromCache, isFalse);
      expect(fresh.data.length, 2);

      final offline = SupportRepository(api: _FakeApi(error: ApiException.networkError()));
      final cached = await offline.emergencyContacts();
      expect(cached.fromCache, isTrue);
      expect(cached.data.first.phone, '911');
      expect(cached.data.last.hasPhone, isFalse);
    });

    test('offline with nothing saved surfaces the connectivity error', () async {
      final repo = SupportRepository(api: _FakeApi(error: ApiException.networkError()));
      expect(repo.emergencyContacts(), throwsA(isA<ApiException>()));
    });

    test('a server error is NOT masked by a stale saved copy', () async {
      await SupportRepository(api: _FakeApi(contacts: [_hotline])).emergencyContacts();
      final broken = SupportRepository(
          api: _FakeApi(error: const ApiException(message: 'boom', statusCode: 500, type: ApiExceptionType.serverError)));
      expect(broken.emergencyContacts(), throwsA(isA<ApiException>()));
    });

    test('an unpublished page is a not-found error, never a cached leftover', () async {
      final repo = SupportRepository(api: _FakeApi());
      expect(
        repo.page('privacy'),
        throwsA(isA<ApiException>().having((e) => e.type, 'type', ApiExceptionType.notFound)),
      );
    });

    test('clearCache removes saved copies', () async {
      await SupportRepository(api: _FakeApi(contacts: [_hotline])).emergencyContacts();
      expect(await SupportRepository.cachedCount(), 1);
      await SupportRepository.clearCache();
      expect(await SupportRepository.cachedCount(), 0);
    });
  });

  group('ContentPageData', () {
    test('parses meta values to strings and reports empty ones as empty', () {
      final p = ContentPageData.fromJson({
        'slug': 'contact',
        'title': 'Contact',
        'body': '',
        'meta': {'email': ' office@example.gov.ph ', 'phone': '', 'n': 5},
      });
      expect(p.metaValue('email'), 'office@example.gov.ph');
      expect(p.metaValue('phone'), isEmpty);
      expect(p.metaValue('missing'), isEmpty);
      expect(p.meta['n'], '5');
    });
  });

  group('RichBody', () {
    testWidgets('renders headings, bullets and paragraphs from the admin text', (tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(390, 844),
        child: const Scaffold(
          body: SingleChildScrollView(
            child: RichBody('# Title\n\nFirst line\nsecond line.\n\n- one\n- two'),
          ),
        ),
        builder: (_, child) => MaterialApp(home: child),
      ));
      await tester.pump();
      expect(find.text('Title'), findsOneWidget);
      expect(find.text('First line second line.'), findsOneWidget); // soft-wrapped lines join
      expect(find.text('one'), findsOneWidget);
      expect(find.text('two'), findsOneWidget);
    });
  });
}
