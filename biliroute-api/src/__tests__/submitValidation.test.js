const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');

const app = buildApp();

async function assignedStakeholder() {
  const stakeholder = await createUser({ role: 'stakeholder' });
  const dest = await createDestination({ location: { municipality: 'Naval', barangay: 'Old' } });
  stakeholder.assignedDestinationId = dest._id;
  await stakeholder.save();
  return { stakeholder, dest, token: tokenFor(stakeholder) };
}

describe('Proposals are validated (fully merged) at submit and resubmit time', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('an edit that would blank the required municipality is rejected up front with a clear 400', async () => {
    const { dest, token } = await assignedStakeholder();
    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { location: { municipality: '' } } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid/i);
    expect(res.body.errors.map((e) => e.field).join(' ')).toMatch(/municipality/);
    expect(await DestinationSubmission.countDocuments()).toBe(0); // nothing stored
  });

  test('a barangay-only edit is valid (merged with the existing municipality) and approvable', async () => {
    const admin = await createUser({ role: 'admin' });
    const { dest, token } = await assignedStakeholder();
    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { location: { barangay: 'New' } } });
    expect(submit.status).toBe(201);

    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({});
    expect(approve.status).toBe(200);
    const fresh = await Destination.findById(dest._id);
    expect(fresh.location.municipality).toBe('Naval');
    expect(fresh.location.barangay).toBe('New');
  });

  test('an edit that proposes nothing is rejected', async () => {
    const { dest, token } = await assignedStakeholder();
    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { verificationStatus: 'verified' } });
    expect(res.status).toBe(400); // whitelisted away -> nothing left to propose
  });

  test('a negative fee is rejected at submit time', async () => {
    const { dest, token } = await assignedStakeholder();
    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { fees: { entrance: -5 } } });
    expect(res.status).toBe(400);
  });

  test('a create proposal missing required destination fields is rejected at submit time', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${tokenFor(stakeholder)}`)
      .send({ submissionType: 'create', proposedData: { name: 'No Location Or GPS', category: 'Beach' } });
    expect(res.status).toBe(400);
    const fields = res.body.errors.map((e) => e.field).join(' ');
    expect(fields).toMatch(/geoJson/);
    expect(fields).toMatch(/location/);
    expect(await DestinationSubmission.countDocuments()).toBe(0);
  });

  test('a complete create proposal is accepted', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${tokenFor(stakeholder)}`)
      .send({
        submissionType: 'create',
        proposedData: { name: 'Complete', category: 'Beach', location: { municipality: 'Naval' }, geoJson: { type: 'Point', coordinates: [124.4, 11.6] } },
      });
    expect(res.status).toBe(201);
  });

  test('resubmit with an invalid merged proposal is rejected and the submission stays rejected', async () => {
    const { dest, token, stakeholder } = await assignedStakeholder();
    const rejected = await DestinationSubmission.create({
      submissionType: 'edit', destinationId: dest._id, submittedBy: stakeholder._id,
      proposedData: { name: 'old' }, status: 'rejected', reviewNotes: 'fix it',
    });
    const res = await request(app)
      .post(`/api/v1/stakeholder/submissions/${rejected._id}/resubmit`)
      .set('Authorization', `Bearer ${token}`)
      .send({ proposedData: { location: { municipality: '' } } });
    expect(res.status).toBe(400);
    const fresh = await DestinationSubmission.findById(rejected._id);
    expect(fresh.status).toBe('rejected');
    expect(fresh.reviewNotes).toBe('fix it');
  });

  test('resubmit with a valid proposal goes back to pending', async () => {
    const { dest, token, stakeholder } = await assignedStakeholder();
    const rejected = await DestinationSubmission.create({
      submissionType: 'edit', destinationId: dest._id, submittedBy: stakeholder._id,
      proposedData: { name: 'old' }, status: 'rejected', reviewNotes: 'fix it',
    });
    const res = await request(app)
      .post(`/api/v1/stakeholder/submissions/${rejected._id}/resubmit`)
      .set('Authorization', `Bearer ${token}`)
      .send({ proposedData: { description: 'better' } });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('pending');
  });
});
