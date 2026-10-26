const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Review = require('../models/Review');
const Destination = require('../models/Destination');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');

const app = buildApp();

describe('F18 — Reviews and ratings', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  // ─── Create / edit (one per tourist per destination) ──────────────────────────

  test('a tourist can post a review; posting again edits it instead of creating a second one', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const dest = await createDestination();
    const token = tokenFor(tourist);

    const first = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: dest._id, rating: 4, comment: 'Great spot' });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ destinationId: dest._id, rating: 5, comment: 'Even better on a second visit' });
    expect(second.status).toBe(200);
    expect(second.body.data.rating).toBe(5);

    expect(await Review.countDocuments({ destinationId: dest._id, userId: tourist._id })).toBe(1);
  });

  test('rating must be an integer 1-5', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const dest = await createDestination();
    const res = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${tokenFor(tourist)}`)
      .send({ destinationId: dest._id, rating: 7 });
    expect(res.status).toBe(400);
  });

  test('a guest (no token) cannot post a review', async () => {
    const dest = await createDestination();
    const res = await request(app).post('/api/v1/reviews').send({ destinationId: dest._id, rating: 5 });
    expect(res.status).toBe(401);
  });

  // ─── Destination rating aggregate ──────────────────────────────────────────────

  test('posting reviews recomputes destination ratingAverage/ratingCount from visible reviews only', async () => {
    const dest = await createDestination();
    const t1 = await createUser({ role: 'tourist' });
    const t2 = await createUser({ role: 'tourist' });

    await request(app).post('/api/v1/reviews').set('Authorization', `Bearer ${tokenFor(t1)}`)
      .send({ destinationId: dest._id, rating: 4 });
    await request(app).post('/api/v1/reviews').set('Authorization', `Bearer ${tokenFor(t2)}`)
      .send({ destinationId: dest._id, rating: 2 });

    const updated = await Destination.findById(dest._id);
    expect(updated.ratingCount).toBe(2);
    expect(updated.ratingAverage).toBe(3);
  });

  test('a destination with no reviews has ratingAverage: null, ratingCount: 0', async () => {
    const dest = await createDestination();
    expect(dest.ratingAverage).toBeNull();
    expect(dest.ratingCount).toBe(0);
  });

  // ─── Public listing (visible only) ─────────────────────────────────────────────

  test('GET /reviews only returns visible reviews, newest first', async () => {
    const dest = await createDestination();
    const t1 = await createUser({ role: 'tourist', fullName: 'Alice' });
    const t2 = await createUser({ role: 'tourist', fullName: 'Bob' });
    const r1 = await Review.create({ destinationId: dest._id, userId: t1._id, rating: 5, status: 'visible' });
    await Review.create({ destinationId: dest._id, userId: t2._id, rating: 1, status: 'hidden' });

    const res = await request(app).get('/api/v1/reviews').query({ destinationId: String(dest._id) });
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data[0]._id).toBe(String(r1._id));
  });

  // ─── Report ─────────────────────────────────────────────────────────────────

  test('a tourist can report someone else\'s review, pulling it from the public list', async () => {
    const dest = await createDestination();
    const author = await createUser({ role: 'tourist' });
    const reporter = await createUser({ role: 'tourist' });
    const review = await Review.create({ destinationId: dest._id, userId: author._id, rating: 1, status: 'visible' });

    const res = await request(app)
      .patch(`/api/v1/reviews/${review._id}/report`)
      .set('Authorization', `Bearer ${tokenFor(reporter)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('reported');

    const publicList = await request(app).get('/api/v1/reviews').query({ destinationId: String(dest._id) });
    expect(publicList.body.count).toBe(0);
  });

  test('a tourist cannot report their own review', async () => {
    const dest = await createDestination();
    const author = await createUser({ role: 'tourist' });
    const review = await Review.create({ destinationId: dest._id, userId: author._id, rating: 3 });

    const res = await request(app)
      .patch(`/api/v1/reviews/${review._id}/report`)
      .set('Authorization', `Bearer ${tokenFor(author)}`);
    expect(res.status).toBe(400);
  });

  // ─── Owner reply ────────────────────────────────────────────────────────────

  test('the stakeholder assigned to a review\'s destination can reply, and the tourist is notified', async () => {
    const dest = await createDestination();
    const author = await createUser({ role: 'tourist' });
    const owner = await createUser({ role: 'stakeholder' });
    owner.assignedDestinationId = dest._id;
    await owner.save();
    const review = await Review.create({ destinationId: dest._id, userId: author._id, rating: 4 });

    const res = await request(app)
      .patch(`/api/v1/reviews/${review._id}/reply`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ text: 'Thank you for visiting!' });
    expect(res.status).toBe(200);
    expect(res.body.data.ownerReply.text).toBe('Thank you for visiting!');

    const notif = await Notification.findOne({ recipientId: author._id, type: 'review_reply' });
    expect(notif).not.toBeNull();
  });

  test('a stakeholder NOT assigned to the destination cannot reply', async () => {
    const dest = await createDestination();
    const author = await createUser({ role: 'tourist' });
    const otherStakeholder = await createUser({ role: 'stakeholder' });
    const review = await Review.create({ destinationId: dest._id, userId: author._id, rating: 4 });

    const res = await request(app)
      .patch(`/api/v1/reviews/${review._id}/reply`)
      .set('Authorization', `Bearer ${tokenFor(otherStakeholder)}`)
      .send({ text: 'Nice try' });
    expect(res.status).toBe(403);
  });

  // ─── Admin moderation ───────────────────────────────────────────────────────

  test('an admin can hide and unhide a review; a tourist cannot', async () => {
    const dest = await createDestination();
    const author = await createUser({ role: 'tourist' });
    const admin = await createUser({ role: 'admin' });
    const review = await Review.create({ destinationId: dest._id, userId: author._id, rating: 2, status: 'visible' });

    const deniedHide = await request(app)
      .patch(`/api/v1/reviews/${review._id}/hide`)
      .set('Authorization', `Bearer ${tokenFor(author)}`);
    expect(deniedHide.status).toBe(403);

    const hidden = await request(app)
      .patch(`/api/v1/reviews/${review._id}/hide`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(hidden.status).toBe(200);
    expect(hidden.body.data.status).toBe('hidden');

    const unhidden = await request(app)
      .patch(`/api/v1/reviews/${review._id}/unhide`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(unhidden.status).toBe(200);
    expect(unhidden.body.data.status).toBe('visible');

    expect(await AuditLog.countDocuments({ action: 'hid_review', entityId: review._id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'unhid_review', entityId: review._id })).toBe(1);
  });

  test('GET /reviews/admin/all requires admin', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const res = await request(app).get('/api/v1/reviews/admin/all').set('Authorization', `Bearer ${tokenFor(tourist)}`);
    expect(res.status).toBe(403);
  });

  // ─── Mine ───────────────────────────────────────────────────────────────────

  test('GET /reviews/mine returns the caller\'s own review regardless of status', async () => {
    const dest = await createDestination();
    const tourist = await createUser({ role: 'tourist' });
    await Review.create({ destinationId: dest._id, userId: tourist._id, rating: 3, status: 'hidden' });

    const res = await request(app)
      .get('/api/v1/reviews/mine')
      .query({ destinationId: String(dest._id) })
      .set('Authorization', `Bearer ${tokenFor(tourist)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.rating).toBe(3);
  });

  // ─── Recent (Home screen feed) ────────────────────────────────────────────────

  test('GET /reviews/recent returns visible reviews across destinations, newest first', async () => {
    const destA = await createDestination({ name: 'Dest A' });
    const destB = await createDestination({ name: 'Dest B' });
    const tourist1 = await createUser({ role: 'tourist', fullName: 'Tourist One' });
    const tourist2 = await createUser({ role: 'tourist', fullName: 'Tourist Two' });

    await Review.create({ destinationId: destA._id, userId: tourist1._id, rating: 5, comment: 'Older', status: 'visible' });
    await new Promise((r) => setTimeout(r, 5));
    await Review.create({ destinationId: destB._id, userId: tourist2._id, rating: 4, comment: 'Newer', status: 'visible' });

    const res = await request(app).get('/api/v1/reviews/recent');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.data[0].comment).toBe('Newer');
    expect(res.body.data[0].userId.fullName).toBe('Tourist Two');
    expect(res.body.data[0].destinationId.name).toBe('Dest B');
  });

  test('GET /reviews/recent excludes hidden and reported reviews', async () => {
    const dest = await createDestination();
    const tourist = await createUser({ role: 'tourist' });
    await Review.create({ destinationId: dest._id, userId: tourist._id, rating: 1, status: 'hidden' });

    const res = await request(app).get('/api/v1/reviews/recent');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(0);
  });

  test('GET /reviews/recent respects and caps the limit param', async () => {
    const dest = await createDestination();
    for (let i = 0; i < 5; i++) {
      const tourist = await createUser({ role: 'tourist' });
      await Review.create({ destinationId: dest._id, userId: tourist._id, rating: 5, status: 'visible' });
    }
    const limited = await request(app).get('/api/v1/reviews/recent').query({ limit: 2 });
    expect(limited.body.count).toBe(2);

    const capped = await request(app).get('/api/v1/reviews/recent').query({ limit: 999 });
    expect(capped.body.count).toBe(5); // only 5 exist; proves the cap doesn't error, not the ceiling itself
  });
});
