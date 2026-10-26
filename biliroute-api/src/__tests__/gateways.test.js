const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');
const TravelGateway = require('../models/TravelGateway');
const AuditLog = require('../models/AuditLog');
const { seedGateways } = require('../scripts/seedGateways');

const app = buildApp();

const tacloban = {
  name: 'From Tacloban (Leyte)',
  steps: [{ mode: 'Van', fromName: 'Tacloban', toName: 'Naval Bus/Van Terminal', durationText: '~3 h', fareText: '₱200' }],
  arrivalStartingPoint: 'Bus/Van Terminal',
  tips: ['Leave before noon'],
  sortOrder: 10,
};

let adminToken;
let touristToken;

describe('Getting to Biliran guides', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    adminToken = tokenFor(await createUser({ role: 'admin', fullName: 'Admin One' }));
    touristToken = tokenFor(await createUser());
  });
  afterEach(async () => { await db.clear(); });

  const admin = (method, path) => request(app)[method](`/api/v1/support/admin/gateways${path}`).set('Authorization', `Bearer ${adminToken}`);

  test('the admin creates, edits and deletes a guide, each step audited', async () => {
    const created = await admin('post', '').send(tacloban);
    expect(created.status).toBe(201);
    expect(created.body.message).toBe('Travel guide created');
    const id = created.body.data._id;

    const edited = await admin('patch', `/${id}`).send({ fareRangeText: '₱200–₱250' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.fareRangeText).toBe('₱200–₱250');

    expect((await admin('delete', `/${id}`)).status).toBe(200);
    expect(await TravelGateway.countDocuments()).toBe(0);
    const actions = (await AuditLog.find({ entityType: 'travel_gateway' })).map((a) => a.action).sort();
    expect(actions).toEqual(['created_travel_gateway', 'deleted_travel_gateway', 'edited_travel_gateway']);
  });

  test('the public list shows active guides only, in order', async () => {
    await TravelGateway.create({ ...tacloban, name: 'Second', sortOrder: 20 });
    await TravelGateway.create({ ...tacloban, name: 'First', sortOrder: 5 });
    await TravelGateway.create({ ...tacloban, name: 'Hidden draft', isActive: false });
    const res = await request(app).get('/api/v1/support/gateways');
    expect(res.status).toBe(200);
    expect(res.body.data.map((g) => g.name)).toEqual(['First', 'Second']);
  });

  test('a guide needs a name and at least one complete step', async () => {
    expect((await admin('post', '').send({ ...tacloban, name: '' })).status).toBe(400);
    expect((await admin('post', '').send({ ...tacloban, steps: [] })).status).toBe(400);
    expect((await admin('post', '').send({ ...tacloban, steps: [{ mode: 'Van', fromName: '', toName: 'Naval' }] })).status).toBe(400);
    expect((await admin('post', '').send({ ...tacloban, steps: [{ mode: 'Rocket', fromName: 'A', toName: 'B' }] })).status).toBe(400);
  });

  test('tourists cannot change guides', async () => {
    const res = await request(app).post('/api/v1/support/admin/gateways').set('Authorization', `Bearer ${touristToken}`).send(tacloban);
    expect(res.status).toBe(403);
  });

  test('the seed adds inactive drafts once, so nothing unverified is shown', async () => {
    expect(await seedGateways()).toBe(4);
    expect(await seedGateways()).toBe(0);
    expect(await TravelGateway.countDocuments({ isActive: true })).toBe(0);
    expect((await request(app).get('/api/v1/support/gateways')).body.data).toEqual([]);
  });
});
