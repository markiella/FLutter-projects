const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const User = require('../models/User');

const app = buildApp();

async function createAdmin() {
  const admin = await createUser({ role: 'admin' });
  return { admin, token: tokenFor(admin) };
}

describe('One-destination-per-stakeholder enforcement', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('assigning a second destination to an already-assigned stakeholder is rejected (400)', async () => {
    const { token } = await createAdmin();
    const stakeholder = await createUser({ role: 'stakeholder' });
    const destA = await createDestination();
    const destB = await createDestination();

    const first = await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholder._id}/assign-destination`)
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: String(destA._id) });
    expect(first.status).toBe(200);

    const second = await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholder._id}/assign-destination`)
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: String(destB._id) });
    expect(second.status).toBe(400);

    const fresh = await User.findById(stakeholder._id);
    expect(String(fresh.assignedDestinationId)).toBe(String(destA._id));
  });

  test('two concurrent assigns of the SAME destination to two different stakeholders: exactly one succeeds', async () => {
    const { token } = await createAdmin();
    const stakeholderA = await createUser({ role: 'stakeholder' });
    const stakeholderB = await createUser({ role: 'stakeholder' });
    const dest = await createDestination();

    const [resA, resB] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/stakeholders/${stakeholderA._id}/assign-destination`)
        .set('Authorization', `Bearer ${token}`)
        .send({ destinationId: String(dest._id) }),
      request(app)
        .patch(`/api/v1/admin/stakeholders/${stakeholderB._id}/assign-destination`)
        .set('Authorization', `Bearer ${token}`)
        .send({ destinationId: String(dest._id) }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 400]);

    const owners = await User.find({ assignedDestinationId: dest._id });
    expect(owners).toHaveLength(1); // the DB-level partial unique index is the real guarantee
  });

  test('revoke then reassign to a different stakeholder works', async () => {
    const { token } = await createAdmin();
    const stakeholderA = await createUser({ role: 'stakeholder' });
    const stakeholderB = await createUser({ role: 'stakeholder' });
    const dest = await createDestination();

    await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholderA._id}/assign-destination`)
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: String(dest._id) });

    const revoke = await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholderA._id}/revoke-destination`)
      .set('Authorization', `Bearer ${token}`);
    expect(revoke.status).toBe(200);

    const reassign = await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholderB._id}/assign-destination`)
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: String(dest._id) });
    expect(reassign.status).toBe(200);

    const freshA = await User.findById(stakeholderA._id);
    const freshB = await User.findById(stakeholderB._id);
    expect(freshA.assignedDestinationId).toBeNull();
    expect(String(freshB.assignedDestinationId)).toBe(String(dest._id));
  });

  test('two concurrent assigns of DIFFERENT destinations to the SAME stakeholder: exactly one succeeds and nothing is silently overwritten', async () => {
    const { token } = await createAdmin();
    const stakeholder = await createUser({ role: 'stakeholder' });
    const destA = await createDestination();
    const destB = await createDestination();

    const responses = await Promise.all([destA, destB].map((d) =>
      request(app)
        .patch(`/api/v1/admin/stakeholders/${stakeholder._id}/assign-destination`)
        .set('Authorization', `Bearer ${token}`)
        .send({ destinationId: String(d._id) })));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
    const winner = responses.find((r) => r.status === 200);
    const fresh = await User.findById(stakeholder._id);
    // The stored value is exactly what the successful response reported.
    expect(String(fresh.assignedDestinationId)).toBe(String(winner.body.data.user.assignedDestinationId));
    // Only the winning assignment was audited (previously two rows for one surviving value).
    const AuditLog = require('../models/AuditLog');
    expect(await AuditLog.countDocuments({ action: 'assigned_destination' })).toBe(1);
  });

  test('multiple stakeholders may simultaneously have assignedDestinationId: null', async () => {
    await createUser({ role: 'stakeholder' });
    await createUser({ role: 'stakeholder' });
    const count = await User.countDocuments({ role: 'stakeholder', assignedDestinationId: null });
    expect(count).toBe(2); // proves the partial index doesn't reject multiple nulls
  });
});
