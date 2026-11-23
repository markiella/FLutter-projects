const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const FareRule = require('../models/FareRule');
const NetworkLeg = require('../models/NetworkLeg');
const StartingPoint = require('../models/StartingPoint');
const LegSchedule = require('../models/LegSchedule');
const { resetGraphCache } = require('../services/networkGraph.service');
const { buildJourneys, nextDeparture, parseDepartAt } = require('../services/journey.service');

const app = buildApp();
const point = (coordinates) => ({ type: 'Point', coordinates });
// A straight main road north from Naval's Bus/Van Terminal to Kawayan Terminal (~13 km), Bliss Calumpang on it 2 km up.
const NAVAL = [124.3900, 11.5600];
const BLISS = [124.3900, 11.5780];
const KAWAYAN = [124.3900, 11.6770];
const step = (sequence, fromName, toName, transportMode, durationMinutes, extra = {}) =>
  ({ sequence, fromName, toName, transportMode, durationMinutes, farePHP: 0, fareSource: 'PLACEHOLDER', ...extra });
const route = (originName, dest, steps, label = 'Recommended') => ({
  _id: `${originName}-${steps.length}`, routeId: `${originName}-${steps.length}`, label, originName,
  destinationId: dest._id, destinationName: dest.name, isActive: true, isAvailable: true, routeType: 'Land', steps,
  totalFarePHP: 0, totalDurationMinutes: steps.reduce((s, x) => s + x.durationMinutes, 0), numberOfTransfers: steps.length - 1,
});
// 10:00 AM in Manila, a Monday.
const MONDAY_10AM = Date.parse('2026-11-23T02:00:00Z');

