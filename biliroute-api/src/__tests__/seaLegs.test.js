const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');

const app = buildApp();

function makeRoute(destination, steps) {
  const n = Date.now() + Math.floor(Math.random() * 100000);
  return {
    routeId: `sealeg-${n}`,
    label: 'Alternative',
    originName: 'Kawayan',
    destinationId: destination._id,
    destinationName: destination.name,
    totalFarePHP: 100,
    totalDurationMinutes: 60,
    numberOfTransfers: steps.length - 1,
    routeType: 'Sea',
    hasSeaTravel: true,
    steps,
  };
}

describe('GET /routes/sea-legs (sea part of the network overview)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('lists each boat leg once, with both ends resolved and the traced lane when one exists', async () => {
    const island = await createDestination({ name: 'Test Island', geoJson: { type: 'Point', coordinates: [124.26, 11.77] } });
    await StartingPoint.create({
      name: 'Test Port', municipality: 'Kawayan', type: 'Port',
      geoJson: { type: 'Point', coordinates: [124.36, 11.68] },
    });
    // An inactive starting point is still a valid leg end.
    await StartingPoint.create({
      name: 'Old Port', municipality: 'Kawayan', type: 'Port', status: 'inactive',
      geoJson: { type: 'Point', coordinates: [124.30, 11.70] },
    });
    const lane = [[124.36, 11.68], [124.31, 11.73], [124.26, 11.77]];
    await Route.create(makeRoute(island, [
      { sequence: 1, fromName: 'Kawayan', toName: 'Test Port', transportMode: 'Multicab', farePHP: 20, durationMinutes: 10 },
      { sequence: 2, fromName: 'Test Port', toName: 'Test Island', transportMode: 'Boat', farePHP: 80, durationMinutes: 50 },
    ]));
    await Route.create(makeRoute(island, [
      { sequence: 1, fromName: 'Test Port', toName: 'Test Island', transportMode: 'Boat', farePHP: 80, durationMinutes: 50, customPolyline: { type: 'LineString', coordinates: lane } },
    ]));
    await Route.create(makeRoute(island, [
      { sequence: 1, fromName: 'Old Port', toName: 'Test Island', transportMode: 'Boat Charter', farePHP: 500, durationMinutes: 40 },
    ]));
    // A lane traced on an inactive route, the other way round, still draws the active leg.
    const oldLane = [[124.26, 11.77], [124.28, 11.74], [124.30, 11.70]];
    await Route.create({
      ...makeRoute(island, [
        { sequence: 1, fromName: 'Test Island', toName: 'Old Port', transportMode: 'Boat', farePHP: 80, durationMinutes: 50, customPolyline: { type: 'LineString', coordinates: oldLane } },
      ]),
      isActive: false,
    });
    // A leg whose end has no known position is left out rather than drawn somewhere invented.
    await Route.create(makeRoute(island, [
      { sequence: 1, fromName: 'Nowhere Pier', toName: 'Test Island', transportMode: 'Boat', farePHP: 80, durationMinutes: 50 },
    ]));

    const res = await request(app).get('/api/v1/routes/sea-legs');
    expect(res.status).toBe(200);
    const byFrom = Object.fromEntries(res.body.data.map((l) => [l.fromName, l]));
    expect(Object.keys(byFrom).sort()).toEqual(['Old Port', 'Test Port']);

    expect(byFrom['Test Port'].routeCount).toBe(2);
    expect(byFrom['Test Port'].from).toEqual([124.36, 11.68]);
    expect(byFrom['Test Port'].to).toEqual([124.26, 11.77]);
    expect(byFrom['Test Port'].polyline).toEqual(lane);

    expect(byFrom['Old Port'].polyline).toEqual([...oldLane].reverse());
    expect(byFrom['Old Port'].transportMode).toBe('Boat Charter');
    expect(byFrom['Old Port'].routeCount).toBe(1); // the inactive route is not counted
  });
});
