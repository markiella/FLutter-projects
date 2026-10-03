const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');

const app = buildApp();

describe('Approve/reject concurrency guard', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('two concurrent approve requests on the same pending submission: exactly one succeeds', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Old' });
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();

    const submission = await DestinationSubmission.create({
      submissionType: 'edit',
      destinationId: dest._id,
      submittedBy: stakeholder._id,
      proposedData: { name: 'Concurrently Approved' },
    });

    const [resA, resB] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/destination-submissions/${submission._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({}),
      request(app)
        .patch(`/api/v1/admin/destination-submissions/${submission._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({}),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 400]); // exactly one success, one "already reviewed"

    const fresh = await DestinationSubmission.findById(submission._id);
    expect(fresh.status).toBe('approved');
    const freshDest = await Destination.findById(dest._id);
    expect(freshDest.name).toBe('Concurrently Approved'); // applied exactly once in effect
  });

  test('an approve and a reject racing on the same submission: only one review sticks', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Old' });
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();

    const submission = await DestinationSubmission.create({
      submissionType: 'edit',
      destinationId: dest._id,
      submittedBy: stakeholder._id,
      proposedData: { name: 'Race' },
    });

    const [approveRes, rejectRes] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/destination-submissions/${submission._id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({}),
      request(app)
        .patch(`/api/v1/admin/destination-submissions/${submission._id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reviewNotes: 'racing rejection' }),
    ]);

    const statuses = [approveRes.status, rejectRes.status].sort();
    expect(statuses).toEqual([200, 400]);

    const fresh = await DestinationSubmission.findById(submission._id);
    expect(['approved', 'rejected']).toContain(fresh.status);
    // Whichever won, it must be a single, consistent final state — never both.
  });

  test('rejecting an already-approved submission is rejected (400), never silently succeeds', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination();
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();

    const submission = await DestinationSubmission.create({
      submissionType: 'edit',
      destinationId: dest._id,
      submittedBy: stakeholder._id,
      proposedData: { name: 'X' },
    });

    await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submission._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    const reject = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submission._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'too late' });
    expect(reject.status).toBe(400);
  });
});
