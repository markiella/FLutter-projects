const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const NetworkSettings = require('../models/NetworkSettings');
const AuditLog = require('../models/AuditLog');
const StartingPoint = require('../models/StartingPoint');
const { readKitFiles, parseFare, parseTravelTime } = require('../services/networkImport.service');
const { distanceMeters, nearestOnLines } = require('../services/networkGeometry');
const { validateNetwork } = require('../services/networkValidation.service');

const app = buildApp();
const kit = readKitFiles();

let adminToken;
let touristToken;
const auth = (token = adminToken) => ({ Authorization: `Bearer ${token}` });
const api = {
  get: (url, token) => request(app).get(`/api/v1/network${url}`).set(auth(token)),
  post: (url, body, token) => request(app).post(`/api/v1/network${url}`).set(auth(token)).send(body),
  patch: (url, body, token) => request(app).patch(`/api/v1/network${url}`).set(auth(token)).send(body),
  del: (url, token) => request(app).delete(`/api/v1/network${url}`).set(auth(token)),
};

const NEW_LEG = {
  legId: 'S90',
  kind: 'spur',
  fromName: 'Talahid Junction 1',
  toName: 'Test Cove',
  mode: 'Walking',
  modes: ['WALKING'],
  geometry: { coordinates: [[124.3623, 11.6395], [124.3630, 11.6400], [124.3640, 11.6410]] },
  fare: { amount: 0, negotiable: false },
  travelTime: { minMin: 2, maxMin: 3 },
  constraint: 'C1',
};

