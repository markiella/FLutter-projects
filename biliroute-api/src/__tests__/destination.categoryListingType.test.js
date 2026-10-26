const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');

const app = buildApp();

const baseDoc = (overrides = {}) => ({
  slug: `dest-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
  name: 'Test Place',
  location: { municipality: 'Naval' },
  geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
  ...overrides,
});

describe('Destination — listingType-conditional category', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  // ─── Model-level validation ─────────────────────────────────────────────────

  test('listingType defaults to Go when omitted', async () => {
    const d = await Destination.create(baseDoc({ category: 'Beach' }));
    expect(d.listingType).toBe('Go');
  });

  test('a Go category is valid for listingType Go, invalid for Eat/Stay', async () => {
    await Destination.create(baseDoc({ listingType: 'Go', category: 'Islands' }));
    await expect(Destination.create(baseDoc({ listingType: 'Eat', category: 'Islands' }))).rejects.toThrow();
    await expect(Destination.create(baseDoc({ listingType: 'Stay', category: 'Islands' }))).rejects.toThrow();
  });

  test('an Eat category is valid for listingType Eat, invalid for Go/Stay', async () => {
    await Destination.create(baseDoc({ listingType: 'Eat', category: 'Carinderia' }));
    await expect(Destination.create(baseDoc({ listingType: 'Go', category: 'Carinderia' }))).rejects.toThrow();
    await expect(Destination.create(baseDoc({ listingType: 'Stay', category: 'Carinderia' }))).rejects.toThrow();
  });

  test('a Stay category is valid for listingType Stay, invalid for Go/Eat', async () => {
    await Destination.create(baseDoc({ listingType: 'Stay', category: 'Resort' }));
    await expect(Destination.create(baseDoc({ listingType: 'Go', category: 'Resort' }))).rejects.toThrow();
    await expect(Destination.create(baseDoc({ listingType: 'Eat', category: 'Resort' }))).rejects.toThrow();
  });

  // ─── PATCH / findOneAndUpdate cross-field validation ────────────────────────

  test('PATCH: changing only category on an Eat destination to a Go-only value is rejected', async () => {
    const d = await Destination.create(baseDoc({ listingType: 'Eat', category: 'Cafe' }));
    await expect(
      Destination.findOneAndUpdate({ _id: d._id }, { $set: { category: 'Islands' } }, { runValidators: true })
    ).rejects.toThrow();
  });

  test('PATCH: changing listingType and category together to a matching valid pair succeeds', async () => {
    const d = await Destination.create(baseDoc({ listingType: 'Go', category: 'Beach' }));
    const updated = await Destination.findOneAndUpdate(
      { _id: d._id },
      { $set: { listingType: 'Eat', category: 'Restaurant' } },
      { new: true, runValidators: true }
    );
    expect(updated.listingType).toBe('Eat');
    expect(updated.category).toBe('Restaurant');
  });

  test('PATCH: a category-only change that stays valid against the existing listingType succeeds', async () => {
    const d = await Destination.create(baseDoc({ listingType: 'Go', category: 'Beach' }));
    const updated = await Destination.findOneAndUpdate(
      { _id: d._id },
      { $set: { category: 'Hiking' } },
      { new: true, runValidators: true }
    );
    expect(updated.category).toBe('Hiking');
  });

  // ─── HTTP ────────────────────────────────────────────────────────────────────

  test('POST /destinations rejects a mismatched listingType/category pair with 400', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app)
      .post('/api/v1/destinations')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send(baseDoc({ listingType: 'Eat', category: 'Islands' }));
    expect(res.status).toBe(400);
  });

  test('POST /destinations accepts a valid Eat listing', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app)
      .post('/api/v1/destinations')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send(baseDoc({ listingType: 'Eat', category: 'Bakery' }));
    expect(res.status).toBe(201);
    expect(res.body.data.listingType).toBe('Eat');
  });

  test('GET /destinations (no listingType param) only returns Go listings, even when Eat/Stay destinations are published', async () => {
    await createDestination({ name: 'Go One', category: 'Beach', listingType: 'Go', publicationStatus: 'published' });
    await createDestination({ name: 'Eat One', category: 'Cafe', listingType: 'Eat', publicationStatus: 'published' });
    await createDestination({ name: 'Stay One', category: 'Hotel', listingType: 'Stay', publicationStatus: 'published' });

    const res = await request(app).get('/api/v1/destinations');
    expect(res.status).toBe(200);
    const names = res.body.data.map((d) => d.name);
    expect(names).toContain('Go One');
    expect(names).not.toContain('Eat One');
    expect(names).not.toContain('Stay One');
  });

  test('GET /destinations?listingType=Eat returns only Eat listings', async () => {
    await createDestination({ name: 'Go Two', category: 'Beach', listingType: 'Go', publicationStatus: 'published' });
    await createDestination({ name: 'Eat Two', category: 'Cafe', listingType: 'Eat', publicationStatus: 'published' });

    const res = await request(app).get('/api/v1/destinations').query({ listingType: 'Eat' });
    expect(res.status).toBe(200);
    const names = res.body.data.map((d) => d.name);
    expect(names).toEqual(['Eat Two']);
  });

  test('GET /destinations/admin/all?listingType=Stay filters correctly', async () => {
    const admin = await createUser({ role: 'admin' });
    await createDestination({ name: 'Admin Go', category: 'Beach', listingType: 'Go' });
    await createDestination({ name: 'Admin Stay', category: 'Lodge', listingType: 'Stay' });

    const res = await request(app)
      .get('/api/v1/destinations/admin/all')
      .query({ listingType: 'Stay' })
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((d) => d.name)).toEqual(['Admin Stay']);
  });

  // ─── DestinationSubmission regression ───────────────────────────────────────

  test('a stakeholder can propose a non-legacy category for their (already Eat-type) destination — previously rejected under the old 6-value enum regardless of listingType', async () => {
    const stakeholder = await createUser({ role: 'stakeholder' });
    const dest = await createDestination({ publicationStatus: 'published', listingType: 'Eat', category: 'Restaurant' });
    stakeholder.assignedDestinationId = dest._id;
    await stakeholder.save();

    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${tokenFor(stakeholder)}`)
      .send({
        submissionType: 'edit',
        destinationId: String(dest._id),
        proposedData: { category: 'Carinderia' },
      });
    expect(res.status).toBe(201);
    expect(res.body.data.proposedData.category).toBe('Carinderia');
  });
});