describe('journeys: connecting ride, fares, times, labels', () => {
  let dest;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    resetGraphCache();
    await StartingPoint.create({ name: 'Bus/Van Terminal', municipality: 'Naval', type: 'Main Terminal', geoJson: point(NAVAL) });
    await StartingPoint.create({ name: 'Bliss Calumpang', municipality: 'Naval', type: 'Sub Terminal', geoJson: point(BLISS) });
    await StartingPoint.create({ name: 'Kawayan Terminal', municipality: 'Kawayan', type: 'Main Terminal', geoJson: point(KAWAYAN) });
    await NetworkLeg.create({
      legId: 'M01', kind: 'main', fromName: 'Bus/Van Terminal (Naval)', toName: 'Kawayan Terminal', mode: 'Bus / Van / Multicab',
      fare: { amount: 60, negotiable: false }, travelTime: { minMin: 20, maxMin: 30 }, distanceMeters: 13000,
      geometry: { type: 'LineString', coordinates: [NAVAL, BLISS, KAWAYAN] },
    });
    dest = await createDestination({ name: 'Somewhere Far', location: { municipality: 'Kawayan' } });
  });
  afterEach(async () => { await db.clear(); resetGraphCache(); });

  test('B-43: a route that boards in the town gets a connecting ride from the chosen point; START = steps[0].From', async () => {
    const [j] = await buildJourneys([route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Multicab', 45)])],
      { originName: 'Bliss Calumpang', departAt: MONDAY_10AM });
    expect(j.connecting).toBe(true);
    expect(j.originName).toBe('Bliss Calumpang');
    expect(j.steps[0]).toMatchObject({ fromName: 'Bliss Calumpang', toName: 'Bus/Van Terminal', connecting: true });
    expect(j.steps[0].transportMode).toBe('Tricycle'); // ~2 km inside Naval: the in-town ride (admin parameter, default Tricycle)
    expect(j.steps[1]).toMatchObject({ fromName: 'Naval', fromDisplay: 'Bus/Van Terminal', toDisplay: 'Kawayan Terminal', sequence: 2 });
  });

  test('no connecting ride when the route starts where the tourist is (a town and its main terminal are one place)', async () => {
    const [j] = await buildJourneys([route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Multicab', 45)])], { originName: 'Bus/Van Terminal' });
    expect(j.connecting).toBe(false);
    expect(j.steps).toHaveLength(1);
  });

  test('a FareRule prices the ride for the passengers; without one the road estimate is used, never ₱0', async () => {
    const r = route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Multicab', 45)]);
    const [estimated] = await buildJourneys([r], { originName: 'Naval', passengers: 2 });
    expect(estimated.fare.lines[0]).toMatchObject({ kind: 'estimate', unitAmount: 60, amount: 120 });

    await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 75 });
    const [one] = await buildJourneys([r], { originName: 'Naval', passengers: 1 });
    const [three] = await buildJourneys([r], { originName: 'Naval', passengers: 3 });
    expect(one.fare.lines[0]).toMatchObject({ kind: 'official', unitAmount: 75, count: 1, amount: 75 });
    expect(three.fare.total).toMatchObject({ known: 225, complete: true });
    const [perTrip] = await buildJourneys([r], { originName: 'Naval', passengers: 2, fareBasis: 'per_trip' });
    expect(perTrip.fare.lines[0]).toMatchObject({ amount: 150, note: 'no charter price' });
  });

  test('times: a scheduled boat waits for its next departure; a change of vehicle adds the transfer wait (10 min before a boat)', async () => {
    await LegSchedule.create({ fromName: 'Naval Port', toName: 'Higatangan Port', departureTimes: ['11:00', '12:00'], operatingDays: ['Monday'] });
    const r = route('Naval', dest, [
      step(1, 'Naval', 'Naval Port', 'Multicab', 10),
      step(2, 'Naval Port', 'Higatangan Port (Mabini)', 'Boat', 40),
      step(3, 'Higatangan Port (Mabini)', 'Somewhere Far', 'Habal-habal', 15),
    ]);
    const [j] = await buildJourneys([r], { originName: 'Naval', departAt: MONDAY_10AM });
    const [a, b, c] = j.timeline.steps;
    expect(a).toMatchObject({ depart: '2026-11-23T02:00:00.000Z', arrive: '2026-11-23T02:10:00.000Z', scheduled: false });
    expect(b).toMatchObject({ depart: '2026-11-23T03:00:00.000Z', scheduled: true, waitBeforeMinutes: 50 }); // 11:00 AM
    expect(c).toMatchObject({ depart: '2026-11-23T03:45:00.000Z', scheduled: false, waitBeforeMinutes: 5 });
    expect(j.timeline.totalMinutes).toBe(120);
  });

  test('B-44: labels come from the candidates, not the stored field', async () => {
    await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 75 });
    await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Van', farePerHead: 150 });
    const slowCheap = route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Multicab', 60)], 'Fastest');
    const fastDear = { ...route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Van', 20)], 'Alternative'), _id: 'van', routeId: 'van' };
    const js = await buildJourneys([slowCheap, fastDear], { originName: 'Naval' });
    const byId = Object.fromEntries(js.map((j) => [j.routeId, j]));
    expect(byId.van.labels).toContain('Fastest');
    expect(byId[slowCheap.routeId].labels).toContain('Cheapest');
    expect(byId[slowCheap.routeId].storedLabel).toBe('Fastest'); // ignored for display
    expect(js.filter((j) => j.labels.includes('Recommended'))).toHaveLength(1);
  });

  test('B-43 ranking: a route that really starts at the point beats a similar one that needs a connecting ride', async () => {
    const viaTown = route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Multicab', 40)]);
    const fromPoint = { ...route('Bliss Calumpang', dest, [step(1, 'Bliss Calumpang', 'Kawayan', 'Multicab', 44)]), _id: 'bliss', routeId: 'bliss' };
    const js = await buildJourneys([viaTown, fromPoint], { originName: 'Bliss Calumpang' });
    expect(js[0].routeId).toBe('bliss');
    expect(js[1].connecting).toBe(true);
  });

  test('GET /recommendations/direct returns the journey: connecting ride, fare lines and total, times', async () => {
    await Route.create({ ...route('Naval', dest, [step(1, 'Naval', 'Kawayan', 'Multicab', 45)]), _id: undefined });
    await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 75 });
    const res = await request(app).get('/api/v1/recommendations/direct')
      .query({ originName: 'Bliss Calumpang', destinationId: String(dest._id), passengers: 3, departAt: '08:00' });
    expect(res.status).toBe(200);
    const j = res.body.data[0];
    expect(j.steps[0].fromName).toBe('Bliss Calumpang');
    expect(j.originName).toBe('Bliss Calumpang');
    expect(j.fare.lines[1]).toMatchObject({ from: 'Bus/Van Terminal', to: 'Kawayan Terminal', amount: 225 });
    expect(j.timeline.steps).toHaveLength(2);
    expect(j.label).toBe('Recommended');
  });

  test('departAt: "HH:mm" is today in Manila; a timetable with no trip within a week gives none', () => {
    expect(new Date(parseDepartAt('08:00', MONDAY_10AM)).toISOString()).toBe('2026-11-23T00:00:00.000Z');
    expect(nextDeparture(MONDAY_10AM, { departureTimes: ['09:00'], operatingDays: ['Monday'] })).toBe(Date.parse('2026-11-30T01:00:00Z'));
    expect(nextDeparture(MONDAY_10AM, { departureTimes: ['09:00'], operatingDays: ['Funday'] })).toBeNull();
  });
});
