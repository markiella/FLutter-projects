const path = require('path');
const { priceRide, totalOf } = require('../services/fare.service');

// The same cases are run by the app's Dart test (mobile_tourism_ai_app/test/fare_calculator_test.dart).
const cases = require(path.join(__dirname, '..', '..', '..', 'test', 'fixtures', 'fare_cases.json'));

describe('fare calculator (shared fixture)', () => {
  test.each(cases.rides.map((c) => [c.name, c]))('ride: %s', (_name, c) => {
    const line = priceRide(c.ride, c.passengers, c.basis);
    for (const [key, value] of Object.entries(c.expect)) expect(line[key]).toEqual(value);
  });

  test.each(cases.totals.map((c) => [c.name, c]))('total: %s', (_name, c) => {
    expect(totalOf(c.lines)).toEqual(c.expect);
  });

  test('never prices a ride at ₱0', () => {
    for (const c of cases.rides) {
      const line = priceRide(c.ride, c.passengers, c.basis);
      if (line.kind !== 'walk') expect(line.amount === null || line.amount > 0).toBe(true);
    }
  });
});
