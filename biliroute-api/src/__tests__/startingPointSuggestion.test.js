const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createDestination, createUser, tokenFor } = require('./helpers/factories');
const StartingPoint = require('../models/StartingPoint');
const Route = require('../models/Route');
const Advisory = require('../models/Advisory');
const LegSchedule = require('../models/LegSchedule');
const AlgorithmParameters = require('../models/AlgorithmParameters');
const { haversineKm } = require('../services/startingPoint.service');

jest.mock('../services/osrm.service', () => ({ tableDistances: jest.fn() }));
const osrm = require('../services/osrm.service');

const app = buildApp();

// Tourist position (Naval). ~0.001° ≈ 110 m.
const HERE = { lat: 11.56, lng: 124.39 };
// 2026-10-26 is a Monday (Manila); 2026-10-25 a Sunday.
const MON_10AM = '2026-10-26T10:00:00+08:00';
const MON_2PM = '2026-10-26T14:00:00+08:00';
const SUN_10AM = '2026-10-25T10:00:00+08:00';

let seq = 0;
async function addPoint(name, dLat, dLng, extra = {}) {
  return StartingPoint.create({
    name,
    municipality: extra.municipality || name,
    type: 'Waiting Shed',
    geoJson: { type: 'Point', coordinates: [HERE.lng + dLng, HERE.lat + dLat] },
    ...extra,
  });
}

async function addRoute(dest, originName, overrides = {}) {
  seq += 1;
  return Route.create({
    routeId: `sp-test-${seq}`,
    label: 'Alternative',
    originName,
    destinationId: dest._id,
    destinationName: dest.name,
    totalFarePHP: 40,
    totalDurationMinutes: 30,
    numberOfTransfers: 1,
    routeType: 'Land',
    steps: [{ sequence: 1, fromName: originName, toName: dest.name, transportMode: 'Multicab', farePHP: 40, durationMinutes: 30 }],
    ...overrides,
  });
}

const seaSteps = (from, mid, to) => [
  { sequence: 1, fromName: from, toName: mid, transportMode: 'Multicab', farePHP: 30, durationMinutes: 15 },
  { sequence: 2, fromName: mid, toName: to, transportMode: 'Boat', farePHP: 120, durationMinutes: 45 },
];

const suggest = (body) => request(app).post('/api/v1/recommendations/starting-point').send(body);

beforeAll(async () => { await db.startStandalone(); });
afterAll(async () => { await db.stop(); });
beforeEach(() => {
  osrm.tableDistances.mockReset();
  // Road distance = straight line × 1.2 (walking server) or × 1.5 (driving server).
  osrm.tableDistances.mockImplementation(async ({ profile, origin, destinations }) =>
    destinations.map((d) => haversineKm([origin.lng, origin.lat], [d.lng, d.lat]) * 1000 * (profile === 'foot' ? 1.2 : 1.5)));
});
afterEach(async () => { await db.clear(); });

