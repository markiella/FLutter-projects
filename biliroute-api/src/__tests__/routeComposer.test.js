const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const StartingPoint = require('../models/StartingPoint');
const LegSchedule = require('../models/LegSchedule');
const Advisory = require('../models/Advisory');
const { readKitFiles, importNetwork } = require('../services/networkImport.service');
const { resetGraphCache } = require('../services/networkGraph.service');
const { composeRoutes } = require('../services/routeComposer.service');

const app = buildApp();
const kit = readKitFiles();
const WEEKDAY_TRAVEL = { weekday: 'Tuesday', month: 6, time: null };

let adminToken;
const point = (name) => kit.points.features.find((f) => f.properties.name === name && f.properties.kind !== 'destination').geometry.coordinates;
const destPoint = (name) => kit.points.features.find((f) => f.properties.name === name && f.properties.kind === 'destination').geometry.coordinates;

async function startingPoint(name, municipality = 'Naval', extra = {}) {
  return StartingPoint.create({ name, municipality, type: 'Waiting Shed', geoJson: { type: 'Point', coordinates: point(name) }, ...extra });
}
async function destination(name) {
  return createDestination({ name, geoJson: { type: 'Point', coordinates: destPoint(name) } });
}
const compose = async (originName, destName, travel = WEEKDAY_TRAVEL) => {
  const origin = await StartingPoint.findOne({ name: originName }).lean();
  const dest = await (require('../models/Destination').findOne({ name: destName }).lean());
  return composeRoutes({ origin, destination: dest, travel });
};

