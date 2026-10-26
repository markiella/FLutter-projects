const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const SeaLane = require('../models/SeaLane');
const StartingPoint = require('../models/StartingPoint');
const AuditLog = require('../models/AuditLog');
const { migrateSeaLanes } = require('../scripts/migrateSeaLanes');

const app = buildApp();

const LANE_A = [[124.36, 11.68], [124.33, 11.73], [124.35, 11.78]]; // Test Port → Far Port
const LANE_B = [[124.36, 11.68], [124.30, 11.74], [124.35, 11.78]];
const OLD_LINE = [[124.36, 11.68], [124.35, 11.78]];
const reversed = (c) => [...c].reverse();

let adminToken;
let touristToken;
let island;

function boatStep(fromName, toName, extra = {}) {
  return { sequence: 1, fromName, toName, transportMode: 'Boat', farePHP: 80, durationMinutes: 50, ...extra };
}

async function makeRoute(id, steps, overrides = {}) {
  return Route.create({
    routeId: `lane-${id}`,
    label: 'Alternative',
    originName: 'Kawayan',
    destinationId: island._id,
    destinationName: island.name,
    totalFarePHP: 80,
    totalDurationMinutes: 50,
    numberOfTransfers: 0,
    routeType: 'Sea',
    hasSeaTravel: true,
    steps,
    ...overrides,
  });
}

const stepLine = async (id, index = 0) => {
  const r = await Route.findOne({ routeId: `lane-${id}` }).lean();
  return r.steps[index].customPolyline?.coordinates ?? null;
};

