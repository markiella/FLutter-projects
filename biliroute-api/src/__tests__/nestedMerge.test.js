const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const DestinationSubmission = require('../models/DestinationSubmission');
const { flattenProposedData } = require('../services/destinationSubmission.service');

const app = buildApp();

const FULL = {
  name: 'Full Spot',
  description: 'Original description',
  fees: { entrance: 50, environmental: 20, cottage: 100, other: [{ label: 'Guide', amount: 300 }] },
  location: { municipality: 'Naval', barangay: 'Old Brgy', province: 'Biliran Province', region: 'Eastern Visayas (Region VIII)' },
  travelInfo: {
    estimatedTravelTimeFromNaval: '1h', availableTransportModes: ['Multicab'], mobileSignal: 'Good',
    bestVisitingSeason: 'Summer', difficulty: 'Easy', estimatedFareFromNaval: 200,
  },
  content: { thingsToDo: ['Swim'], whatToBring: ['Water'], safetyReminders: ['Life vest'] },
  packages: [{ name: 'Day tour', pricePerPerson: 500, duration: '1 day', inclusions: ['Lunch'], isPopular: true }],
  gallery: [{ url: 'http://x/1.jpg', caption: 'One', isPrimary: true }],
};

async function setup() {
  const admin = await createUser({ role: 'admin' });
  const stakeholder = await createUser({ role: 'stakeholder' });
  const dest = await createDestination(FULL);
  stakeholder.assignedDestinationId = dest._id;
  await stakeholder.save();
  return { adminToken: tokenFor(admin), token: tokenFor(stakeholder), dest, stakeholder };
}

async function submitAndApprove({ adminToken, token, dest }, proposedData) {
  const submit = await request(app)
    .post('/api/v1/stakeholder/submissions')
    .set('Authorization', `Bearer ${token}`)
    .send({ submissionType: 'edit', destinationId: String(dest._id), proposedData });
  expect(submit.status).toBe(201);
  const approve = await request(app)
    .patch(`/api/v1/admin/destination-submissions/${submit.body.data._id}/approve`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({});
  expect(approve.status).toBe(200);
  return Destination.findById(dest._id).lean();
}

describe('Approved edits merge by field — untouched nested values are preserved', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('flattenProposedData emits only explicitly submitted paths', () => {
    expect(flattenProposedData({ fees: { entrance: 60 }, location: { barangay: 'X' }, name: 'N' }))
      .toEqual({ 'fees.entrance': 60, 'location.barangay': 'X', name: 'N' });
    // explicit null is kept (clears), undefined is skipped
    expect(flattenProposedData({ fees: { cottage: null, entrance: undefined } })).toEqual({ 'fees.cottage': null });
    // arrays are leaf values; geoJson is applied whole as a Point
    expect(flattenProposedData({ fees: { other: [] }, geoJson: { coordinates: [1, 2] } }))
      .toEqual({ 'fees.other': [], geoJson: { type: 'Point', coordinates: [1, 2] } });
  });

  test('the stored proposal contains ONLY the submitted keys (no injected defaults)', async () => {
    const ctx = await setup();
    const res = await request(app)
      .post('/api/v1/stakeholder/submissions')
      .set('Authorization', `Bearer ${ctx.token}`)
      .send({ submissionType: 'edit', destinationId: String(ctx.dest._id), proposedData: { fees: { entrance: 60 } } });
    expect(res.status).toBe(201);
    const stored = (await DestinationSubmission.findById(res.body.data._id)).proposedData.toObject({ minimize: false });
    expect(stored).toEqual({ fees: { entrance: 60 } }); // previously also carried `cottage: null`
  });

  test('fees-only edit keeps environmental, cottage and other', async () => {
    const ctx = await setup();
    const after = await submitAndApprove(ctx, { fees: { entrance: 60 } });
    expect(after.fees).toEqual({ entrance: 60, environmental: 20, cottage: 100, other: [{ label: 'Guide', amount: 300 }] });
  });

  test('location barangay-only edit keeps municipality, province and region', async () => {
    const ctx = await setup();
    const after = await submitAndApprove(ctx, { location: { barangay: 'New Brgy' } });
    expect(after.location).toEqual({
      municipality: 'Naval', barangay: 'New Brgy', province: 'Biliran Province', region: 'Eastern Visayas (Region VIII)',
    });
  });

  test('travelInfo and content partial edits preserve sibling fields', async () => {
    const ctx = await setup();
    const after = await submitAndApprove(ctx, { travelInfo: { difficulty: 'Difficult' }, content: { thingsToDo: ['Hike'] } });
    expect(after.travelInfo).toEqual({ ...FULL.travelInfo, difficulty: 'Difficult' });
    expect(after.content).toEqual({ ...FULL.content, thingsToDo: ['Hike'] });
  });

  test('an explicit null clears just that field', async () => {
    const ctx = await setup();
    const after = await submitAndApprove(ctx, { fees: { cottage: null } });
    expect(after.fees.cottage).toBeNull();
    expect(after.fees.entrance).toBe(50);
    expect(after.fees.other).toEqual([{ label: 'Guide', amount: 300 }]);
  });

  test('arrays are replaced only when explicitly supplied', async () => {
    const ctx = await setup();
    // fees.other replaced; everything else untouched
    let after = await submitAndApprove(ctx, { fees: { other: [{ label: 'Boat', amount: 10 }] } });
    expect(after.fees.other).toEqual([{ label: 'Boat', amount: 10 }]);
    expect(after.fees.entrance).toBe(50);
    expect(after.packages).toHaveLength(1);
    expect(after.gallery).toHaveLength(1);

    // an explicit empty array clears that array (and only it)
    after = await submitAndApprove(ctx, { packages: [] });
    expect(after.packages).toEqual([]);
    expect(after.gallery).toHaveLength(1);

    // gallery replaced wholesale
    after = await submitAndApprove(ctx, { gallery: [{ url: 'http://x/2.jpg', caption: 'Two', isPrimary: true }] });
    expect(after.gallery).toEqual([{ url: 'http://x/2.jpg', caption: 'Two', isPrimary: true }]);
  });

  test('geoJson is applied as a whole Point', async () => {
    const ctx = await setup();
    const after = await submitAndApprove(ctx, { geoJson: { coordinates: [124.5, 11.7] } });
    expect(after.geoJson).toEqual({ type: 'Point', coordinates: [124.5, 11.7] });
  });

  test('scalar-only edit leaves every nested object byte-for-byte unchanged', async () => {
    const ctx = await setup();
    const before = await Destination.findById(ctx.dest._id).lean();
    const after = await submitAndApprove(ctx, { name: 'Renamed' });
    expect(after.name).toBe('Renamed');
    for (const k of ['fees', 'location', 'travelInfo', 'content', 'packages', 'gallery', 'geoJson', 'slug', 'publicationStatus']) {
      expect(after[k]).toEqual(before[k]);
    }
  });
});
