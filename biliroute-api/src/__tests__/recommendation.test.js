const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const Advisory = require('../models/Advisory');
const TransportSchedule = require('../models/TransportSchedule');
const TransportProvider = require('../models/TransportProvider');
const { findRankedRoutes } = require('../services/recommendation.service');

const app = buildApp();

function makeRoute(overrides = {}) {
  const n = Date.now() + Math.floor(Math.random() * 100000);
  return {
    routeId: `direct-${n}`,
    label: 'Alternative',
    originName: 'Naval',
    totalFarePHP: 40,
    totalDurationMinutes: 30,
    numberOfTransfers: 1,
    routeType: 'Land',
    steps: [{ sequence: 1, fromName: 'Naval', toName: 'Somewhere', transportMode: 'Multicab', farePHP: 40, durationMinutes: 30 }],
    ...overrides,
  };
}

describe('findRankedRoutes (F9 — no preference scoring, shortest-time-first ranking)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('returns [] when no route exists for the (originName, destinationId) pair', async () => {
    const dest = await createDestination();
    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result).toEqual([]);
  });

  test('ranks by shortest total duration first', async () => {
    const dest = await createDestination();
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      totalDurationMinutes: 90, numberOfTransfers: 0,
    }));
    const fastest = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      totalDurationMinutes: 25, numberOfTransfers: 3,
    }));

    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result).toHaveLength(2);
    expect(result[0]._id.toString()).toBe(fastest._id.toString());
    expect(result[0].totalDurationMinutes).toBe(25);
  });

  test('ties on duration are broken by lower fare, then fewer transfers', async () => {
    const dest = await createDestination();
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      totalDurationMinutes: 60, totalFarePHP: 100, numberOfTransfers: 0,
    }));
    const cheapest = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      totalDurationMinutes: 60, totalFarePHP: 50, numberOfTransfers: 2,
    }));

    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result[0]._id.toString()).toBe(cheapest._id.toString());
  });

  test('a route with a Critical active advisory is excluded', async () => {
    const dest = await createDestination();
    const blocked = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name, totalDurationMinutes: 10,
    }));
    const fallback = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name, totalDurationMinutes: 50,
    }));
    await Advisory.create({
      title: 'Sea closure', message: 'Blocked', category: 'Sea Condition', severity: 'Critical',
      affectedRouteIds: [blocked._id], effectiveFrom: new Date(Date.now() - 1000),
      expiresAt: new Date(Date.now() + 86400000), isActive: true,
    });

    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result).toHaveLength(1);
    expect(result[0]._id.toString()).toBe(fallback._id.toString());
  });

  test('an unavailable route is excluded', async () => {
    const dest = await createDestination();
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name, isAvailable: false,
    }));
    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result).toEqual([]);
  });

  // ─── F7/F9: travel-date schedule exclusion ───────────────────────────────────

  test('a route whose only step runs on a fixed schedule is excluded on a day not in operatingDays', async () => {
    const dest = await createDestination();
    const provider = await TransportProvider.create({ name: 'Boat Co', type: 'Boat' });
    const route = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name, transportModes: ['Boat'],
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Boat', farePHP: 100, durationMinutes: 60, providerId: provider._id }],
    }));
    const schedule = await TransportSchedule.create({
      providerId: provider._id, routeId: route._id, routeStepSequence: 1, transportMode: 'Boat',
      estimatedDurationMinutes: 60, operatingDays: ['Monday', 'Wednesday', 'Friday'],
    });
    route.steps[0].scheduleId = schedule._id;
    await route.save();

    // 2026-10-13 is a Tuesday — not in the schedule's operating days.
    const tuesday = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id, travelDate: '2026-10-13' });
    expect(tuesday).toEqual([]);

    // 2026-10-12 is a Monday — in the schedule's operating days.
    const monday = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id, travelDate: '2026-10-12' });
    expect(monday).toHaveLength(1);
  });

  test('a step with no scheduleId (on-demand mode) is never excluded by travelDate', async () => {
    const dest = await createDestination();
    await Route.create(makeRoute({ destinationId: dest._id, destinationName: dest.name }));
    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id, travelDate: '2026-10-13' });
    expect(result).toHaveLength(1);
  });

  test('a seasonal schedule outside its months excludes the route', async () => {
    const dest = await createDestination();
    const provider = await TransportProvider.create({ name: 'Seasonal Boat', type: 'Boat' });
    const route = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Boat', farePHP: 100, durationMinutes: 60, providerId: provider._id }],
    }));
    const schedule = await TransportSchedule.create({
      providerId: provider._id, routeId: route._id, routeStepSequence: 1, transportMode: 'Boat',
      estimatedDurationMinutes: 60, isSeasonalOnly: true, seasonalMonths: [12, 1, 2],
    });
    route.steps[0].scheduleId = schedule._id;
    await route.save();

    // July (month 7) is outside [12,1,2].
    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id, travelDate: '2026-07-15' });
    expect(result).toEqual([]);
  });

  // ─── Provider verification / contact consent gating ──────────────────────────

  test('providerVerified is true only for a verified provider; contact number is included only with consent', async () => {
    const dest = await createDestination();
    const verifiedWithConsent = await TransportProvider.create({
      name: 'Consented Co', type: 'Multicab', verificationStatus: 'verified',
      contactNumber: '09170000000', contactConsent: true,
    });
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Multicab', farePHP: 40, durationMinutes: 30, providerId: verifiedWithConsent._id }],
    }));

    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result[0].steps[0].providerVerified).toBe(true);
    expect(result[0].steps[0].providerContactNumber).toBe('09170000000');
  });

  test('an unverified provider or one without consent never exposes its contact number', async () => {
    const dest = await createDestination();
    const noConsent = await TransportProvider.create({
      name: 'No Consent Co', type: 'Multicab', verificationStatus: 'verified',
      contactNumber: '09171111111', contactConsent: false,
    });
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Multicab', farePHP: 40, durationMinutes: 30, providerId: noConsent._id }],
    }));

    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result[0].steps[0].providerVerified).toBe(true);
    expect(result[0].steps[0].providerContactNumber).toBeNull();
  });

  // ─── fareIsVariable ───────────────────────────────────────────────────────────

  test('fareIsVariable is true when any step is marked fareIsNegotiable', async () => {
    const dest = await createDestination();
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Habal-habal', farePHP: 80, durationMinutes: 20, fareIsNegotiable: true }],
    }));
    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result[0].fareIsVariable).toBe(true);
  });

  test('fareIsVariable is false when every step is explicitly marked fixed', async () => {
    // fareIsNegotiable now defaults to true (fuel prices move too often for a fixed printed fare
    // to stay honest) — this test covers the opt-out case: a genuinely fixed, regulated fare.
    const dest = await createDestination();
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      steps: [{ sequence: 1, fromName: 'Naval', toName: dest.name, transportMode: 'Habal-habal', farePHP: 80, durationMinutes: 20, fareIsNegotiable: false }],
    }));
    const result = await findRankedRoutes({ originName: 'Naval', destinationId: dest._id });
    expect(result[0].fareIsVariable).toBe(false);
  });

  // ─── HTTP endpoint ────────────────────────────────────────────────────────────

  test('GET /recommendations/direct — 400 when originName or destinationId missing', async () => {
    expect((await request(app).get('/api/v1/recommendations/direct')).status).toBe(400);
    expect((await request(app).get('/api/v1/recommendations/direct').query({ originName: 'Naval' })).status).toBe(400);
  });

  test('GET /recommendations/direct — data is always an array, best route first', async () => {
    const dest = await createDestination();
    const best = await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name, totalDurationMinutes: 20,
    }));
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name, totalDurationMinutes: 80,
    }));

    const res = await request(app)
      .get('/api/v1/recommendations/direct')
      .query({ originName: 'Naval', destinationId: String(dest._id) });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]._id).toBe(String(best._id));
  });

  test('GET /recommendations/direct — 200 with data:[] (not a 404) when nothing feasible exists', async () => {
    const dest = await createDestination();
    const res = await request(app)
      .get('/api/v1/recommendations/direct')
      .query({ originName: 'Naval', destinationId: String(dest._id) });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
  });
});

describe('F15 — usage logging on GET /recommendations/direct', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('a search is logged without storing any GPS position', async () => {
    const RouteQuery = require('../models/RouteQuery');
    const dest = await createDestination();
    await Route.create(makeRoute({ destinationId: dest._id, destinationName: dest.name }));

    await request(app)
      .get('/api/v1/recommendations/direct')
      .query({ originName: 'Naval', destinationId: String(dest._id), travelDate: '2026-10-12' });

    const logged = await RouteQuery.findOne({ destinationId: dest._id });
    expect(logged).not.toBeNull();
    expect(logged.originName).toBe('Naval');
    expect(logged.transportType).toBe('commute');
    expect(logged.userId).toBeNull();
    expect(logged.destinationName).toBe(dest.name);
    // No latitude/longitude field exists on the schema at all — never even has the chance to store one.
    expect(logged.toObject().latitude).toBeUndefined();
    expect(logged.toObject().longitude).toBeUndefined();
  });
});