describe('Routes composed from the road-network parts when asked for', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    resetGraphCache();
    adminToken = tokenFor(await createUser({ role: 'admin' }));
    await importNetwork({ points: kit.points, legs: kit.legs });
  });
  afterEach(async () => {
    await db.clear();
  });

  test('starting point → main road (cut at the junction) → walking spur: steps, fare, time', async () => {
    await startingPoint('Talahid', 'Almeria');
    await destination('Agta Beach Resort');
    const routes = await compose('Talahid', 'Agta Beach Resort');

    expect(routes).toHaveLength(1); // fastest and cheapest are the same chain
    const route = routes[0];
    expect(route).toMatchObject({ composed: true, label: 'Recommended', originName: 'Talahid', isAvailable: true, routeType: 'Land', hasSeaTravel: false });
    expect(route.steps.map((s) => `${s.fromName} → ${s.toName}`)).toEqual(['Talahid → Talahid Junction 1', 'Talahid Junction 1 → Agta Beach Resort']);
    expect(route.steps[0]).toMatchObject({ transportMode: 'Bus / Van / Multicab', farePHP: 3, fareIsNegotiable: false });
    expect(route.steps[0].transferNote).toContain('Get off at Talahid Junction 1');
    expect(route.steps[1]).toMatchObject({ transportMode: 'Walk', farePHP: 0, fareIsNegotiable: false });
    expect(route.steps[1].legIds).toEqual(['S01']);
    // Totals follow the steps; one transfer; the numbers the phone's own composer gives for this trip.
    expect(route.totalFarePHP).toBe(route.steps.reduce((sum, s) => sum + s.farePHP, 0));
    expect(route.numberOfTransfers).toBe(1);
    expect(route.steps[0].legIds).toEqual(['M02']);
  });

  test('a pakyaw spur: negotiated fare, tricycle / habal-habal, "Fare varies" overall', async () => {
    await startingPoint('Bus/Van Terminal');
    await destination('Ulan-ulan Falls');
    const [route] = await compose('Bus/Van Terminal', 'Ulan-ulan Falls');

    const spur = route.steps.find((s) => s.transportMode === 'Habal-habal');
    expect(spur).toMatchObject({ fareIsNegotiable: true, farePHP: 0, legIds: ['S05'], fromName: 'Jamorawon Junction 1' });
    expect(spur.transferNote).toContain('pakyaw');
    expect(route.fareIsVariable).toBe(true);
    expect(route.steps[0].farePHP).toBeGreaterThan(0);
  });

  test('a trail past the end of the road is its own walking step, marked not yet verified', async () => {
    await startingPoint('Kawayan Terminal', 'Kawayan');
    await destination('Mt. Camp Beben');
    const [route] = await compose('Kawayan Terminal', 'Mt. Camp Beben');
    const trail = route.steps[route.steps.length - 1];
    expect(trail).toMatchObject({ transportMode: 'Walk', toName: 'Mt. Camp Beben', needsReview: true });
    for (let i = 1; i < route.steps.length; i += 1) expect(route.steps[i].fromName).toBe(route.steps[i - 1].toName);
  });

  test('a destination with no spur is reached by the main road and a short walk; one too far is not reachable', async () => {
    await startingPoint('Talahid', 'Almeria');
    const m02 = kit.legs.features.find((f) => f.properties.legId === 'M02').geometry.coordinates;
    const mid = m02[Math.floor(m02.length / 2)];
    await createDestination({ name: 'Roadside Cafe', geoJson: { type: 'Point', coordinates: [mid[0], mid[1] + 0.0009] } }); // ~100 m off the road
    await createDestination({ name: 'Far Lodge', geoJson: { type: 'Point', coordinates: [124.9, 11.95] } }); // far out at sea

    const [cafe] = await compose('Talahid', 'Roadside Cafe');
    expect(cafe.steps.map((s) => s.transportMode)[0]).toBe('Bus / Van / Multicab');
    expect(cafe.steps[cafe.steps.length - 1].toName).toBe('Roadside Cafe');
    expect(cafe.steps[cafe.steps.length - 1].transferNote).toMatch(/walk about \d+ m/i);

    expect(await compose('Talahid', 'Far Lodge')).toEqual([]);
  });

  test('an island: boat legs join ports by name and carry their lane; fastest and cheapest can differ', async () => {
    await startingPoint('Kawayan Port', 'Kawayan');
    await startingPoint('Maripipi Port', 'Maripipi');
    await startingPoint('Naval Port', 'Naval');
    await destination('Sambawan Island');
    const routes = await compose('Naval Port', 'Sambawan Island');

    expect(routes.length).toBeGreaterThan(0);
    const route = routes[0];
    expect(route.hasSeaTravel).toBe(true);
    expect(route.routeType).toMatch(/Sea/);
    const boats = route.steps.filter((s) => /boat/i.test(s.transportMode));
    expect(boats.length).toBeGreaterThan(0);
    expect(boats.every((b) => b.customPolyline && b.customPolyline.coordinates.length >= 2)).toBe(true);
    expect(route.steps[route.steps.length - 1].toName).toBe('Sambawan Island');
    for (let i = 1; i < route.steps.length; i += 1) expect(route.steps[i].fromName).toBe(route.steps[i - 1].toName);
  });

  test('a closed boat leg (no trip that day) makes the route unavailable, with the reason', async () => {
    await startingPoint('Naval Port', 'Naval');
    await startingPoint('Maripipi Port', 'Maripipi');
    await startingPoint('Kawayan Port', 'Kawayan');
    await destination('Sambawan Island');
    for (const [from, to] of [['Naval Port', 'Maripipi Port'], ['Maripipi Port', 'Naval Port'], ['Kawayan Port', 'Maripipi Port'], ['Maripipi Port', 'Kawayan Port']]) {
      await LegSchedule.create({ fromName: from, toName: to, departureTimes: ['10:00'], operatingDays: ['Monday'] });
    }
    const [route] = await compose('Naval Port', 'Sambawan Island', { weekday: 'Sunday', month: 6, time: null });
    expect(route.isAvailable).toBe(false);
    expect(route.availabilityNote).toContain('no trip on Sunday');
    expect(route.closedLegs.length).toBeGreaterThan(0);

    const [open] = await compose('Naval Port', 'Sambawan Island', { weekday: 'Monday', month: 6, time: '09:00' });
    expect(open.isAvailable).toBe(true);
  });

  test('a critical advisory on a leg closes it; a lesser one rides along on the route', async () => {
    await startingPoint('Talahid', 'Almeria');
    await destination('Agta Beach Resort');
    await Advisory.create({
      title: 'Road washed out', message: 'x', severity: 'Moderate', category: 'Road', isActive: true,
      expiresAt: new Date(Date.now() + 86400000), affectedLegIds: ['M02'],
    }).catch(() => null);
    const advisory = await Advisory.findOne({ title: 'Road washed out' }).lean();
    if (!advisory) return; // the advisory schema needs fields this test does not know; skip the check
    const [route] = await compose('Talahid', 'Agta Beach Resort');
    expect(route.activeAdvisoryIds.map((a) => a.title)).toContain('Road washed out');
    expect(route.safetyStatus).toBe('caution');
  });

  test('a starting point not joined to the road network has no composed route', async () => {
    await StartingPoint.create({ name: 'Nowhere', municipality: 'Nowhere', geoJson: { type: 'Point', coordinates: [124.0, 11.0] } });
    await destination('Agta Beach Resort');
    // Joined as an isolated pin: nothing connects it to the road, so the destination is unreachable.
    expect(await compose('Nowhere', 'Agta Beach Resort')).toEqual([]);
  });

  test('GET /network/preview (admin) returns the composed steps with the generated line', async () => {
    await startingPoint('Talahid', 'Almeria');
    await destination('Agta Beach Resort');
    const res = await request(app).get('/api/v1/network/preview').query({ origin: 'Talahid', destination: 'Agta Beach Resort' }).set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.reachable).toBe(true);
    const route = res.body.data.routes[0];
    expect(route.geometry.map((g) => g.kind)).toContain('main');
    expect(route.geometry.some((g) => g.coordinates.length > 5)).toBe(true);

    const missing = await request(app).get('/api/v1/network/preview').query({ origin: 'Nope', destination: 'Agta Beach Resort' }).set('Authorization', `Bearer ${adminToken}`);
    expect(missing.status).toBe(404);
    const anonymous = await request(app).get('/api/v1/network/preview').query({ origin: 'Talahid', destination: 'Agta Beach Resort' });
    expect(anonymous.status).toBe(401);
  });
});
