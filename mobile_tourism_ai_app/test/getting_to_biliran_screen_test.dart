import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/features/support/models/support_models.dart';
import 'package:mobile_tourism_ai_app/l10n/app_localizations.dart';
import 'package:mobile_tourism_ai_app/features/support/repositories/support_repository.dart';
import 'package:mobile_tourism_ai_app/features/support/screens/getting_to_biliran_screen.dart';

Widget _wrap(Widget child) => ScreenUtilInit(
      designSize: const Size(390, 844),
      builder: (_, __) => MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: child,
      ),
    );

void main() {
  final tacloban = TravelGateway.fromJson({
    '_id': 'g1',
    'name': 'From Tacloban (Leyte)',
    'totalTimeText': '~3 h',
    'fareRangeText': '₱200–₱250',
    'steps': [
      {'mode': 'Van', 'fromName': 'Tacloban', 'toName': 'Naval Bus/Van Terminal', 'durationText': '~3 h', 'fareText': '₱200'},
    ],
    'arrivalStartingPoint': 'Bus/Van Terminal',
    'tips': ['Leave before noon'],
    'updatedAt': '2026-10-26T00:00:00.000Z',
  });

  testWidgets('shows each published guide with its steps, tips and a button to plan from the arrival point', (tester) async {
    await tester.pumpWidget(_wrap(GettingToBiliranScreen(loader: () async => Loaded([tacloban]))));
    await tester.pumpAndSettle();
    expect(find.text('From Tacloban (Leyte)'), findsOneWidget);
    expect(find.text('~3 h · ₱200–₱250'), findsOneWidget);
    expect(find.text('Van: Tacloban → Naval Bus/Van Terminal'), findsOneWidget);
    expect(find.text('Leave before noon'), findsOneWidget);
    expect(find.text('Plan my trip from Bus/Van Terminal'), findsOneWidget);
  });

  testWidgets('says so when nothing is published', (tester) async {
    await tester.pumpWidget(_wrap(GettingToBiliranScreen(loader: () async => const Loaded(<TravelGateway>[]))));
    await tester.pumpAndSettle();
    expect(find.text('The Tourism Office has not published travel guides yet.'), findsOneWidget);
  });

  test('a guide survives the offline copy (toJson → fromJson)', () {
    final copy = TravelGateway.fromJson(tacloban.toJson());
    expect(copy.name, tacloban.name);
    expect(copy.steps.single.toName, 'Naval Bus/Van Terminal');
    expect(copy.tips, ['Leave before noon']);
    expect(copy.arrivalStartingPoint, 'Bus/Van Terminal');
  });
}
