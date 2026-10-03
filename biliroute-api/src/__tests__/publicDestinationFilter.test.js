const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');

const app = buildApp();

/**
 * Regression guard for the Flutter tourist app's "zero changes needed"
 * assumption: this feature must never leak pending/rejected submission data,
 * or an unpublished 'create' result, through the public destination reads.
 */
describe('Public destination endpoints never leak submission/draft data', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('a pending edit does not appear in GET /destinations or GET /destinations/:slug', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ name: 'Public Name', publicationStatus: 'published' });
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();
    const token = tokenFor(stakeholder);

    await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData: { name: 'Pending Name' } });

    const bySlug = await request(app).get(`/api/v1/destinations/${dest.slug}`);
    expect(bySlug.body.data.name).toBe('Public Name');
    expect(bySlug.body.data.proposedData).toBeUndefined();

    const list = await request(app).get('/api/v1/destinations');
    const found = list.body.data.find((d) => d.slug === dest.slug);
    expect(found.name).toBe('Public Name');
  });

  test('an approved-but-still-draft new destination does not appear publicly until explicitly published', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        submissionType: 'create',
        proposedData: {
          name: 'Freshly Approved',
          category: 'Beach',
          location: { municipality: 'Naval' },
          geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
        },
      });

    await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    const list = await request(app).get('/api/v1/destinations');
    const names = list.body.data.map((d) => d.name);
    expect(names).not.toContain('Freshly Approved'); // still draft — not published yet

    // Now the admin explicitly publishes it, via the existing endpoint.
    const created = await require('../models/Destination').findOne({ name: 'Freshly Approved' });
    await request(app)
      .patch(`/api/v1/destinations/${created._id}/publish`)
      .set('Authorization', `Bearer ${adminToken}`);

    const list2 = await request(app).get('/api/v1/destinations');
    expect(list2.body.data.map((d) => d.name)).toContain('Freshly Approved');
  });

  test('a rejected create-type submission never becomes visible', async () => {
    const admin = await createUser({ role: 'admin' });
    const adminToken = tokenFor(admin);
    const stakeholder = await createUser({ role: 'stakeholder' });
    const token = tokenFor(stakeholder);

    const submit = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        submissionType: 'create',
        proposedData: { name: 'Never Public', category: 'Beach', location: { municipality: 'Naval' }, geoJson: { type: 'Point', coordinates: [124.4, 11.6] } },
      });

    await request(app)
      .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'no' });

    const list = await request(app).get('/api/v1/destinations');
    expect(list.body.data.map((d) => d.name)).not.toContain('Never Public');

    const found = await require('../models/Destination').findOne({ name: 'Never Public' });
    expect(found).toBeNull(); // a rejected 'create' never even creates a Destination doc
  });
  test('an INTERRUPTED create approval (draft created, submission still pending) is never public', async () => {
    const admin = await createUser({ role: 'admin' });
    const stakeholder = await createUser({ role: 'stakeholder' });
    const DestinationSubmission = require('../models/DestinationSubmission');
    const sub = await DestinationSubmission.create({
      submissionType: 'create', submittedBy: stakeholder._id,
      proposedData: { name: 'Interrupted Spot', category: 'Beach', location: { municipality: 'Naval' }, geoJson: { type: 'Point', coordinates: [124.4, 11.6] } },
    });

    // Fail the finalize step so a draft destination exists but the approval never completes.
    const orig = DestinationSubmission.findOneAndUpdate;
    let armed = true;
    jest.spyOn(DestinationSubmission, 'findOneAndUpdate').mockImplementation(function (f, update, ...rest) {
      if (armed && update && update.$set && update.$set.status === 'approved') { armed = false; return Promise.reject(new Error('interrupted')); }
      return orig.call(this, f, update, ...rest);
    });
    const res = await request(app).patch(`/api/v1/admin/destination-submissions/${sub._id}/approve`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`).send({});
    jest.restoreAllMocks();
    expect(res.status).toBe(500);

    const created = await require('../models/Destination').findOne({ name: 'Interrupted Spot' });
    expect(created.publicationStatus).toBe('draft');
    const list = await request(app).get('/api/v1/destinations');
    expect(list.body.data.map((d) => d.name)).not.toContain('Interrupted Spot');
    const bySlug = await request(app).get(`/api/v1/destinations/${created.slug}`);
    expect(bySlug.status).toBe(404);
    const byCategory = await request(app).get('/api/v1/destinations/category/Beach');
    expect(byCategory.body.data.map((d) => d.name)).not.toContain('Interrupted Spot');
  });

  test('existing public API contract is unchanged: envelope, published-only, rating-then-name order, no submission fields', async () => {
    await createDestination({ name: 'Bravo', rating: 4, publicationStatus: 'published' });
    await createDestination({ name: 'Alpha', rating: 4, publicationStatus: 'published' });
    await createDestination({ name: 'Top', rating: 5, publicationStatus: 'published' });
    await createDestination({ name: 'Hidden Draft', publicationStatus: 'draft' });
    await createDestination({ name: 'Old Archived', publicationStatus: 'archived' });

    const res = await request(app).get('/api/v1/destinations');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(3);
    expect(res.body.data.map((d) => d.name)).toEqual(['Top', 'Alpha', 'Bravo']);
    for (const d of res.body.data) {
      expect(d.proposedData).toBeUndefined();
      expect(d.approvalClaim).toBeUndefined();
      expect(d.assignedDestinationId).toBeUndefined();
      expect(d.publicationStatus).toBe('published');
    }
  });
});
