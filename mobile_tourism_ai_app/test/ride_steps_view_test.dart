import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/data/transport/journey.dart';
import 'package:mobile_tourism_ai_app/data/transport/route_option.dart';
import 'package:mobile_tourism_ai_app/widgets/ride_steps_view.dart';

/// Real API answers (GET /recommendations/direct), saved in test/fixtures:
///  - Bliss Calumpang → Sambawan Island, 3 passengers, per head, 8:00 AM: a connecting ride, then 5 rides;
///  - Bus/Van Terminal → Agta Beach Resort, 1 passenger: a road ride (estimate) and a walk.
RouteOption fixture(String name) {
  final json = jsonDecode(File('test/fixtures/journey_$name.json').readAsStringSync()) as Map<String, dynamic>;
  return RouteOption.fromJson((json['data'] as List).first as Map<String, dynamic>);
}

Future<void> pump(WidgetTester tester, Journey journey, String destination) async {
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(body: SingleChildScrollView(child: RideStepsView(journey: journey, destinationName: destination))),
  ));
}

List<String> allText(WidgetTester tester) => [
      for (final t in tester.widgetList<Text>(find.byType(Text))) t.data ?? t.textSpan?.toPlainText() ?? '',
    ];

void main() {
  testWidgets('Sambawan: START is the chosen point and step 1 boards there; From/To on every ride; no null, Free or ₱0',
      (tester) async {
    final route = fixture('sambawan');
    final journey = route.journey!;
    await pump(tester, journey, 'Sambawan Island');

    expect(journey.steps.first.from, 'Bliss Calumpang');
    expect(journey.steps.first.to, 'Bus/Van Terminal');
    expect(find.text('START  Bliss Calumpang'), findsOneWidget);
    expect(find.textContaining('Bliss Calumpang → Sambawan Island · 6 rides'), findsOneWidget);
    for (final s in journey.steps) {
      expect(find.byKey(Key('ride-step-${s.sequence}')), findsOneWidget);
    }
    expect(find.text('From'), findsNWidgets(journey.steps.length));
    expect(find.text('To'), findsNWidgets(journey.steps.length));
    expect(find.textContaining('Kawayan Terminal'), findsWidgets); // the town shown as its terminal
    expect(find.text('Wait ~10 min'), findsWidgets); // before each boat

    final text = allText(tester).join('\n');
    expect(text, isNot(contains('null')));
    expect(text, isNot(contains('Free')));
    expect(text, isNot(matches(RegExp(r'₱0(\.00)?(?!\d)'))));
    expect(text, contains('₱55.00 × 3 = ₱165.00'));
    expect(text, contains('Total: ₱780.00 + Tricycle (negotiable)'));
  });

  testWidgets('Agta: an estimated road ride and a walk; the estimate is marked, the walk has no fare', (tester) async {
    final journey = fixture('agta').journey!;
    await pump(tester, journey, 'Agta Beach Resort');
    expect(find.text('From'), findsNWidgets(journey.steps.length));
    expect(find.text('To'), findsNWidgets(journey.steps.length));
    final text = allText(tester).join('\n');
    expect(text, contains('(est.)'));
    expect(text, contains('Walk · no fare'));
    expect(text, isNot(contains('null')));
    expect(text, isNot(contains('Free')));
    expect(text, isNot(matches(RegExp(r'₱0(\.00)?(?!\d)'))));
  });

  test('a route without the server\'s journey (offline) still prices on the phone, never "Free"', () {
    final json = jsonDecode(File('test/fixtures/journey_agta.json').readAsStringSync()) as Map<String, dynamic>;
    final raw = Map<String, dynamic>.from((json['data'] as List).first as Map)..remove('fare')..remove('timeline');
    final route = RouteOption.fromJson(raw);
    expect(route.journey, isNull);
    expect(route.totalFareLabel, isNot(contains('Free')));
    expect(route.journeyFor().steps, hasLength(route.segments.length));
  });
}
