const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const NetworkLeg = require('../models/NetworkLeg');
const TravelGateway = require('../models/TravelGateway');
const EmergencyContact = require('../models/EmergencyContact');
const ContentPage = require('../models/ContentPage');
const LegSchedule = require('../models/LegSchedule');
const TransportProvider = require('../models/TransportProvider');

const app = buildApp();
let admin;
const get = () => request(app).get('/api/v1/admin/data-health').set('Authorization', `Bearer ${tokenFor(admin)}`);
const byId = (res, id) => res.body.data.checks.find((c) => c.id === id);

describe('Admin data health: what a tourist would still see as a placeholder, draft or gap', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => { admin = await createUser({ role: 'admin' }); });
  afterEach(async () => { await db.clear(); });

  test('an empty system has nothing to report', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toMatchObject({ high: 0, low: 0 });
    // The only thing an empty system can report is that there is no road network yet.
    expect(res.body.data.checks.filter((c) => c.status === 'attention').every((c) => c.id.startsWith('network') || c.id === 'unreachable-destinations')).toBe(true);
    expect(res.body.data.checks.length).toBeGreaterThanOrEqual(12);
    expect(res.body.data.checks.every((c) => c.fix && c.fix.path.startsWith('/'))).toBe(true);
  });

  test('finds each kind of placeholder, with what and where to fix it', async () => {
    const dest = await createDestination({ name: 'Draft Falls', publicationStatus: 'draft' });
    await Route.create({
      routeId: 'r-zero', label: 'Recommended', originName: 'Naval', destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 0, totalDurationMinutes: 20, numberOfTransfers: 0, routeType: 'Land',
      steps: [
        { sequence: 1, fromName: 'Naval', toName: 'Kawayan', transportMode: 'Multicab', farePHP: 0, durationMinutes: 20 },
        { sequence: 2, fromName: 'Kawayan', toName: dest.name, transportMode: 'Habal-habal', farePHP: 0, durationMinutes: 5 }, // pakyaw: fine
      ],
    });
    await TravelGateway.create({ name: 'From Tacloban', steps: [{ mode: 'Van', fromName: 'Tacloban', toName: 'Naval' }], tips: ['Draft — check times.'] });
    await EmergencyContact.create({ name: 'Coast Guard Biliran', category: 'Coast Guard', phone: '' });
    await EmergencyContact.create({ name: 'Hotline', category: 'National Hotline', phone: '911' });
    await ContentPage.create({ slug: 'privacy', title: 'Privacy Policy', body: 'Not published yet.' });
    await LegSchedule.create({ fromName: 'Naval Port', toName: 'Higatangan Port', departureTimes: ['10:00'] });
    await TransportProvider.create({ name: 'Someone', type: 'Habal-habal', verificationStatus: 'verified', notes: 'Test' });
    await NetworkLeg.create({ legId: 'S99', kind: 'spur', fromName: 'A', toName: 'B', needsReview: true, geometry: { type: 'LineString', coordinates: [[124.4, 11.5], [124.41, 11.51]] } });

    const res = await get();
    expect(byId(res, 'placeholder-fares')).toMatchObject({ status: 'attention', count: 1, severity: 'high', fix: { path: '/routes' } });
    expect(byId(res, 'placeholder-fares').items[0]).toBe('Naval → Kawayan (Multicab) · 1 route'); // the habal-habal ₱0 is a pakyaw, not listed
    expect(byId(res, 'draft-guides').items).toEqual(['From Tacloban']);
    expect(byId(res, 'emergency-numbers').items).toEqual(['Coast Guard Biliran (Coast Guard)']);
    expect(byId(res, 'legal-pages').items[0]).toMatch(/Privacy Policy: \d+ characters/);
    expect(byId(res, 'test-records').items[0]).toMatch(/^Someone \(Habal-habal, verified\)/);
    expect(byId(res, 'provisional-schedules').items).toEqual(['Naval Port → Higatangan Port']);
    expect(byId(res, 'legs-needing-review').items[0]).toMatch(/^S99:/);
    expect(byId(res, 'no-photos').items).toEqual([]); // a draft is not published, so it is not in this list
    expect(byId(res, 'unpublished-destinations').items[0]).toMatch(/Draft Falls \(draft\)/);
    expect(res.body.data.summary.high).toBe(5);
  });

  test('a filled-in item leaves the list', async () => {
    const contact = await EmergencyContact.create({ name: 'Coast Guard Biliran', category: 'Coast Guard', phone: '' });
    expect(byId(await get(), 'emergency-numbers').status).toBe('attention');
    contact.phone = '0917 000 0000';
    await contact.save();
    expect(byId(await get(), 'emergency-numbers')).toMatchObject({ status: 'ok', count: 0 });
  });

  test('long lists show the first ten and say how many more', async () => {
    for (let i = 1; i <= 13; i++) await EmergencyContact.create({ name: `Office ${i}`, category: 'Other', phone: '' });
    const c = byId(await get(), 'emergency-numbers');
    expect(c).toMatchObject({ count: 13, more: 3 });
    expect(c.items).toHaveLength(10);
  });

  test('admins only', async () => {
    const tourist = await createUser();
    expect((await request(app).get('/api/v1/admin/data-health').set('Authorization', `Bearer ${tokenFor(tourist)}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/data-health')).status).toBe(401);
  });
});
