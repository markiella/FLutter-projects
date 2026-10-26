const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');
const StartingPoint = require('../models/StartingPoint');
const { findNearestStartingPoint, findReachableStartingPoints, findNearestCandidates } = require('../services/startingPoint.service');
const { importStartingPoints, POINTS } = require('../scripts/importStartingPoints');

const app = buildApp();

describe('Starting points (Phase A — GPS-snap-to-origin)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  // ─── Model validation ───────────────────────────────────────────────────────

  test('geoJson is nullable at the model level — a point with no coordinates yet can still be saved', async () => {
    const p = await StartingPoint.create({ name: 'Maripipi', municipality: 'Maripipi' });
    expect(p.geoJson).toBeNull();
  });

  test('an out-of-range coordinate is rejected by the model validator', async () => {
    const bad = new StartingPoint({
      name: 'Bad Point', municipality: 'Bad',
      geoJson: { type: 'Point', coordinates: [200, 11] },
    });
    await expect(bad.validate()).rejects.toThrow();
  });

  test('name is unique, but municipality is not (multiple points per municipality are allowed)', async () => {
    await StartingPoint.create({ name: 'Naval', municipality: 'Naval' });
    await expect(StartingPoint.create({ name: 'Naval', municipality: 'Somewhere Else' })).rejects.toThrow();
    // Same municipality, different name/type — must succeed now (e.g. a Main Terminal and a Port
    // both in Naval).
    const second = await StartingPoint.create({ name: 'Naval Port', municipality: 'Naval', type: 'Port' });
    expect(second.municipality).toBe('Naval');
  });

  test('type accepts each of the 4 enum values, rejects anything else, and stays optional', async () => {
    for (const type of ['Main Terminal', 'Sub Terminal', 'Waiting Shed', 'Port']) {
      const p = await StartingPoint.create({ name: `Test ${type}`, municipality: 'Naval', type });
      expect(p.type).toBe(type);
    }
    const noType = await StartingPoint.create({ name: 'No Type Point', municipality: 'Naval' });
    expect(noType.type).toBeUndefined();

    const bad = new StartingPoint({ name: 'Bad Type Point', municipality: 'Naval', type: 'Spaceport' });
    await expect(bad.validate()).rejects.toThrow();
  });

  // ─── findNearestStartingPoint ────────────────────────────────────────────────

  test('resolves to the nearest ACTIVE point with coordinates, ignoring inactive ones and ones with no coordinates', async () => {
    await StartingPoint.create({ name: 'Naval', municipality: 'Naval', geoJson: { type: 'Point', coordinates: [124.391533768505, 11.56055687] } });
    await StartingPoint.create({ name: 'Almeria', municipality: 'Almeria', geoJson: { type: 'Point', coordinates: [124.379624977757, 11.618750348245356] } });
    await StartingPoint.create({ name: 'Maripipi', municipality: 'Maripipi' }); // no coords
    await StartingPoint.create({ name: 'Inactive Near Naval', municipality: 'Inactive', status: 'inactive', geoJson: { type: 'Point', coordinates: [124.3916, 11.5606] } });

    // A point essentially at Naval's own coordinates.
    const result = await findNearestStartingPoint(11.5606, 124.3916, 15);
    expect(result).not.toBeNull();
    expect(result.point.name).toBe('Naval');
    expect(result.distanceKm).toBeLessThan(1);
  });

  test('never silently snaps to something far away — returns null beyond the cutoff', async () => {
    await StartingPoint.create({ name: 'Naval', municipality: 'Naval', geoJson: { type: 'Point', coordinates: [124.391533768505, 11.56055687] } });
    // Manila, far outside Biliran.
    const result = await findNearestStartingPoint(14.5995, 120.9842, 15);
    expect(result).toBeNull();
  });

  test('returns null (not a throw) when no starting points have coordinates at all', async () => {
    await StartingPoint.create({ name: 'Maripipi', municipality: 'Maripipi' });
    const result = await findNearestStartingPoint(11.56, 124.39);
    expect(result).toBeNull();
  });

  // ─── Import script ────────────────────────────────────────────────────────────

  test('import creates 8 points: 7 with real coordinates, Maripipi with none', async () => {
    const results = await importStartingPoints({ connect: false });
    expect(results.created).toBe(8);
    const all = await StartingPoint.find({}).sort({ municipality: 1 });
    expect(all).toHaveLength(8);
    const maripipi = all.find((p) => p.municipality === 'Maripipi');
    expect(maripipi.geoJson).toBeNull();
    const naval = all.find((p) => p.municipality === 'Naval');
    expect(naval.geoJson.coordinates).toEqual([124.391533768505, 11.56055687]);
    expect(naval.name).toBe('Naval'); // matches the real Route.originName string
  });

  test('coordinates are preserved EXACTLY as the user supplied them — no rounding', () => {
    const kawayan = POINTS.find((p) => p.municipality === 'Kawayan');
    expect(kawayan.latitude).toBe(11.678095922520775);
    expect(kawayan.longitude).toBe(124.356435413567);
  });

  test('running the import twice creates no duplicates', async () => {
    const first = await importStartingPoints({ connect: false });
    expect(first.created).toBe(8);
    const second = await importStartingPoints({ connect: false });
    expect(second.created).toBe(0);
    expect(second.unchanged).toBe(8);
    expect(await StartingPoint.countDocuments({})).toBe(8);
  });

  // ─── HTTP endpoints ───────────────────────────────────────────────────────────

  test('GET /starting-points — public, active only', async () => {
    await importStartingPoints({ connect: false });
    await StartingPoint.updateOne({ municipality: 'Culaba' }, { status: 'inactive' });
    const res = await request(app).get('/api/v1/starting-points');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(7);
  });

  test('GET /starting-points/nearest — resolves correctly and reports distance', async () => {
    await importStartingPoints({ connect: false });
    const res = await request(app).get('/api/v1/starting-points/nearest').query({ lat: 11.5606, lng: 124.3916 });
    expect(res.status).toBe(200);
    expect(res.body.data.point.name).toBe('Naval');
    expect(res.body.data.distanceKm).toBeLessThan(1);
  });

  test('GET /starting-points/nearest — returns 200 with data.point:null (never a bare null data) when nothing is in range', async () => {
    await importStartingPoints({ connect: false });
    const res = await request(app).get('/api/v1/starting-points/nearest').query({ lat: 14.5995, lng: 120.9842 });
    expect(res.status).toBe(200);
    expect(res.body.data).not.toBeNull(); // data itself must always be an object, never bare null
    expect(res.body.data.point).toBeNull();
  });

  test('GET /starting-points/nearest — 400 on missing or invalid lat/lng', async () => {
    expect((await request(app).get('/api/v1/starting-points/nearest')).status).toBe(400);
    expect((await request(app).get('/api/v1/starting-points/nearest').query({ lat: 'x', lng: 124 })).status).toBe(400);
  });

  // ─── Admin authorization ────────────────────────────────────────────────────

  test('a tourist cannot create/update/deactivate a starting point; an admin can', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const admin = await createUser({ role: 'admin' });

    const denied = await request(app)
      .post('/api/v1/starting-points')
      .set('Authorization', `Bearer ${tokenFor(tourist)}`)
      .send({ name: 'Test Point', municipality: 'Naval' });
    expect(denied.status).toBe(403);

    const created = await request(app)
      .post('/api/v1/starting-points')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ name: 'Test Point', municipality: 'Naval' });
    expect(created.status).toBe(201);
    expect(created.body.data.geoJson).toBeNull();

    const updated = await request(app)
      .patch(`/api/v1/starting-points/${created.body.data._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ geoJson: { type: 'Point', coordinates: [124.3, 11.5] } });
    expect(updated.status).toBe(200);
    expect(updated.body.data.geoJson.coordinates).toEqual([124.3, 11.5]);

    const deactivated = await request(app)
      .patch(`/api/v1/starting-points/${created.body.data._id}/deactivate`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.status).toBe('inactive');
  });

  test('GET /starting-points/admin/all requires admin', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const res = await request(app).get('/api/v1/starting-points/admin/all').set('Authorization', `Bearer ${tokenFor(tourist)}`);
    expect(res.status).toBe(403);
  });

  test('GET /starting-points/admin/all?type= filters by type', async () => {
    const admin = await createUser({ role: 'admin' });
    await StartingPoint.create({ name: 'Naval Main Terminal', municipality: 'Naval', type: 'Main Terminal' });
    await StartingPoint.create({ name: 'Naval Port', municipality: 'Naval', type: 'Port' });
    await StartingPoint.create({ name: 'Almeria Port', municipality: 'Almeria', type: 'Port' });

    const res = await request(app)
      .get('/api/v1/starting-points/admin/all')
      .query({ type: 'Port' })
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.data.every((p) => p.type === 'Port')).toBe(true);
  });

  test('POST /starting-points rejects a municipality outside the real whitelist, but the model layer itself does not enforce it', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app)
      .post('/api/v1/starting-points')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ name: 'Nowhere Point', municipality: 'Atlantis' });
    expect(res.status).toBe(400);

    // Confirmed unconstrained at the model level — the whitelist is validator-enforced only.
    const direct = await StartingPoint.create({ name: 'Model Level Point', municipality: 'Atlantis' });
    expect(direct.municipality).toBe('Atlantis');
  });

  // ─── findNearestStartingPoint with destinationId (Phase 2 — nearest REACHABLE terminal) ────────

  test('destinationId narrows candidates to starting points with an actual route to that destination', async () => {
    const { createDestination } = require('./helpers/factories');
    const Route = require('../models/Route');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'Talahid', publicationStatus: 'published' });

    // Almeria is geographically nearest to this GPS fix, but has no route to Talahid.
    // Naval is farther away but DOES have one — it must win once destinationId is given.
    await Route.create({
      routeId: `dest-reach-${Date.now()}`, label: 'Recommended', originName: 'Naval',
      destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 50, totalDurationMinutes: 30, numberOfTransfers: 0, routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Multicab', farePHP: 50, durationMinutes: 30 }],
    });

    // GPS fix essentially at Almeria's own coordinates.
    const withoutDestination = await findNearestStartingPoint(11.618750348245356, 124.379624977757, 15);
    expect(withoutDestination.point.name).toBe('Almeria'); // ignores destination — nearest wins

    const withDestination = await findNearestStartingPoint(
      11.618750348245356, 124.379624977757, 15, dest._id
    );
    expect(withDestination.point.name).toBe('Naval'); // farther, but the only reachable one
  });

  test('destinationId returns null when NO starting point has a route there — never falls back to an unreachable nearest point', async () => {
    const { createDestination } = require('./helpers/factories');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'Nowhere Yet', publicationStatus: 'published' });
    const result = await findNearestStartingPoint(11.5606, 124.3916, 15, dest._id);
    expect(result).toBeNull();
  });

  test('GET /starting-points/nearest?destinationId= — reachability filter applies over HTTP too', async () => {
    const { createDestination } = require('./helpers/factories');
    const Route = require('../models/Route');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'Talahid HTTP', publicationStatus: 'published' });
    await Route.create({
      routeId: `dest-reach-http-${Date.now()}`, label: 'Recommended', originName: 'Kawayan',
      destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 60, totalDurationMinutes: 40, numberOfTransfers: 1, routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Kawayan', toName: dest.name, transportMode: 'Habal-habal', farePHP: 60, durationMinutes: 40 }],
    });

    const res = await request(app)
      .get('/api/v1/starting-points/nearest')
      // maxDistanceKm given explicitly — the default cutoff is now 3km (F6's auto-suggest rule),
      // tighter than Kawayan's real distance from this GPS fix.
      .query({ lat: 11.618750348245356, lng: 124.379624977757, maxDistanceKm: 15, destinationId: String(dest._id) });
    expect(res.status).toBe(200);
    expect(res.body.data.point.name).toBe('Kawayan'); // the only one reachable, even though farther
  });

  // ─── findReachableStartingPoints (F6 — "no route from {start}" recovery list) ─────────────────

  test('lists only starting points with a route to the destination, nearest first', async () => {
    const { createDestination } = require('./helpers/factories');
    const Route = require('../models/Route');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'Reachable Spot', publicationStatus: 'published' });
    // Kawayan is farther from this GPS fix than Almeria, but only Kawayan has a route.
    await Route.create({
      routeId: `reach-list-${Date.now()}`, label: 'Alternative', originName: 'Kawayan',
      destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 60, totalDurationMinutes: 40, numberOfTransfers: 1, routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Kawayan', toName: dest.name, transportMode: 'Habal-habal', farePHP: 60, durationMinutes: 40 }],
    });

    const results = await findReachableStartingPoints(11.618750348245356, 124.379624977757, dest._id);
    expect(results).toHaveLength(1);
    expect(results[0].point.name).toBe('Kawayan');
    expect(results[0].distanceKm).toBeGreaterThan(0);
  });

  test('returns [] (not null/throw) when nothing is reachable', async () => {
    const { createDestination } = require('./helpers/factories');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'Nothing Reaches Here', publicationStatus: 'published' });
    const results = await findReachableStartingPoints(11.5606, 124.3916, dest._id);
    expect(results).toEqual([]);
  });

  test('respects the limit option and stays sorted nearest-first with multiple reachable points', async () => {
    const { createDestination } = require('./helpers/factories');
    const Route = require('../models/Route');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'Popular Spot', publicationStatus: 'published' });
    for (const origin of ['Naval', 'Almeria', 'Kawayan']) {
      await Route.create({
        routeId: `reach-multi-${origin}-${Date.now()}`, label: 'Alternative', originName: origin,
        destinationId: dest._id, destinationName: dest.name,
        totalFarePHP: 60, totalDurationMinutes: 40, numberOfTransfers: 1, routeType: 'Land',
        steps: [{ sequence: 1, fromName: origin, toName: dest.name, transportMode: 'Habal-habal', farePHP: 60, durationMinutes: 40 }],
      });
    }

    const results = await findReachableStartingPoints(11.5606, 124.3916, dest._id, { limit: 2 });
    expect(results).toHaveLength(2);
    expect(results[0].distanceKm).toBeLessThanOrEqual(results[1].distanceKm);
  });

  test('GET /starting-points/reachable — 400 when lat/lng/destinationId missing', async () => {
    expect((await request(app).get('/api/v1/starting-points/reachable')).status).toBe(400);
  });

  test('GET /starting-points/reachable — returns an array, nearest reachable first', async () => {
    const { createDestination } = require('./helpers/factories');
    const Route = require('../models/Route');
    await importStartingPoints({ connect: false });
    const dest = await createDestination({ name: 'HTTP Reachable Spot', publicationStatus: 'published' });
    await Route.create({
      routeId: `reach-http-${Date.now()}`, label: 'Alternative', originName: 'Naval',
      destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 60, totalDurationMinutes: 40, numberOfTransfers: 1, routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Habal-habal', farePHP: 60, durationMinutes: 40 }],
    });

    const res = await request(app)
      .get('/api/v1/starting-points/reachable')
      .query({ lat: 11.5606, lng: 124.3916, destinationId: String(dest._id) });
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].point.name).toBe('Naval');
  });

  // ─── Regression: existing recommendation flow is unaffected ─────────────────

  test('this feature does not change how Route.find/recommendRoutes matches originName — no Route/recommendation code was touched', async () => {
    const { recommendRoutes } = require('../services/recommendation.service');
    const Route = require('../models/Route');
    const { createDestination } = require('./helpers/factories');
    const dest = await createDestination({ name: 'Existing Spot', publicationStatus: 'published' });
    await Route.create({
      routeId: `sp-regress-${Date.now()}`, label: 'Recommended', originName: 'Naval',
      destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 40, totalDurationMinutes: 20, numberOfTransfers: 0, routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Multicab', farePHP: 40, durationMinutes: 20 }],
    });
    await importStartingPoints({ connect: false }); // starting points exist alongside the route now
    const routes = await recommendRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(routes).toHaveLength(1);
  });
});

describe('findNearestCandidates (Algorithm 1 — top-5 Haversine candidate set)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('returns up to 5 candidates sorted nearest-first, ignoring destination entirely', async () => {
    await importStartingPoints({ connect: false });
    const results = await findNearestCandidates(11.5606, 124.3916);
    expect(results.length).toBeLessThanOrEqual(5);
    expect(results[0].point.name).toBe('Naval');
    for (let i = 1; i < results.length; i++) {
      expect(results[i].distanceKm).toBeGreaterThanOrEqual(results[i - 1].distanceKm);
    }
  });

  test('respects a smaller limit', async () => {
    await importStartingPoints({ connect: false });
    const results = await findNearestCandidates(11.5606, 124.3916, { limit: 2 });
    expect(results).toHaveLength(2);
  });

  test('never includes a point with no coordinates (e.g. Maripipi)', async () => {
    await importStartingPoints({ connect: false });
    const results = await findNearestCandidates(11.5606, 124.3916, { limit: 8 });
    expect(results.every((r) => r.point.municipality !== 'Maripipi')).toBe(true);
  });

  test('returns [] when nothing has coordinates', async () => {
    await StartingPoint.create({ name: 'Maripipi', municipality: 'Maripipi' });
    const results = await findNearestCandidates(11.56, 124.39);
    expect(results).toEqual([]);
  });

  test('GET /starting-points/candidates — 400 on missing lat/lng, 200 with sorted data otherwise', async () => {
    expect((await request(app).get('/api/v1/starting-points/candidates')).status).toBe(400);
    await importStartingPoints({ connect: false });
    const res = await request(app).get('/api/v1/starting-points/candidates').query({ lat: 11.5606, lng: 124.3916, limit: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data[0].point.name).toBe('Naval');
    expect(res.body.data.length).toBeLessThanOrEqual(5);
  });
});
