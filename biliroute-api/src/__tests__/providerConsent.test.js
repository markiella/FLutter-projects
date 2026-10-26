const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const TransportProvider = require('../models/TransportProvider');

const app = buildApp();

describe('Provider public endpoints — contactConsent gating', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('GET /providers strips contactNumber when consent is false', async () => {
    await TransportProvider.create({
      name: 'No Consent Boats', type: 'Boat', verificationStatus: 'verified',
      contactNumber: '+63-900-000-0000', contactConsent: false,
    });
    const res = await request(app).get('/api/v1/providers');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].contactNumber).toBeNull();
  });

  test('GET /providers keeps contactNumber when consent is true', async () => {
    await TransportProvider.create({
      name: 'Consenting Habal', type: 'Habal-habal', verificationStatus: 'verified',
      contactNumber: '+63-900-111-1111', contactConsent: true,
    });
    const res = await request(app).get('/api/v1/providers');
    expect(res.status).toBe(200);
    expect(res.body.data[0].contactNumber).toBe('+63-900-111-1111');
  });

  test('GET /providers/:id strips contactNumber when consent is false', async () => {
    const p = await TransportProvider.create({
      name: 'No Consent Van', type: 'Van', verificationStatus: 'verified',
      contactNumber: '+63-900-222-2222', contactConsent: false,
    });
    const res = await request(app).get(`/api/v1/providers/${p._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.contactNumber).toBeNull();
  });
});
