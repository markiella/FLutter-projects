const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const FareRule = require('../models/FareRule');
const AuditLog = require('../models/AuditLog');
const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');
const { resetGraphCache } = require('../services/networkGraph.service');

const app = buildApp();
const point = (coordinates) => ({ type: 'Point', coordinates });

describe('admin FareRule CRUD (the Fares page): validated, audit-logged, picked up by the next journey', () => {
  let admin, auth, terminal, kawayan;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    resetGraphCache();
    admin = await createUser({ role: 'admin', fullName: 'Fare Admin' });
    auth = { Authorization: `Bearer ${tokenFor(admin)}` };
    terminal = await StartingPoint.create({ name: 'Bus/Van Terminal', municipality: 'Naval', type: 'Main Terminal', geoJson: point([124.39, 11.56]) });
    kawayan = await StartingPoint.create({ name: 'Kawayan Terminal', municipality: 'Kawayan', type: 'Main Terminal', geoJson: point([124.39, 11.677]) });
  });
  afterEach(async () => { await db.clear(); resetGraphCache(); });

  const body = () => ({
    from: { kind: 'startingPoint', refId: String(terminal._id) },
    to: { kind: 'startingPoint', refId: String(kawayan._id) },
    mode: 'Multicab', farePerHead: 75, source: 'e2e',
  });

  test('admins only', async () => {
    const tourist = await createUser({ role: 'tourist' });
    expect((await request(app).get('/api/v1/admin/fare-rules')).status).toBe(401);
    const res = await request(app).post('/api/v1/admin/fare-rules').set('Authorization', `Bearer ${tokenFor(tourist)}`).send(body());
    expect(res.status).toBe(403);
    expect(await FareRule.countDocuments()).toBe(0);
  });

  test('create → list/filter → edit → delete, each in the audit log; names come from the lists', async () => {
    const created = await request(app).post('/api/v1/admin/fare-rules').set(auth).send(body());
    expect(created.status).toBe(201);
    expect(created.body.data.from).toMatchObject({ kind: 'startingPoint', name: 'Bus/Van Terminal' });
    expect(created.body.data.negotiable).toBe(false);
    const id = created.body.data._id;

    const byTown = await request(app).get('/api/v1/admin/fare-rules?town=Kawayan').set(auth);
    expect(byTown.body.count).toBe(1);
    expect((await request(app).get('/api/v1/admin/fare-rules?mode=Boat').set(auth)).body.count).toBe(0);
    expect((await request(app).get('/api/v1/admin/fare-rules?q=kawayan').set(auth)).body.count).toBe(1);

    const edited = await request(app).patch(`/api/v1/admin/fare-rules/${id}`).set(auth).send({ farePerHead: 80, appliesReverse: true });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ farePerHead: 80, appliesReverse: true, mode: 'Multicab' });

    expect((await request(app).delete(`/api/v1/admin/fare-rules/${id}`).set(auth)).status).toBe(200);
    expect(await FareRule.countDocuments()).toBe(0);

    const actions = (await AuditLog.find({ entityType: 'fare_rule' }).sort({ timestamp: 1 })).map((a) => a.action);
    expect(actions).toEqual(['created_fare_rule', 'edited_fare_rule', 'deleted_fare_rule']);
    const edit = await AuditLog.findOne({ action: 'edited_fare_rule' });
    expect(edit.previousValue.farePerHead).toBe(75);
    expect(edit.newValue.farePerHead).toBe(80);
    expect(edit.entityLabel).toBe('Bus/Van Terminal → Kawayan Terminal · Multicab');
    expect(edit.actorName).toBe('Fare Admin');
  });

  test('rejects free-text places, unknown towns and modes, and a rule with no fare', async () => {
    const post = (b) => request(app).post('/api/v1/admin/fare-rules').set(auth).send(b);
    expect((await post({ ...body(), from: { kind: 'startingPoint', name: 'Typed Place' } })).status).toBe(400);
    expect((await post({ ...body(), from: { kind: 'town', name: 'Atlantis' } })).status).toBe(400);
    expect((await post({ ...body(), mode: 'Rocket' })).status).toBe(400);
    expect((await post({ ...body(), farePerHead: null })).status).toBe(400);
    expect((await post({ ...body(), farePerHead: -5 })).status).toBe(400);
    // A habal-habal with no amount is fine: it is negotiable.
    const habal = await post({ ...body(), mode: 'Habal-habal', farePerHead: null });
    expect(habal.status).toBe(201);
    expect(habal.body.data.negotiable).toBe(true);
    // A town end is the town (matched to its main terminal when pricing).
    const town = await post({ ...body(), from: { kind: 'town', name: 'naval' } });
    expect(town.body.data.from).toMatchObject({ kind: 'town', name: 'Naval' });
  });

  test('the next journey uses a new rule, and falls back once it is deleted (no restart, no cache)', async () => {
    const dest = await createDestination({ name: 'Kawayan Spot', location: { municipality: 'Kawayan' } });
    await Route.create({
      routeId: 'R1', label: 'Recommended', originName: 'Naval', destinationId: dest._id, destinationName: dest.name,
      isActive: true, isAvailable: true, routeType: 'Land', totalFarePHP: 0, totalDurationMinutes: 45, numberOfTransfers: 0,
      steps: [{ sequence: 1, fromName: 'Naval', toName: 'Kawayan', transportMode: 'Multicab', durationMinutes: 45, farePHP: 0, fareSource: 'PLACEHOLDER' }],
    });
    const fareOf = async () => {
      const res = await request(app).get('/api/v1/recommendations/direct')
        .query({ originName: 'Bus/Van Terminal', destinationId: String(dest._id), passengers: 3, fareBasis: 'per_head' });
      expect(res.status).toBe(200);
      return res.body.data[0].fare;
    };
    expect((await fareOf()).total.known).toBe(0);

    const created = await request(app).post('/api/v1/admin/fare-rules').set(auth).send(body());
    const withRule = await fareOf();
    expect(withRule.lines[0]).toMatchObject({ kind: 'official', unitAmount: 75, count: 3, amount: 225 });
    expect(withRule.total.known).toBe(225);

    await request(app).delete(`/api/v1/admin/fare-rules/${created.body.data._id}`).set(auth);
    const after = await fareOf();
    expect(after.lines[0].kind).not.toBe('official');
  });

  test('two rules for one ride: the latest edit wins; deleting it brings back the other (as on the live data)', async () => {
    const dest = await createDestination({ name: 'Kawayan Spot', location: { municipality: 'Kawayan' } });
    await Route.create({
      routeId: 'R1', label: 'Recommended', originName: 'Naval', destinationId: dest._id, destinationName: dest.name,
      isActive: true, isAvailable: true, routeType: 'Land', totalFarePHP: 0, totalDurationMinutes: 45, numberOfTransfers: 0,
      steps: [{ sequence: 1, fromName: 'Naval', toName: 'Kawayan', transportMode: 'Multicab', durationMinutes: 45, farePHP: 0, fareSource: 'PLACEHOLDER' }],
    });
    // The migrated rule names the towns; the town equals its main terminal, so it is the same ride.
    await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 55 });
    const unit = async () => (await request(app).get('/api/v1/recommendations/direct')
      .query({ originName: 'Bus/Van Terminal', destinationId: String(dest._id) })).body.data[0].fare.lines[0].unitAmount;
    expect(await unit()).toBe(55);

    const created = await request(app).post('/api/v1/admin/fare-rules').set(auth).send({ ...body(), allowDuplicate: true });
    expect(await unit()).toBe(75);

    // A reverse-only rule edited later does not beat one written for the ride's direction.
    await request(app).post('/api/v1/admin/fare-rules').set(auth).send({
      ...body(), from: body().to, to: body().from, farePerHead: 99, appliesReverse: true, allowDuplicate: true,
    });
    expect(await unit()).toBe(75);

    await request(app).delete(`/api/v1/admin/fare-rules/${created.body.data._id}`).set(auth);
    expect(await unit()).toBe(55);
  });

  test('B-47: a duplicate (same ride, mode and direction; a town is its main terminal) is refused with the existing rule', async () => {
    const existing = await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 55 });
    const post = (b) => request(app).post('/api/v1/admin/fare-rules').set(auth).send(b);

    const dup = await post(body()); // Bus/Van Terminal → Kawayan Terminal = Naval → Kawayan
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('DUPLICATE_FARE_RULE');
    expect(dup.body.duplicates.map((d) => String(d._id))).toEqual([String(existing._id)]);

    // The reverse ride is not a duplicate … unless one of them also applies in reverse.
    expect((await post({ ...body(), from: body().to, to: body().from })).status).toBe(201);
    await FareRule.deleteMany({ _id: { $ne: existing._id } });
    expect((await post({ ...body(), from: body().to, to: body().from, appliesReverse: true })).status).toBe(409);
    // Another mode is another ride.
    expect((await post({ ...body(), mode: 'Van' })).status).toBe(201);
    // Saved anyway when asked.
    expect((await post({ ...body(), allowDuplicate: true })).status).toBe(201);
  });

  test('B-47: editing only the fare of a rule that has a duplicate is allowed; moving it onto another rule is not', async () => {
    const a = await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 55 });
    const b = await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Van', farePerHead: 60 });
    const patch = (id, body2) => request(app).patch(`/api/v1/admin/fare-rules/${id}`).set(auth).send(body2);
    expect((await patch(a._id, { farePerHead: 58 })).status).toBe(200);
    const moved = await patch(b._id, { mode: 'Multicab' });
    expect(moved.status).toBe(409);
    expect(String(moved.body.duplicates[0]._id)).toBe(String(a._id));
  });
});