describe('Road network: parts stored once (legs, junctions) with admin CRUD, import and checks', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    adminToken = tokenFor(await createUser({ role: 'admin', fullName: 'Admin One' }));
    touristToken = tokenFor(await createUser());
  });
  afterEach(async () => {
    await db.clear();
  });

  describe('import of the GeoJSON kit', () => {
    test('creates every leg and junction; distances come from the lines; fares and times are parsed', async () => {
      const res = await api.post('/import', {});
      expect(res.status).toBe(200);
      expect(res.body.data.legs).toEqual({ created: 38, updated: 0, skipped: 0 });
      expect(res.body.data.junctions).toEqual({ created: 22, updated: 0, skipped: 0 }); // 20 junctions + landing + trailhead

      const legs = await NetworkLeg.find().lean();
      expect(legs.map((l) => l.kind).sort().filter((k, i, a) => a.indexOf(k) === i)).toEqual(['connector', 'main', 'sea', 'spur', 'trail']);
      for (const leg of legs) {
        const kitLeg = kit.legs.features.find((f) => f.properties.legId === leg.legId);
        // Recomputed from the geometry, so close to (not copied from) the kit's own figure.
        expect(Math.abs(leg.distanceMeters - kitLeg.properties.distanceMeters)).toBeLessThanOrEqual(kitLeg.properties.distanceMeters * 0.03 + 5);
      }
      const s05 = legs.find((l) => l.legId === 'S05');
      expect(s05).toMatchObject({ kind: 'spur', constraint: 'C1', fare: { amount: null, negotiable: true } });
      const b02 = legs.find((l) => l.legId === 'B02');
      expect(b02).toMatchObject({ kind: 'sea', constraint: 'C2', fare: { amount: 300, negotiable: false }, travelTime: { minMin: 60, maxMin: 120 } });
      expect(b02.fare.note).toContain('300–350');
      expect(legs.find((l) => l.legId === 'T01').needsReview).toBe(true);
    });

    test('running it again changes nothing, never overwrites an admin edit, and `overwrite` restores the kit version', async () => {
      await api.post('/import', {});
      await api.patch('/legs/S01', { fare: { amount: 25, negotiable: false } });
      const versionBefore = (await api.get('/status')).body.data.version;

      const again = await api.post('/import', {});
      expect(again.body.data.legs).toEqual({ created: 0, updated: 0, skipped: 38 });
      expect(again.body.data.version).toBe(versionBefore); // nothing changed, so no new version
      expect((await NetworkLeg.findOne({ legId: 'S01' })).fare.amount).toBe(25);

      const forced = await api.post('/import', { overwrite: true });
      expect(forced.body.data.legs.updated).toBe(38);
      expect((await NetworkLeg.findOne({ legId: 'S01' })).fare.amount).toBe(0);
    });

    test('fare and time text from the kit', () => {
      expect(parseFare('Negotiable')).toMatchObject({ amount: null, negotiable: true });
      expect(parseFare('30')).toMatchObject({ amount: 30, negotiable: false });
      expect(parseFare('300–350', 'per person').note).toBe('Range ₱300–350; per person');
      expect(parseTravelTime('9–17')).toEqual({ minMin: 9, maxMin: 17 });
      expect(parseTravelTime('<1')).toEqual({ minMin: 0, maxMin: 1 });
      expect(parseTravelTime('40 (estimate)')).toEqual({ minMin: 40, maxMin: 40 });
      expect(parseTravelTime('1')).toEqual({ minMin: 1, maxMin: 1 });
    });
  });

  describe('legs', () => {
    test('create: stores the leg, works out the distance from its line, bumps the version, audits', async () => {
      const before = (await api.get('/status')).body.data.version;
      const res = await api.post('/legs', NEW_LEG);
      expect(res.status).toBe(201);
      const expected = Math.round(
        distanceMeters(NEW_LEG.geometry.coordinates[0], NEW_LEG.geometry.coordinates[1]) +
        distanceMeters(NEW_LEG.geometry.coordinates[1], NEW_LEG.geometry.coordinates[2]));
      expect(res.body.data.distanceMeters).toBe(expected);
      expect(res.body.data.geometry.type).toBe('LineString');
      expect(res.body.version).toBe(before + 1);

      const logs = await AuditLog.find({ action: 'created_network_leg' }).lean();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ entityType: 'network_leg', actorName: 'Admin One' });
      expect(logs[0].entityLabel).toContain('S90');
    });

    test('create: a bare coordinate array is accepted, a distance typed by hand is ignored', async () => {
      const res = await api.post('/legs', { ...NEW_LEG, geometry: undefined, coordinates: NEW_LEG.geometry.coordinates, distanceMeters: 999999 });
      expect(res.status).toBe(201);
      expect(res.body.data.distanceMeters).toBeLessThan(500);
    });

    test('create: rejects a duplicate id, a bad line, a missing kind, and an end time before the start time', async () => {
      await api.post('/legs', NEW_LEG);
      expect((await api.post('/legs', NEW_LEG)).status).toBe(400);
      expect((await api.post('/legs', { ...NEW_LEG, legId: 'S91', geometry: { coordinates: [[124.3, 11.6]] } })).status).toBe(400);
      expect((await api.post('/legs', { ...NEW_LEG, legId: 'S92', geometry: { coordinates: [[999, 11.6], [124.3, 11.6]] } })).status).toBe(400);
      expect((await api.post('/legs', { ...NEW_LEG, legId: 'S93', kind: 'highway' })).status).toBe(400);
      expect((await api.post('/legs', { ...NEW_LEG, legId: 'S94', kind: undefined })).status).toBe(400);
      expect((await api.post('/legs', { ...NEW_LEG, legId: 'S95', travelTime: { minMin: 9, maxMin: 3 } })).status).toBe(400);
      expect(await NetworkLeg.countDocuments()).toBe(1);
    });

    test('update: changes fields, recomputes the distance when the line changes, keeps the id fixed', async () => {
      await api.post('/legs', NEW_LEG);
      const longer = [[124.3623, 11.6395], [124.3700, 11.6500]];
      const res = await api.patch('/legs/S90', { geometry: { coordinates: longer }, fare: { amount: null, negotiable: true }, needsReview: true });
      expect(res.status).toBe(200);
      expect(res.body.data.distanceMeters).toBe(Math.round(distanceMeters(longer[0], longer[1])));
      expect(res.body.data.fare).toMatchObject({ amount: null, negotiable: true });
      expect(res.body.data.needsReview).toBe(true);
      expect((await api.patch('/legs/S90', { legId: 'S99' })).status).toBe(400);
      expect((await api.patch('/legs/NOPE', { note: 'x' })).status).toBe(404);

      const log = await AuditLog.findOne({ action: 'edited_network_leg' }).lean();
      expect(log.previousValue.distanceMeters).not.toBe(log.newValue.distanceMeters);
    });

    test('read by id or by leg code; list filters by kind and search; delete removes it and audits', async () => {
      await api.post('/import', {});
      const byCode = await api.get('/legs/S05');
      expect(byCode.status).toBe(200);
      const byId = await api.get(`/legs/${byCode.body.data._id}`);
      expect(byId.body.data.legId).toBe('S05');

      const spurs = await api.get('/legs?kind=spur');
      expect(spurs.body.count).toBe(22); // S01–S22
      expect(spurs.body.data.every((l) => l.kind === 'spur')).toBe(true);
      const found = await api.get('/legs?q=ulan');
      expect(found.body.data.map((l) => l.legId)).toEqual(['S05']);
      // Natural order: S2 before S10.
      expect(spurs.body.data.map((l) => l.legId).slice(0, 3)).toEqual(['S01', 'S02', 'S03']);

      const del = await api.del('/legs/S05');
      expect(del.status).toBe(200);
      expect(await NetworkLeg.countDocuments({ legId: 'S05' })).toBe(0);
      expect(await AuditLog.countDocuments({ action: 'deleted_network_leg' })).toBe(1);
      expect((await api.del('/legs/S05')).status).toBe(404);
    });
  });

  describe('junctions', () => {
    const JUNCTION = { name: 'Test Junction', kind: 'junction', municipality: 'Naval', barangay: 'Test', serves: 'Test Cove, Other Cove', latitude: 11.6, longitude: 124.4 };

    test('create gets the next free id, parses `serves`, accepts latitude + longitude; update, read, delete', async () => {
      await api.post('/import', {});
      const created = await api.post('/junctions', JUNCTION);
      expect(created.status).toBe(201);
      expect(created.body.data.junctionId).toBe('J21'); // the kit's last junction is J20
      expect(created.body.data.serves).toEqual(['Test Cove', 'Other Cove']);
      expect(created.body.data.location.coordinates).toEqual([124.4, 11.6]);

      const updated = await api.patch('/junctions/J21', { name: 'Renamed Junction', location: { coordinates: [124.41, 11.61] } });
      expect(updated.status).toBe(200);
      expect(updated.body.data.name).toBe('Renamed Junction');
      expect(updated.body.data.location.coordinates).toEqual([124.41, 11.61]);
      expect((await api.patch('/junctions/J21', { junctionId: 'J99' })).status).toBe(400);

      expect((await api.get('/junctions?q=renamed')).body.count).toBe(1);
      expect((await api.del('/junctions/J21')).status).toBe(200);
      expect(await NetworkJunction.countDocuments({ junctionId: 'J21' })).toBe(0);
      for (const action of ['created_network_junction', 'edited_network_junction', 'deleted_network_junction']) {
        expect(await AuditLog.countDocuments({ action })).toBe(1);
      }
    });

    test('rejects a pin outside the world and a missing name', async () => {
      expect((await api.post('/junctions', { ...JUNCTION, latitude: 95 })).status).toBe(400);
      expect((await api.post('/junctions', { ...JUNCTION, name: '' })).status).toBe(400);
      expect((await api.post('/junctions', { ...JUNCTION, latitude: undefined, longitude: undefined })).status).toBe(400);
    });
  });

  describe('access', () => {
    test('only an admin can read or change the network', async () => {
      const endpoints = [['get', '/legs'], ['get', '/junctions'], ['get', '/validate'], ['get', '/status'], ['post', '/import'], ['post', '/legs']];
      for (const [method, url] of endpoints) {
        const asTourist = await request(app)[method](`/api/v1/network${url}`).set(auth(touristToken)).send({});
        expect([401, 403]).toContain(asTourist.status);
        const anonymous = await request(app)[method](`/api/v1/network${url}`).send({});
        expect(anonymous.status).toBe(401);
      }
    });
  });

  describe('network check (validate)', () => {
    // A spot on the main road, and a point `metres` north of it.
    const onRoad = () => {
      const m01 = kit.legs.features.find((f) => f.properties.legId === 'M01').geometry.coordinates;
      return m01[Math.floor(m01.length / 2)];
    };
    const northOf = (point, metres) => [point[0], point[1] + metres / 111320];

    test('reports destinations the logic cannot reach, with the distance to the road', async () => {
      await api.post('/import', {});
      // S19 (Maripipi Port to Ol-og) starts at the Maripipi Port pin, so that starting point must exist for the check.
      const s19 = kit.legs.features.find((f) => f.properties.legId === 'S19').geometry.coordinates[0];
      await StartingPoint.create({ name: 'Maripipi Port', municipality: 'Maripipi', type: 'Port', geoJson: { type: 'Point', coordinates: s19 } });
      const road = onRoad();
      await createDestination({ name: 'Roadside Cafe', geoJson: { type: 'Point', coordinates: northOf(road, 80) } });
      await createDestination({ name: 'Hill Lodge', geoJson: { type: 'Point', coordinates: northOf(road, 1500) } });
      await createDestination({ name: 'Agta Beach Resort', geoJson: { type: 'Point', coordinates: northOf(road, 3000) } }); // has a kit spur

      const res = await api.get('/validate');
      expect(res.status).toBe(200);
      const { uncoveredDestinations, stats, errors } = res.body.data;
      expect(uncoveredDestinations.map((d) => d.name)).toEqual(['Hill Lodge']);
      expect(uncoveredDestinations[0].distanceToRoadM).toBeGreaterThan(600); // beyond the 600 m snap limit
      expect(stats).toMatchObject({ destinationsChecked: 3, destinationsReachable: 2, maxRoadConnectorM: 600 });
      expect(errors).toEqual([]);
    });

    test('the road-snap limit is an admin setting', async () => {
      await api.post('/import', {});
      await createDestination({ name: 'Hill Lodge', geoJson: { type: 'Point', coordinates: northOf(onRoad(), 1500) } });
      expect((await validateNetwork()).uncoveredDestinations).toHaveLength(1);

      const AlgorithmParameters = require('../models/AlgorithmParameters');
      const { getAlgorithmParameters } = require('../services/algorithmParameters.service');
      const params = await getAlgorithmParameters();
      params.maxRoadConnectorM = 2000;
      await params.save();
      expect(await AlgorithmParameters.countDocuments()).toBe(1);
      expect((await validateNetwork()).uncoveredDestinations).toHaveLength(0);
    });

    test('flags a spur that starts away from the road and a destination name it cannot find', async () => {
      await api.post('/import', {});
      await StartingPoint.create({ name: 'Talahid', municipality: 'Almeria', geoJson: { type: 'Point', coordinates: onRoad() } });
      const stray = [[124.20, 11.50], [124.21, 11.51]]; // out at sea
      await api.post('/legs', { ...NEW_LEG, legId: 'S91', toName: 'Ghost Cove', geometry: { coordinates: stray } });

      const s19 = kit.legs.features.find((f) => f.properties.legId === 'S19').geometry.coordinates[0];
      await StartingPoint.create({ name: 'Maripipi Port', municipality: 'Maripipi', geoJson: { type: 'Point', coordinates: s19 } });
      const { errors, warnings } = (await api.get('/validate')).body.data;
      expect(errors.map((e) => e.legId)).toEqual(['S91']);
      expect(errors[0].message).toContain('from the main road');
      expect(warnings.some((w) => w.legId === 'S91' && w.message.includes('Ghost Cove'))).toBe(true);
    });

    test('the unmodified kit has no errors (S19 starts at Maripipi Port, a pin on another island)', async () => {
      await api.post('/import', {});
      const s19 = kit.legs.features.find((f) => f.properties.legId === 'S19').geometry.coordinates[0];
      await StartingPoint.create({ name: 'Maripipi Port', municipality: 'Maripipi', geoJson: { type: 'Point', coordinates: s19 } });
      const { errors } = (await api.get('/validate')).body.data;
      expect(errors).toEqual([]);
    });
  });

  test('geometry helper: a point beside a line snaps to it', () => {
    const line = [[124.0, 11.0], [124.01, 11.0]];
    const hit = nearestOnLines([line], [124.005, 11.0005]);
    expect(hit.line).toBe(0);
    expect(hit.distance).toBeGreaterThan(40);
    expect(hit.distance).toBeLessThan(70);
    expect(hit.along).toBeGreaterThan(500);
    expect(hit.along).toBeLessThan(600);
    expect(NetworkSettings).toBeDefined();
  });
});
