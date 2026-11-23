import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_tourism_ai_app/core/services/fare_calculator.dart';

/// The same cases the API's Jest test runs (biliroute-api/src/__tests__/fareCalculator.test.js).
void main() {
  final cases = jsonDecode(File('../test/fixtures/fare_cases.json').readAsStringSync()) as Map<String, dynamic>;

  group('fare calculator (shared fixture)', () {
    for (final c in (cases['rides'] as List).cast<Map<String, dynamic>>()) {
      test('ride: ${c['name']}', () {
        final ride = c['ride'] as Map<String, dynamic>;
        final rule = ride['rule'] as Map<String, dynamic>?;
        final line = FareCalculator.priceRide(
          mode: ride['mode'] as String,
          rule: rule == null ? null : FareRuleInput.fromJson(rule),
          estimate: (ride['estimate'] as num?)?.toDouble(),
          passengers: c['passengers'] as int,
          basis: c['basis'] as String,
        );
        final e = c['expect'] as Map<String, dynamic>;
        expect(line.kind, e['kind']);
        expect(line.unit, e['unit']);
        expect(line.count, e['count']);
        expect(line.unitAmount, (e['unitAmount'] as num?)?.toDouble());
        expect(line.amount, (e['amount'] as num?)?.toDouble());
        expect(line.negotiable, e['negotiable']);
        expect(line.note, e['note']);
        if (e.containsKey('eachAmount')) expect(line.eachAmount, (e['eachAmount'] as num).toDouble());
      });
    }

    for (final c in (cases['totals'] as List).cast<Map<String, dynamic>>()) {
      test('total: ${c['name']}', () {
        final lines = [
          for (final l in (c['lines'] as List).cast<Map<String, dynamic>>())
            (kind: l['kind'] as String, amount: (l['amount'] as num?)?.toDouble(), mode: l['mode'] as String, negotiable: l['negotiable'] as bool),
        ];
        final t = FareCalculator.totalOf(lines);
        final e = c['expect'] as Map<String, dynamic>;
        expect(t.known, (e['known'] as num).toDouble());
        expect(t.complete, e['complete']);
        expect(t.estimated, e['estimated']);
        expect(t.negotiable, e['negotiable']);
        expect(t.open, (e['open'] as List).cast<String>());
      });
    }
  });
}
