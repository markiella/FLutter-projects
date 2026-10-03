const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const mongoose = require('mongoose');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const User = require('../models/User');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');
const AuditLog = require('../models/AuditLog');

const app = buildApp();

describe('Assignment integrity when a destination is deleted', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('deleting an assigned destination clears the stakeholder assignment (and audits it)', async () => {
    const admin = await createUser({ role: 'admin' });
    const A = tokenFor(admin);
    const u = await createUser({ role: 'stakeholder', fullName: 'Dan Deleted' });
    const dest = await createDestination({ name: 'Doomed' });
    u.assignedDestinationId = dest._id;
    await u.save();

    const del = await request(app).delete(`/api/v1/destinations/${dest._id}`).set('Authorization', `Bearer ${A}`);
    expect(del.status).toBe(200);
    expect(del.body.clearedStakeholderAssignments).toBe(1);

    expect((await User.findById(u._id)).assignedDestinationId).toBeNull();
    // The stakeholder is no longer stuck: they may propose a new destination again.
    const propose = await request(app).post('/api/v1/stakeholder/submissions').set('Authorization', `Bearer ${tokenFor(u)}`)
      .send({ submissionType: 'create', proposedData: { name: 'Fresh', category: 'Beach', location: { municipality: 'Naval' }, geoJson: { type: 'Point', coordinates: [124.4, 11.6] } } });
    expect(propose.status).toBe(201);

    const revoked = await AuditLog.findOne({ action: 'revoked_destination_assignment' });
    expect(String(revoked.entityId)).toBe(String(u._id));
    expect(revoked.newValue.reason).toMatch(/deleted/);
  });

  test('deleting an UNassigned destination touches no stakeholder', async () => {
    const admin = await createUser({ role: 'admin' });
    const u = await createUser({ role: 'stakeholder' });
    const mine = await createDestination();
    u.assignedDestinationId = mine._id;
    await u.save();
    const other = await createDestination();

    const del = await request(app).delete(`/api/v1/destinations/${other._id}`).set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(del.body.clearedStakeholderAssignments).toBe(0);
    expect(String((await User.findById(u._id)).assignedDestinationId)).toBe(String(mine._id));
  });

  test('a pending edit for a deleted destination stays pending, approve returns 404 and reject still works', async () => {
    const admin = await createUser({ role: 'admin' });
    const A = tokenFor(admin);
    const u = await createUser({ role: 'stakeholder' });
    const dest = await createDestination();
    u.assignedDestinationId = dest._id;
    await u.save();
    const sub = await DestinationSubmission.create({ submissionType: 'edit', destinationId: dest._id, submittedBy: u._id, proposedData: { name: 'X' } });

    await request(app).delete(`/api/v1/destinations/${dest._id}`).set('Authorization', `Bearer ${A}`);
    expect((await DestinationSubmission.findById(sub._id)).status).toBe('pending');
    // Assignment was cleared, so the stale-owner guard reports the destination as unassigned.
    const approve = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/approve`).set('Authorization', `Bearer ${A}`).send({});
    expect([404, 409]).toContain(approve.status);
    expect((await DestinationSubmission.findById(sub._id)).status).toBe('pending');
    const reject = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/reject`).set('Authorization', `Bearer ${A}`).send({ reviewNotes: 'destination removed' });
    expect(reject.status).toBe(200);
  });

  test('the admin list gives a backend-provided assignment indicator, even for a dangling reference', async () => {
    const admin = await createUser({ role: 'admin' });
    const A = tokenFor(admin);
    const real = await createDestination({ name: 'Real One' });
    const withDest = await createUser({ role: 'stakeholder', fullName: 'A With' });
    withDest.assignedDestinationId = real._id;
    await withDest.save();
    const none = await createUser({ role: 'stakeholder', fullName: 'B None' });
    // Simulate legacy/dangling data: an id that points at nothing.
    const ghost = await createUser({ role: 'stakeholder', fullName: 'C Ghost' });
    await User.updateOne({ _id: ghost._id }, { $set: { assignedDestinationId: new mongoose.Types.ObjectId() } });

    const res = await request(app).get('/api/v1/admin/stakeholders').set('Authorization', `Bearer ${A}`);
    expect(res.status).toBe(200);
    const by = Object.fromEntries(res.body.data.map((u) => [u.fullName, u]));

    expect(by['A With'].hasAssignment).toBe(true);
    expect(by['A With'].assignedDestinationId).toBe(String(real._id));
    expect(by['A With'].assignedDestination.name).toBe('Real One');
    expect(by['A With'].assignedDestinationMissing).toBe(false);

    expect(by['B None'].hasAssignment).toBe(false);
    expect(by['B None'].assignedDestinationId).toBeNull();

    // The case the UI previously mistook for "unassigned":
    expect(by['C Ghost'].hasAssignment).toBe(true);
    expect(by['C Ghost'].assignedDestination).toBeNull();
    expect(by['C Ghost'].assignedDestinationMissing).toBe(true);

    // ...and the admin can still revoke it.
    const revoke = await request(app).patch(`/api/v1/admin/stakeholders/${ghost._id}/revoke-destination`).set('Authorization', `Bearer ${A}`);
    expect(revoke.status).toBe(200);
    expect(await Destination.countDocuments()).toBe(1);
  });
});
