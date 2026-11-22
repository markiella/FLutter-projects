const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const TransportProvider = require('../models/TransportProvider');

const app = buildApp();

function makeRoute(overrides = {}) {
  const n = Date.now() + Math.floor(Math.random() * 100000);
  return {
    routeId: `sea-${n}`,
    label: 'Alternative',
    originName: 'Naval',
    totalFarePHP: 40,
    totalDurationMinutes: 30,
    numberOfTransfers: 0,
    routeType: 'Land',
    hasSeaTravel: false,
    steps: [{ sequence: 1, fromName: 'Naval', toName: 'Somewhere', transportMode: 'Multicab', farePHP: 40, durationMinutes: 30 }],
    ...overrides,
  };
}

describe('GET /destinations/:id/sea-crossing (F11 — Personal Transportation sea-crossing detection)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('a land-only destination reports requiresSeaCrossing: false', async () => {
    const dest = await createDestination();
    await Route.create(makeRoute({ destinationId: dest._id, destinationName: dest.name }));

    const res = await request(app).get(`/api/v1/destinations/${dest._id}/sea-crossing`);
    expect(res.status).toBe(200);
    expect(res.body.data.requiresSeaCrossing).toBe(false);
  });

  test('a destination with no route at all reports requiresSeaCrossing: false (not a 404)', async () => {
    const dest = await createDestination();
    const res = await request(app).get(`/api/v1/destinations/${dest._id}/sea-crossing`);
    expect(res.status).toBe(200);
    expect(res.body.data.requiresSeaCrossing).toBe(false);
  });

  test('an island destination (no origin given) returns the boat leg fare/duration/port', async () => {
    const dest = await createDestination({ island: 'Higatangan' });
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      routeType: 'Sea', hasSeaTravel: true,
      steps: [
        { sequence: 1, fromName: 'Naval', toName: 'Kawayan Port', transportMode: 'Multicab', farePHP: 30, durationMinutes: 40 },
        { sequence: 2, fromName: 'Kawayan Port', toName: dest.name, transportMode: 'Boat Charter', farePHP: 500, durationMinutes: 45, fareIsNegotiable: true },
      ],
    }));

    const res = await request(app).get(`/api/v1/destinations/${dest._id}/sea-crossing`);
    expect(res.status).toBe(200);
    expect(res.body.data.requiresSeaCrossing).toBe(true);
    expect(res.body.data.portName).toBe('Kawayan Port');
    expect(res.body.data.legs).toHaveLength(1);
    expect(res.body.data.legs[0].transportMode).toBe('Boat Charter');
    expect(res.body.data.legs[0].fareIsNegotiable).toBe(true);
    expect(res.body.data.legs[0].farePHP).toBe(500);
  });

  test('provider contact number is included only with recorded consent, same gating as findRankedRoutes', async () => {
    const dest = await createDestination({ island: 'Higatangan' });
    const provider = await TransportProvider.create({
      name: 'Boat Op', type: 'Boat', verificationStatus: 'verified',
      contactNumber: '09170000001', contactConsent: true,
    });
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      routeType: 'Sea', hasSeaTravel: true,
      steps: [{ sequence: 1, fromName: 'Port', toName: dest.name, transportMode: 'Boat', farePHP: 100, durationMinutes: 30, providerId: provider._id }],
    }));

    const res = await request(app).get(`/api/v1/destinations/${dest._id}/sea-crossing`);
    expect(res.body.data.legs[0].providerVerified).toBe(true);
    expect(res.body.data.legs[0].providerContactNumber).toBe('09170000001');
  });

  test('an inactive or unavailable sea route is never used for the legs', async () => {
    const dest = await createDestination({ island: 'Higatangan' });
    await Route.create(makeRoute({
      destinationId: dest._id, destinationName: dest.name,
      routeType: 'Sea', hasSeaTravel: true, isAvailable: false,
      steps: [{ sequence: 1, fromName: 'Port', toName: dest.name, transportMode: 'Boat', farePHP: 100, durationMinutes: 30 }],
    }));

    const res = await request(app).get(`/api/v1/destinations/${dest._id}/sea-crossing`);
    expect(res.body.data.requiresSeaCrossing).toBe(true); // still an island
    expect(res.body.data.legs).toEqual([]);
    expect(res.body.data.portName).toBeNull();
  });
});
