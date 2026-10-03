const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');

const app = buildApp();

describe('Reassignment-staleness safeguard', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('an edit is blocked from approval after its destination was reassigned to someone else', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);

    const stakeholderA = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Belongs to A' });
    stakeholderA.assignedDestinationId = dest._id;
    await stakeholderA.save();
    const tokenA = tokenFor(stakeholderA);

    // A submits an edit.
    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: "A's stale edit" } });
    expect(submit.status).toBe(201);
    const submissionId = submit.body.data._id;

    // Admin revokes A, then assigns the SAME destination to B.
    await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholderA._id}/revoke-destination`)
      .set('Authorization', `Bearer ${adminToken}`);

    const stakeholderB = await createUser({ role: 'stakeholder' });
    await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholderB._id}/assign-destination`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ destinationId: String(dest._id) });

    // Revoking must NOT have touched A's pending submission.
    const stillPending = await require('../models/DestinationSubmission').findById(submissionId);
    expect(stillPending.status).toBe('pending');

    // Attempting to approve A's stale submission must be blocked, not silently applied.
    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submissionId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve.status).toBe(409);

    const fresh = await Destination.findById(dest._id);
    expect(fresh.name).toBe('Belongs to A'); // B's destination was NOT overwritten by A's stale edit

    // The admin can still explicitly reject the stale submission.
    const reject = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submissionId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Destination was reassigned; please resubmit if still relevant.' });
    expect(reject.status).toBe(200);
  });

  test('an edit is blocked from approval if the destination was revoked and left unassigned', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination();
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();
    const token = tokenFor(stakeholder);

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'Stale' } });

    await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholder._id}/revoke-destination`)
      .set('Authorization', `Bearer ${adminToken}`);

    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve.status).toBe(409);
  });

  test('an edit approves normally when the destination was never reassigned', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Unchanged owner' });
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();
    const token = tokenFor(stakeholder);

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'Updated normally' } });

    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve.status).toBe(200);
  });
});
