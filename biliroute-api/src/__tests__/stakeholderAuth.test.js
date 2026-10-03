const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');

const app = buildApp();

describe('Stakeholder workflow — authorization boundaries', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('tourist is rejected from every admin route', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const token = tokenFor(tourist);

    const paths = [
      ['get', '/api/v1/admin/stakeholders'],
      ['post', '/api/v1/admin/stakeholders'],
      ['get', '/api/v1/admin/destination-submissions'],
      ['patch', '/api/v1/admin/destination-submissions/000000000000000000000000/approve'],
    ];
    for (const [method, path] of paths) {
      const res = await request(app)[method](path).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
  });

  test('tourist is rejected from every stakeholder route', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const token = tokenFor(tourist);

    const paths = [
      ['get', '/api/v1/stakeholder/my-destination'],
      ['get', '/api/v1/stakeholder/my-submissions'],
      ['post', '/api/v1/stakeholder/submissions'],
    ];
    for (const [method, path] of paths) {
      const res = await request(app)[method](path).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
  });

  test('stakeholder is rejected from every admin route', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);

    const res1 = await request(app).get('/api/v1/admin/stakeholders').set('Authorization', `Bearer ${token}`);
    expect(res1.status).toBe(403);

    const res2 = await request(app).get('/api/v1/admin/destination-submissions').set('Authorization', `Bearer ${token}`);
    expect(res2.status).toBe(403);
  });

  test('stakeholder cannot submit an edit for a destination that is not their own', async () => {
    const ownerA = await createUser({ role: 'stakeholder' });
    const destA = await createDestination();
    ownerA.assignedDestinationId = destA._id;
    await ownerA.save();

    const otherDest = await createDestination();
    const stakeholderB = await createUser({ role: 'stakeholder' }); // unassigned
    const tokenB = tokenFor(stakeholderB);

    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ submissionType: 'edit', destinationId: String(otherDest._id), proposedData: { name: 'Hacked' } });

    expect(res.status).toBe(403);
  });

  test('stakeholder cannot submit an edit for another stakeholder\'s own assigned destination', async () => {
    const ownerA = await createUser({ role: 'stakeholder' });
    const destA = await createDestination();
    ownerA.assignedDestinationId = destA._id;
    await ownerA.save();

    const stakeholderB = await createUser({ role: 'stakeholder' });
    const destB = await createDestination();
    stakeholderB.assignedDestinationId = destB._id;
    await stakeholderB.save();
    const tokenB = tokenFor(stakeholderB);

    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ submissionType: 'edit', destinationId: String(destA._id), proposedData: { name: 'Hacked' } });

    expect(res.status).toBe(403);
  });

  test('stakeholder cannot change their own role or verification via any request body field', async () => {
    // There is no endpoint that accepts role/assignedDestinationId/accountStatus
    // from a stakeholder-authenticated request body at all — confirm the only
    // stakeholder-accessible write endpoints (submit/resubmit) ignore such fields
    // even if a client sends them, because they only ever touch DestinationSubmission,
    // never User.
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);

    await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        submissionType: 'create',
        proposedData: { name: 'X', category: 'Beach' },
        role: 'admin', // attempted privilege escalation
        accountStatus: 'active',
      });

    const fresh = await require('../models/User').findById(stakeholder._id);
    expect(fresh.role).toBe('stakeholder');
    expect(fresh.accountStatus).toBe('active');
  });

  test('there is no route allowing a stakeholder to approve any submission (self or otherwise)', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);
    const dest = await createDestination();
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();

    const DestinationSubmission = require('../models/DestinationSubmission');
    const submission = await DestinationSubmission.create({
      submissionType: 'edit',
      destinationId: dest._id,
      submittedBy: stakeholder._id,
      proposedData: { name: 'New Name' },
    });

    const res = await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submission._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(403); // blocked at the router level — restrictTo('admin')
  });

  test('a stakeholder cannot self-assign a destination — no such endpoint exists for their role', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);
    const dest = await createDestination();

    // The only assign endpoint is admin-only; hitting it as a stakeholder is 403.
    const res = await request(app)
      .patch(`/api/v1/admin/stakeholders/${stakeholder._id}/assign-destination`)
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: String(dest._id) });
    expect(res.status).toBe(403);
  });

  test('suspended stakeholder is rejected by protect (403) even with a valid token', async () => {
    const stakeholder = await createUser({ role: 'stakeholder', accountStatus: 'suspended' });
    const token = tokenFor(stakeholder);

    const res = await request(app)
      .get('/api/v1/stakeholder/my-destination')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  test('suspended stakeholder cannot log in', async () => {
    const passwordHash = await require('bcryptjs').hash('Password123!', 10);
    const stakeholder = await createUser({ role: 'stakeholder', accountStatus: 'suspended', passwordHash });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: stakeholder.email, password: 'Password123!' });
    expect(res.status).toBe(403);
  });
});