describe('Starting-point suggestion — Table 4.10 scenarios', () => {
  test('1. mainland destination near a starting point → nearest reachable point with 4 alternatives', async () => {
    const dest = await createDestination({ category: 'Waterfalls' });
    const names = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
    for (let i = 0; i < names.length; i++) {
      await addPoint(names[i], 0.001 * (i + 1), 0);
      await addRoute(dest, names[i]);
    }
    const res = await suggest({ destinationId: dest._id, ...HERE, accuracy: 10, timestamp: new Date().toISOString() });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('OK');
    expect(res.body.data.suggested.name).toBe('P1');
    expect(res.body.data.alternatives).toHaveLength(4);
    expect(res.body.data.suggested.accessOptions.map((a) => a.mode)).toEqual(['walking', 'sikad-sikad', 'motorcycle']);
    expect(res.body.data.estimateNote).toMatch(/average estimates/);
    expect(res.body.data.flags).toEqual([]);
  });

  test('2. island destination from the mainland → chain shows land and sea legs', async () => {
    const dest = await createDestination();
    await addPoint('Jetty Shed', 0.001, 0);
    await addRoute(dest, 'Jetty Shed', {
      routeType: 'Land + Sea', hasSeaTravel: true, steps: seaSteps('Jetty Shed', 'Naval Port', dest.name),
    });
    const res = await suggest({ destinationId: dest._id, ...HERE, travelDate: MON_10AM });
    expect(res.body.data.status).toBe('OK');
    expect(res.body.data.suggested.route.steps.map((s) => s.transportMode)).toEqual(['Multicab', 'Boat']);
  });

  test('3. nearest starting points have no route → a farther reachable one is suggested', async () => {
    const dest = await createDestination();
    await addPoint('Near No Route', 0.001, 0);
    await addPoint('Far With Route', 0.004, 0);
    await addRoute(dest, 'Far With Route');
    const res = await suggest({ destinationId: dest._id, ...HERE });
    expect(res.body.data.suggested.name).toBe('Far With Route');
  });

  test('4. nearest reachable point beyond T (800 m) → FAR warning and roadside-waiting advice', async () => {
    const dest = await createDestination();
    await addPoint('Distant Terminal', 0.02, 0); // ≈ 2.2 km
    await addRoute(dest, 'Distant Terminal');
    const res = await suggest({ destinationId: dest._id, ...HERE });
    const d = res.body.data;
    expect(d.status).toBe('OK');
    expect(d.flags).toEqual(expect.arrayContaining(['FAR', 'ROADSIDE_WAITING']));
    expect(d.messages[0]).toMatch(/Distant Terminal is 2\.\d km away; motorized access is advised\./);
    expect(d.messages[1]).toMatch(/Biliran Circumferential Road/);
    expect(d.suggested.roadsideTips).toHaveLength(3);
  });

  test("5. one port's sea route closed by advisory → closed leg and reason shown; the other port is suggested", async () => {
    const dest = await createDestination();
    await addPoint('Closed Port', 0.001, 0, { type: 'Port' });
    await addPoint('Open Port', 0.003, 0, { type: 'Port' });
    const closed = await addRoute(dest, 'Closed Port', { routeType: 'Land + Sea', hasSeaTravel: true, steps: seaSteps('Closed Port', 'Closed Port', dest.name) });
    await addRoute(dest, 'Open Port', { routeType: 'Land + Sea', hasSeaTravel: true, steps: seaSteps('Open Port', 'Open Port', dest.name) });
    await Advisory.create({
      title: 'Typhoon signal #2', message: 'Sea trips suspended', category: 'Sea Condition', severity: 'Critical',
      affectedRouteIds: [closed._id], expiresAt: new Date(Date.now() + 86400000),
    });
    const res = await suggest({ destinationId: dest._id, ...HERE });
    const d = res.body.data;
    expect(d.suggested.name).toBe('Open Port');
    expect(d.flags).toContain('LEG_CLOSED');
    expect(d.skippedPoints[0].name).toBe('Closed Port');
    expect(d.skippedPoints[0].details[0]).toMatch(/Typhoon signal #2/);
    expect(d.messages).toContain('A shorter route is closed; an available route is shown instead.');
  });

  test('6. all routes closed by advisory → reason shown; route blocked', async () => {
    const dest = await createDestination();
    await addPoint('Only Port', 0.001, 0, { type: 'Port' });
    const r = await addRoute(dest, 'Only Port');
    await Advisory.create({
      title: 'Landslide', message: 'Road closed', category: 'Road Condition', severity: 'Critical',
      affectedRouteIds: [r._id], expiresAt: new Date(Date.now() + 86400000),
    });
    const res = await suggest({ destinationId: dest._id, ...HERE });
    expect(res.body.data.status).toBe('ROUTE_BLOCKED');
    expect(res.body.data.message).toBe(`All routes to ${dest.name} are currently unavailable.`);
    expect(res.body.data.closedLegs[0].reason).toMatch(/Landslide/);
    expect(res.body.data.suggested).toBeNull();
  });

  test('7. destination with no route records → no supported route notice', async () => {
    const dest = await createDestination();
    await addPoint('Lonely', 0.001, 0);
    const res = await suggest({ destinationId: dest._id, ...HERE });
    expect(res.body.data.status).toBe('NO_SUPPORTED_ROUTE');
    expect(res.body.data.message).toBe(`${dest.name} has no supported public transport route yet.`);
  });

  test('8. GPS unavailable → available starting points listed by name and municipality', async () => {
    const dest = await createDestination();
    await addPoint('Zeta', 0.001, 0, { municipality: 'Naval' });
    await addPoint('Alpha', 0.002, 0, { municipality: 'Naval' });
    await addPoint('No Route', 0.003, 0);
    await addRoute(dest, 'Zeta');
    await addRoute(dest, 'Alpha');
    const res = await suggest({ destinationId: dest._id });
    const d = res.body.data;
    expect(d.status).toBe('NO_POSITION');
    expect(d.message).toMatch(/Location unavailable/);
    expect(d.availablePoints.map((p) => p.name)).toEqual(['Alpha', 'Zeta']);
  });

  test('9. accuracy worse than A (30 m) or fix older than τ (8 s) → refresh prompt; a manual location skips it', async () => {
    const dest = await createDestination();
    await addPoint('P', 0.001, 0);
    await addRoute(dest, 'P');
    const fresh = new Date().toISOString();
    const inaccurate = await suggest({ destinationId: dest._id, ...HERE, accuracy: 55, timestamp: fresh });
    expect(inaccurate.body.data.status).toBe('REFRESH_LOCATION');
    const stale = await suggest({ destinationId: dest._id, ...HERE, accuracy: 5, timestamp: new Date(Date.now() - 20000).toISOString() });
    expect(stale.body.data.status).toBe('REFRESH_LOCATION');
    const manual = await suggest({ destinationId: dest._id, ...HERE, accuracy: 55, timestamp: new Date(Date.now() - 20000).toISOString(), manualLocation: true });
    expect(manual.body.data.status).toBe('OK');
  });

  test('10. phone offline / OSRM fails → candidates in straight-line order, distances marked straight-line', async () => {
    osrm.tableDistances.mockResolvedValue(null);
    const dest = await createDestination();
    for (const [n, dLat] of [['A', 0.001], ['B', 0.002], ['C', 0.003]]) {
      await addPoint(n, dLat, 0);
      await addRoute(dest, n);
    }
    const res = await suggest({ destinationId: dest._id, ...HERE });
    const d = res.body.data;
    expect(d.distanceBasis).toBe('straight-line');
    expect(d.suggested.name).toBe('A');
    expect(d.suggested.distanceBasis).toBe('straight-line');
    expect(d.alternatives.map((p) => p.name)).toEqual(['B', 'C']);
    expect(d.suggested.accessOptions.every((a) => a.distanceBasis === 'straight-line')).toBe(true);
  });

  test('11. off-road destination → last leg is a tricycle / habal-habal hired through pakyaw (negotiated fare)', async () => {
    const dest = await createDestination({ category: 'Waterfalls' });
    await addPoint('Junction Shed', 0.001, 0);
    await addRoute(dest, 'Junction Shed', {
      totalFarePHP: 30,
      steps: [
        { sequence: 1, fromName: 'Junction Shed', toName: 'Lo-ok Junction', transportMode: 'Multicab', farePHP: 30, durationMinutes: 10, fareIsNegotiable: false },
        { sequence: 2, fromName: 'Lo-ok Junction', toName: dest.name, transportMode: 'Habal-habal', farePHP: 0, durationMinutes: 8, fareIsNegotiable: true },
      ],
    });
    const res = await suggest({ destinationId: dest._id, ...HERE });
    const steps = res.body.data.suggested.route.steps;
    expect(steps[steps.length - 1].transportMode).toBe('Habal-habal');
    expect(steps[steps.length - 1].fareIsNegotiable).toBe(true);
    expect(res.body.data.suggested.route.fareIsVariable).toBe(true);
  });

  test('12. island destination outside the boat schedule → sea leg closed with the reason; open again inside the schedule', async () => {
    const dest = await createDestination();
    await addPoint('Naval Port', 0.001, 0, { type: 'Port' });
    await addRoute(dest, 'Naval Port', {
      routeType: 'Sea', hasSeaTravel: true,
      steps: [{ sequence: 1, fromName: 'Naval Port', toName: 'Higatangan Port (Mabini)', transportMode: 'Boat', farePHP: 120, durationMinutes: 45 }],
    });
    await LegSchedule.create({ fromName: 'Naval Port', toName: 'Higatangan Port', departureTimes: ['11:00', '12:00'] });

    const late = await suggest({ destinationId: dest._id, ...HERE, travelDate: MON_2PM });
    expect(late.body.data.status).toBe('ROUTE_BLOCKED');
    expect(late.body.data.closedLegs[0]).toEqual({ from: 'Naval Port', to: 'Higatangan Port (Mabini)', reason: 'the last trip leaves at 12:00' });
    expect(late.body.data.details[0]).toBe('Naval Port → Higatangan Port (Mabini): the last trip leaves at 12:00.');

    const onTime = await suggest({ destinationId: dest._id, ...HERE, travelDate: MON_10AM });
    expect(onTime.body.data.status).toBe('OK');
  });

  test('a leg with no schedule record (charter / on request) is always open', async () => {
    const dest = await createDestination();
    await addPoint('Kawayan Port', 0.001, 0, { type: 'Port' });
    await addRoute(dest, 'Kawayan Port', {
      routeType: 'Sea', hasSeaTravel: true,
      steps: [{ sequence: 1, fromName: 'Kawayan Port', toName: 'Sambawan Island', transportMode: 'Boat Charter', farePHP: 500, durationMinutes: 30 }],
    });
    const res = await suggest({ destinationId: dest._id, ...HERE, travelDate: MON_2PM });
    expect(res.body.data.status).toBe('OK');
  });

  test('a day with no trip (Sunday) closes a scheduled leg', async () => {
    const dest = await createDestination();
    await addPoint('Naval Port', 0.001, 0, { type: 'Port' });
    await addRoute(dest, 'Naval Port', {
      routeType: 'Sea', hasSeaTravel: true,
      steps: [{ sequence: 1, fromName: 'Naval Port', toName: 'Maripipi Port', transportMode: 'Boat', farePHP: 80, durationMinutes: 120 }],
    });
    await LegSchedule.create({
      fromName: 'Naval Port', toName: 'Maripipi Port', departureTimes: ['10:00'],
      operatingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    });
    const res = await suggest({ destinationId: dest._id, ...HERE, travelDate: SUN_10AM });
    expect(res.body.data.status).toBe('ROUTE_BLOCKED');
    expect(res.body.data.closedLegs[0].reason).toBe('no trip on Sunday');
  });

  test('missing destinationId is a 400, not a status', async () => {
    const res = await suggest({ ...HERE });
    expect(res.status).toBe(400);
  });
});

describe('Algorithm parameters', () => {
  test('public parameters default to the paper values (Tables 4.6 and 4.7)', async () => {
    const res = await request(app).get('/api/v1/recommendations/parameters');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ farThresholdM: 800, walkingRangeM: 800, candidateCount: 5, maxAccuracyM: 30, maxFixAgeSeconds: 8 });
    expect(res.body.data.speeds).toMatchObject({ bus: 45, van: 55, multicab: 30, tricycle: 25, habalHabal: 40, walking: 4.8, sikadSikad: 10, motorcycle: 40 });
    // The app calls the routing servers itself, so their addresses are public; the timeout and anything else are not.
    expect(res.body.data.osrm).toEqual({
      walkingBaseUrl: expect.any(String), walkingProfile: 'foot', drivingBaseUrl: expect.any(String), drivingProfile: 'driving',
    });
  });

  test('the roadside advice, its tips and the estimate note are editable by an admin and reach the tourist', async () => {
    const admin = await createUser({ role: 'admin' });
    const dest = await createDestination();
    await addPoint('Distant Terminal', 0.02, 0);
    await addRoute(dest, 'Distant Terminal');

    const before = (await suggest({ destinationId: dest._id, ...HERE })).body.data;
    expect(before.estimateNote).toMatch(/average estimates/);
    expect(before.suggested.roadsideTips).toHaveLength(3);

    const patch = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ roadsideMessage: 'Wait at the highway.', roadsideTips: ['Stay visible.', 'Stay safe.'], estimateNote: 'Prices change.' });
    expect(patch.status).toBe(200);

    const after = (await suggest({ destinationId: dest._id, ...HERE })).body.data;
    expect(after.messages).toContain('Wait at the highway.');
    expect(after.suggested.roadsideTips).toEqual(['Stay visible.', 'Stay safe.']);
    expect(after.estimateNote).toBe('Prices change.');
    expect((await request(app).get('/api/v1/recommendations/parameters')).body.data.roadsideTips).toEqual(['Stay visible.', 'Stay safe.']);

    for (const bad of [{ roadsideMessage: '   ' }, { roadsideTips: 'nope' }, { estimateNote: 'x'.repeat(501) }]) {
      const res = await request(app).patch('/api/v1/admin/algorithm-parameters').set('Authorization', `Bearer ${tokenFor(admin)}`).send(bad);
      expect(res.status).toBe(400);
    }
  });

  test('the nearest-candidates list and the nearest-point cut-off follow k and the Map radius, not fixed numbers', async () => {
    const { findNearestCandidates, findNearestStartingPoint } = require('../services/startingPoint.service');
    const admin = await createUser({ role: 'admin' });
    for (let i = 1; i <= 6; i++) await addPoint(`N${i}`, 0.001 * i, 0);
    expect(await findNearestCandidates(HERE.lat, HERE.lng)).toHaveLength(5);
    await request(app).patch('/api/v1/admin/algorithm-parameters').set('Authorization', `Bearer ${tokenFor(admin)}`).send({ candidateCount: 3, mapStopRadiusM: 50 });
    expect(await findNearestCandidates(HERE.lat, HERE.lng)).toHaveLength(3);
    expect(await findNearestStartingPoint(HERE.lat, HERE.lng)).toBeNull(); // nothing within 50 m
  });

  test('an admin can change a parameter and the algorithm uses it without a code change', async () => {
    const admin = await createUser({ role: 'admin' });
    const dest = await createDestination();
    await addPoint('Mid Point', 0.01, 0); // ≈ 1.1 km — beyond the default 800 m
    await addRoute(dest, 'Mid Point');

    const before = await suggest({ destinationId: dest._id, ...HERE });
    expect(before.body.data.flags).toContain('FAR');

    const patch = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ farThresholdM: 2000, speeds: { walking: 5 } });
    expect(patch.status).toBe(200);
    expect(patch.body.data.farThresholdM).toBe(2000);

    const after = await suggest({ destinationId: dest._id, ...HERE });
    expect(after.body.data.flags).not.toContain('FAR');
    expect((await AlgorithmParameters.findOne({ key: 'default' })).speeds.walking).toBe(5);
  });

  test('the roadside-waiting numbers have the defaults, are editable by an admin, and are public', async () => {
    const admin = await createUser({ role: 'admin' });
    const before = await request(app).get('/api/v1/recommendations/parameters');
    expect(before.body.data).toMatchObject({ roadsidePlaceM: 150, roadsideDetourM: 500, maxRoadOffsetM: 1500 });

    const patch = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ roadsidePlaceM: 100, roadsideDetourM: 800, maxRoadOffsetM: 1200 });
    expect(patch.status).toBe(200);

    const after = await request(app).get('/api/v1/recommendations/parameters');
    expect(after.body.data).toMatchObject({ roadsidePlaceM: 100, roadsideDetourM: 800, maxRoadOffsetM: 1200 });

    const bad = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ roadsideDetourM: 0 });
    expect(bad.status).toBe(400);
  });

  test('the Map starting-point radius defaults to 3 km, is editable by an admin, and is public (for the app)', async () => {
    const admin = await createUser({ role: 'admin' });
    expect((await request(app).get('/api/v1/recommendations/parameters')).body.data.mapStopRadiusM).toBe(3000);
    const patch = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ mapStopRadiusM: 1500 });
    expect(patch.status).toBe(200);
    expect((await request(app).get('/api/v1/recommendations/parameters')).body.data.mapStopRadiusM).toBe(1500);
    const bad = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ mapStopRadiusM: -5 });
    expect(bad.status).toBe(400);
  });

  test('rejects non-positive values and non-admins', async () => {
    const admin = await createUser({ role: 'admin' });
    const tourist = await createUser();
    const bad = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ maxAccuracyM: -5 });
    expect(bad.status).toBe(400);
    const forbidden = await request(app)
      .patch('/api/v1/admin/algorithm-parameters')
      .set('Authorization', `Bearer ${tokenFor(tourist)}`)
      .send({ maxAccuracyM: 40 });
    expect(forbidden.status).toBe(403);
  });
});
