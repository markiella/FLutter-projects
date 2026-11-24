const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');

const app = buildApp();
const linksOf = async (d) => ((await Destination.findById(d._id).lean()).relatedListingIds || []).map(String).sort();

describe('"Same place as…": admin links between listings are kept both ways', () => {
  let auth, go, eat, stay;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    auth = { Authorization: `Bearer ${tokenFor(await createUser({ role: 'admin' }))}` };
    go = await createDestination({ name: 'Agta Beach Resort', listingType: 'Go' });
    eat = await createDestination({ name: 'Agta Beach Resort', listingType: 'Eat', category: 'Restaurant' });
    stay = await createDestination({ name: 'Agta Beach Resort', listingType: 'Stay', category: 'Resort' });
  });
  afterEach(async () => { await db.clear(); });

  const patch = (d, body) => request(app).patch(`/api/v1/destinations/${d._id}`).set(auth).send(body);

  test('linking one listing to two others makes all three one group', async () => {
    const res = await patch(go, { relatedListingIds: [String(eat._id), String(stay._id)] });
    expect(res.status).toBe(200);
    expect(res.body.data.relatedListingIds.map(String).sort()).toEqual([String(eat._id), String(stay._id)].sort());
    expect(await linksOf(eat)).toEqual([String(go._id), String(stay._id)].sort());
    expect(await linksOf(stay)).toEqual([String(go._id), String(eat._id)].sort());
  });

  test('removing a link removes it on both sides; other fields save as before', async () => {
    await patch(go, { relatedListingIds: [String(eat._id), String(stay._id)] });
    const res = await patch(go, { relatedListingIds: [String(eat._id)], description: 'Updated' });
    expect(res.status).toBe(200);
    expect(res.body.data.description).toBe('Updated');
    expect(await linksOf(go)).toEqual([String(eat._id)]);
    expect(await linksOf(eat)).toEqual([String(go._id)]);
    expect(await linksOf(stay)).toEqual([]);
  });

  test('an edit without the field leaves the links alone; a deleted listing leaves the others', async () => {
    await patch(go, { relatedListingIds: [String(eat._id), String(stay._id)] });
    await patch(go, { description: 'Only text' });
    expect(await linksOf(go)).toHaveLength(2);
    await request(app).delete(`/api/v1/destinations/${stay._id}`).set(auth);
    expect(await linksOf(go)).toEqual([String(eat._id)]);
    expect(await linksOf(eat)).toEqual([String(go._id)]);
  });

  test('itself or an unknown id is refused', async () => {
    expect((await patch(go, { relatedListingIds: ['not-an-id'] })).status).toBe(400);
    expect((await patch(go, { relatedListingIds: ['64b000000000000000000000'] })).status).toBe(400);
    const self = await patch(go, { relatedListingIds: [String(go._id)] }); // itself is simply left out
    expect(self.status).toBe(200);
    expect(await linksOf(go)).toEqual([]);
  });
});
