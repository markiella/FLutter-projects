const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const User = require('../models/User');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');

const app = buildApp();

async function createAdmin() {
  const admin = await createUser({ role: 'admin' });
  return { admin, token: tokenFor(admin) };
}

async function assignedStakeholder(destOverrides = {}) {
  const stakeholder = await createUser({ role: 'stakeholder' });
  const dest = await createDestination(destOverrides);
  stakeholder.assignedDestinationId = dest._id;
  await stakeholder.save();
  return { stakeholder, token: tokenFor(stakeholder), dest };
}

describe('Destination submission — full lifecycle', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('submit edit -> pending; public destination content unchanged while pending', async () => {
    const { stakeholder, token, dest } = await assignedStakeholder({ name: 'Old Name', publicationStatus: 'published' });

    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'New Name' } });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('pending');

    const publicRes = await request(app).get(`/api/v1/destinations/${dest.slug}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.name).toBe('Old Name'); // untouched while pending
  });

  test('duplicate pending edit for the same destination is rejected (400, from the partial unique index)', async () => {
    const { token, dest } = await assignedStakeholder();

    const first = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'A' } });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'B' } });
    expect(second.status).toBe(400);
  });

  test('approve edit updates live destination fields; publicationStatus unchanged when already published', async () => {
    const { admin, token: adminToken } = await createAdmin();
    const { token, dest } = await assignedStakeholder({ name: 'Old Name', publicationStatus: 'published' });

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'New Name', description: 'Updated' } });

    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Looks good' });

    expect(approve.status).toBe(200);
    const fresh = await Destination.findById(dest._id);
    expect(fresh.name).toBe('New Name');
    expect(fresh.description).toBe('Updated');
    expect(fresh.publicationStatus).toBe('published'); // never flipped by an edit approval
  });

  test('approve edit leaves a draft destination as draft (admin must still publish separately)', async () => {
    const { token: adminToken } = await createAdmin();
    const { token, dest } = await assignedStakeholder({ publicationStatus: 'draft' });

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'X' } });

    await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    const fresh = await Destination.findById(dest._id);
    expect(fresh.publicationStatus).toBe('draft');
  });

  test('reject with reason: live destination untouched, reason retrievable by the stakeholder', async () => {
    const { token: adminToken } = await createAdmin();
    const { token, dest } = await assignedStakeholder({ name: 'Original' });

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'Rejected Name' } });

    const reject = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Please fix the spelling of the description.' });
    expect(reject.status).toBe(200);

    const fresh = await Destination.findById(dest._id);
    expect(fresh.name).toBe('Original');

    const mine = await request(app)
      .get('/api/v1/stakeholder/my-submissions')
      .set('Authorization', `Bearer ${token}`);
    expect(mine.body.data[0].status).toBe('rejected');
    expect(mine.body.data[0].reviewNotes).toBe('Please fix the spelling of the description.');
  });

  test('reject requires a reviewNotes reason', async () => {
    const { token: adminToken } = await createAdmin();
    const { token, dest } = await assignedStakeholder();
    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'X' } });

    const reject = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(reject.status).toBe(400);
  });

  test('resubmit after rejection: same submission id, back to pending', async () => {
    const { token: adminToken } = await createAdmin();
    const { token, dest } = await assignedStakeholder();

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'First try' } });
    const id = submit.body.data._id;

    await request(app)
      .patch(`/api/v1/admin/destination-submissions/${id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Needs work' });

    const resubmit = await request(app)
      .post(`/api/v1/stakeholder/submissions/${id}/resubmit`)
      .set('Authorization', `Bearer ${token}`)
      .send({ proposedData: { name: 'Second try' } });

    expect(resubmit.status).toBe(200);
    expect(resubmit.body.data._id).toBe(id);
    expect(resubmit.body.data.status).toBe('pending');
    expect(resubmit.body.data.reviewNotes).toBeNull();
  });

  test('approve a create-type submission with no prior assignment: destination created as draft, stakeholder auto-assigned', async () => {
    const { token: adminToken } = await createAdmin();
    const stakeholder = await createUser({ role: 'stakeholder' }); // unassigned
    const token = tokenFor(stakeholder);

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        submissionType: 'create',
        proposedData: {
          name: 'Brand New Spot',
          category: 'Beach',
          location: { municipality: 'Naval' },
          geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
        },
      });
    expect(submit.status).toBe(201);

    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve.status).toBe(200);

    const created = await Destination.findOne({ name: 'Brand New Spot' });
    expect(created).not.toBeNull();
    expect(created.publicationStatus).toBe('draft'); // confirmed decision: not auto-published

    const freshStakeholder = await User.findById(stakeholder._id);
    expect(String(freshStakeholder.assignedDestinationId)).toBe(String(created._id));
  });

  test('approve a create-type submission when the stakeholder already has an assignment: destination created, NOT auto-assigned', async () => {
    const { token: adminToken } = await createAdmin();
    const { stakeholder, dest: existingDest } = await assignedStakeholder(); // already has one

    // Simulate: stakeholder submitted a create proposal while unassigned, but was
    // assigned a destination by the admin before the approval happened.
    const submission = await DestinationSubmission.create({
      submissionType: 'create',
      destinationId: null,
      submittedBy: stakeholder._id,
      proposedData: {
        name: 'Orphan Spot',
        category: 'Waterfalls',
        location: { municipality: 'Naval' },
        geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
      },
    });

    const approve = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submission._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve.status).toBe(200);

    const created = await Destination.findOne({ name: 'Orphan Spot' });
    expect(created).not.toBeNull();

    const freshStakeholder = await User.findById(stakeholder._id);
    expect(String(freshStakeholder.assignedDestinationId)).toBe(String(existingDest._id)); // unchanged
  });

  test('a rejected submission is never publicly visible', async () => {
    const { token: adminToken } = await createAdmin();
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        submissionType: 'create',
        proposedData: {
          name: 'Should Never Appear',
          category: 'Beach',
          location: { municipality: 'Naval' },
          geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
        },
      });

    await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Not needed' });

    const publicList = await request(app).get('/api/v1/destinations');
    const names = publicList.body.data.map((d) => d.name);
    expect(names).not.toContain('Should Never Appear');
  });
});