describe('Sea lanes stored once, written onto every route that uses the crossing', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    const admin = await createUser({ role: 'admin', fullName: 'Admin One' });
    adminToken = tokenFor(admin);
    touristToken = tokenFor(await createUser());
    island = await createDestination({ name: 'Far Port', geoJson: { type: 'Point', coordinates: [124.35, 11.78] } });
    await StartingPoint.create({
      name: 'Test Port', municipality: 'Kawayan', type: 'Port',
      geoJson: { type: 'Point', coordinates: [124.36, 11.68] },
    });
  });
  afterEach(async () => {
    await db.clear();
  });

  const put = (body, token = adminToken) =>
    request(app).put('/api/v1/routes/sea-lanes').set('Authorization', `Bearer ${token}`).send(body);

  test('saving a lane writes it onto every route with that boat leg — active or not — and nothing else', async () => {
    await makeRoute('a1', [boatStep('Test Port', 'Far Port', { customPolyline: { type: 'LineString', coordinates: OLD_LINE } })]);
    await makeRoute('a2', [boatStep('Test Port', 'Far Port')]);
    await makeRoute('inactive', [boatStep('Test Port', 'Far Port')], { isActive: false });
    await makeRoute('land', [{ sequence: 1, fromName: 'Test Port', toName: 'Far Port', transportMode: 'Multicab', farePHP: 20, durationMinutes: 10 }]);
    await makeRoute('other', [boatStep('Naval Port', 'Far Port')]);

    const res = await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });
    expect(res.status).toBe(200);
    expect(res.body.data.routesUpdated).toBe(3);

    expect(await stepLine('a1')).toEqual(LANE_A);
    expect(await stepLine('a2')).toEqual(LANE_A);
    expect(await stepLine('inactive')).toEqual(LANE_A);
    expect(await stepLine('land')).toBeNull(); // same names but not a boat step
    expect(await stepLine('other')).toBeNull(); // different crossing
    expect(await SeaLane.countDocuments()).toBe(1);
  });

  test('the opposite direction follows the lane reversed; mirrorReverse also stores it as its own lane', async () => {
    await makeRoute('there', [boatStep('Test Port', 'Far Port')]);
    await makeRoute('back', [boatStep('Far Port', 'Test Port')]);

    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });
    expect(await stepLine('back')).toEqual(reversed(LANE_A));
    expect(await SeaLane.countDocuments()).toBe(1); // derived on the steps, no document of its own

    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_B, mirrorReverse: true });
    expect(await stepLine('back')).toEqual(reversed(LANE_B));
    expect(await SeaLane.countDocuments()).toBe(2);

    // Once the opposite direction has its own lane, saving this one no longer overwrites it.
    await put({ fromName: 'Far Port', toName: 'Test Port', coordinates: LANE_A });
    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_B });
    expect(await stepLine('back')).toEqual(LANE_A);
    expect(await stepLine('there')).toEqual(LANE_B);
  });

  test('null deletes the lane and clears the copies', async () => {
    await makeRoute('a1', [boatStep('Test Port', 'Far Port')]);
    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });
    const res = await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: null });
    expect(res.status).toBe(200);
    expect(await SeaLane.countDocuments()).toBe(0);
    expect(await stepLine('a1')).toBeNull();

    const none = await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: null });
    expect(none.status).toBe(404);
  });

  test('invalid input is rejected and nothing is written', async () => {
    await makeRoute('a1', [boatStep('Test Port', 'Far Port')]);
    for (const coordinates of [[[124.3, 11.6]], [[999, 11.6], [124.3, 11.6]], 'nope', undefined, [[124.3], [124.4, 11.7]]]) {
      const res = await put({ fromName: 'Test Port', toName: 'Far Port', coordinates });
      expect(res.status).toBe(400);
    }
    expect((await put({ fromName: '', toName: 'Far Port', coordinates: LANE_A })).status).toBe(400);
    expect(await SeaLane.countDocuments()).toBe(0);
    expect(await stepLine('a1')).toBeNull();
  });

  test('only an admin can read or change lanes', async () => {
    expect((await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A }, touristToken)).status).toBe(403);
    expect((await request(app).put('/api/v1/routes/sea-lanes').send({})).status).toBe(401);
    expect((await request(app).get('/api/v1/routes/sea-lanes').set('Authorization', `Bearer ${touristToken}`)).status).toBe(403);
  });

  test('one audit entry per save, with the number of routes updated', async () => {
    await makeRoute('a1', [boatStep('Test Port', 'Far Port')]);
    await makeRoute('a2', [boatStep('Test Port', 'Far Port')]);
    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });

    const logs = await AuditLog.find({ action: 'modified_sea_lane' }).lean();
    expect(logs).toHaveLength(1);
    expect(logs[0].actorName).toBe('Admin One');
    expect(logs[0].newValue.routesUpdated).toBe(2);
    expect(logs[0].newValue.points).toBe(LANE_A.length);
  });

  test('creating or editing a route stamps the stored lane onto its boat steps', async () => {
    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });

    const created = await request(app).post('/api/v1/routes').set('Authorization', `Bearer ${adminToken}`).send({
      routeId: 'lane-new', label: 'Alternative', originName: 'Kawayan',
      destinationId: String(island._id), destinationName: island.name,
      routeType: 'Sea', hasSeaTravel: true,
      steps: [boatStep('Test Port', 'Far Port', { customPolyline: { type: 'LineString', coordinates: OLD_LINE } })],
    });
    expect(created.status).toBe(201);
    expect(await stepLine('new')).toEqual(LANE_A); // the stale line the form sent is replaced

    const edited = await request(app).patch(`/api/v1/routes/${created.body.data._id}`).set('Authorization', `Bearer ${adminToken}`).send({
      steps: [boatStep('Far Port', 'Test Port', { customPolyline: { type: 'LineString', coordinates: OLD_LINE } })],
    });
    expect(edited.status).toBe(200);
    expect(await stepLine('new')).toEqual(reversed(LANE_A)); // opposite direction, reversed

    // A boat step whose crossing has no lane keeps the line it came with.
    const free = await request(app).patch(`/api/v1/routes/${created.body.data._id}`).set('Authorization', `Bearer ${adminToken}`).send({
      steps: [boatStep('Naval Port', 'Far Port', { customPolyline: { type: 'LineString', coordinates: OLD_LINE } })],
    });
    expect(free.status).toBe(200);
    expect(await stepLine('new')).toEqual(OLD_LINE);
  });

  test('GET /routes/sea-lanes lists legs with route counts, the lane in effect and out-of-sync copies', async () => {
    await makeRoute('a1', [boatStep('Test Port', 'Far Port')]);
    await makeRoute('a2', [boatStep('Test Port', 'Far Port')]);
    await makeRoute('inactive', [boatStep('Test Port', 'Far Port')], { isActive: false });
    await put({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });
    // Someone edits a copy directly in the database: it now differs from the lane.
    await Route.updateOne({ routeId: 'lane-a2' }, { $set: { 'steps.0.customPolyline': { type: 'LineString', coordinates: OLD_LINE } } });
    await makeRoute('free', [boatStep('Naval Port', 'Far Port')]);

    const res = await request(app).get('/api/v1/routes/sea-lanes').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const leg = res.body.data.find((l) => l.fromName === 'Test Port');
    expect(leg).toMatchObject({ routes: 3, activeRoutes: 2, hasLane: true, laneIsReversed: false, points: 3, outOfSync: 1 });
    expect(leg.from).toEqual([124.36, 11.68]);
    expect(leg.to).toEqual([124.35, 11.78]);
    expect(leg.coordinates).toEqual(LANE_A);

    const free = res.body.data.find((l) => l.fromName === 'Naval Port');
    expect(free).toMatchObject({ routes: 1, hasLane: false, coordinates: null, outOfSync: 0 });
  });

  test('GET /routes/sea-legs (public) prefers the stored lane over any line on a route step', async () => {
    await makeRoute('a1', [boatStep('Test Port', 'Far Port', { customPolyline: { type: 'LineString', coordinates: OLD_LINE } })]);
    await SeaLane.create({ fromName: 'Test Port', toName: 'Far Port', coordinates: LANE_A });

    const res = await request(app).get('/api/v1/routes/sea-legs');
    expect(res.status).toBe(200);
    expect(res.body.data[0].polyline).toEqual(LANE_A);
  });

  describe('migration', () => {
    test('creates one lane per crossing from the newest active copy and makes every copy identical; safe to re-run', async () => {
      await makeRoute('old', [boatStep('Test Port', 'Far Port', { customPolyline: { type: 'LineString', coordinates: OLD_LINE } })], { isActive: false });
      await makeRoute('new', [boatStep('Test Port', 'Far Port', { customPolyline: { type: 'LineString', coordinates: LANE_A } })]);
      await makeRoute('bare', [boatStep('Test Port', 'Far Port')]);
      await makeRoute('back', [boatStep('Far Port', 'Test Port', { customPolyline: { type: 'LineString', coordinates: LANE_B } })]);

      const dry = await migrateSeaLanes({ dryRun: true });
      expect(dry.lanesToCreate).toHaveLength(2);
      expect(await SeaLane.countDocuments()).toBe(0); // a dry run writes nothing

      const backup = require('path').join(require('os').tmpdir(), `sea-lane-test-${Date.now()}.json`);
      const done = await migrateSeaLanes({ backupPath: backup });
      expect(done.backupPath).toBe(backup);
      expect(JSON.parse(require('fs').readFileSync(backup, 'utf8')).length).toBeGreaterThan(0);
      require('fs').unlinkSync(backup);

      expect(await SeaLane.countDocuments()).toBe(2);
      expect(await stepLine('old')).toEqual(LANE_A);
      expect(await stepLine('new')).toEqual(LANE_A);
      expect(await stepLine('bare')).toEqual(LANE_A);
      expect(await stepLine('back')).toEqual(LANE_B); // its own lane, not overwritten by the other direction

      const again = await migrateSeaLanes({});
      expect(again.lanesToCreate).toHaveLength(0);
      expect(again.stepsToRewrite).toBe(0);
      expect(await SeaLane.countDocuments()).toBe(2);
    });
  });
});
