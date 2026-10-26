const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');

const app = buildApp();

describe('Admin dashboard — GET /admin/analytics', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('rejects non-admin callers', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const res = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${tokenFor(tourist)}`);
    expect(res.status).toBe(403);
  });

  test('rejects unauthenticated callers', async () => {
    const res = await request(app).get('/api/v1/admin/analytics');
    expect(res.status).toBe(401);
  });

  test('returns real municipality/category breakdowns computed from live destinations', async () => {
    const admin = await createUser({ role: 'admin' });
    await createDestination({ location: { municipality: 'Naval' }, category: 'Islands' });
    await createDestination({ location: { municipality: 'Naval' }, category: 'Islands' });
    await createDestination({ location: { municipality: 'Kawayan' }, category: 'Beach' });

    const res = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);

    expect(res.status).toBe(200);
    const { data } = res.body;

    const naval = data.destinationsByMunicipality.find((r) => r.label === 'Naval');
    const kawayan = data.destinationsByMunicipality.find((r) => r.label === 'Kawayan');
    expect(naval.count).toBe(2);
    expect(kawayan.count).toBe(1);

    const island = data.destinationsByCategory.find((r) => r.label === 'Islands');
    expect(island.count).toBe(2);

    // Shape sanity — every section the dashboard renders must be present, even when empty.
    expect(Array.isArray(data.routesByType)).toBe(true);
    expect(Array.isArray(data.transportModeUsage)).toBe(true);
    expect(Array.isArray(data.advisoriesBySeverity)).toBe(true);
    expect(Array.isArray(data.usersByRole)).toBe(true);
    expect(Array.isArray(data.providersByVerification)).toBe(true);
    expect(Array.isArray(data.queriesByTransportType)).toBe(true);
    expect(Array.isArray(data.queriesLast7Days)).toBe(true);
    expect(data.reviews).toEqual({ totalReviews: 0, averageRating: 0 });
    expect(typeof data.generatedAt).toBe('string');
  });
});
