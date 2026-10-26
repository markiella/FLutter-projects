const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const EmergencyContact = require('../models/EmergencyContact');
const FaqItem = require('../models/FaqItem');
const ContentPage = require('../models/ContentPage');
const IssueReport = require('../models/IssueReport');
const Review = require('../models/Review');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { seedSupportContent } = require('../scripts/seedSupportContent');

const app = buildApp();
const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

describe('Support content, reports, and account endpoints (Profile tab)', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  // ─── Public reads ──────────────────────────────────────────────────────────

  test('public emergency contacts: active only, ordered by sortOrder', async () => {
    await EmergencyContact.create({ name: 'B', phone: '222', sortOrder: 20 });
    await EmergencyContact.create({ name: 'A', phone: '111', sortOrder: 10 });
    await EmergencyContact.create({ name: 'Hidden', phone: '333', isActive: false });
    const res = await request(app).get('/api/v1/support/emergency-contacts');
    expect(res.status).toBe(200);
    expect(res.body.data.map((c) => c.name)).toEqual(['A', 'B']);
  });

  test('public FAQ: active only', async () => {
    await FaqItem.create({ question: 'Q1?', answer: 'A1' });
    await FaqItem.create({ question: 'Q2?', answer: 'A2', isActive: false });
    const res = await request(app).get('/api/v1/support/faqs');
    expect(res.body.count).toBe(1);
  });

  test('content page: published served, unpublished/unknown 404', async () => {
    await ContentPage.create({ slug: 'privacy', title: 'Privacy', body: 'text' });
    await ContentPage.create({ slug: 'terms', title: 'Terms', isPublished: false });
    expect((await request(app).get('/api/v1/support/content/privacy')).status).toBe(200);
    expect((await request(app).get('/api/v1/support/content/terms')).status).toBe(404);
    expect((await request(app).get('/api/v1/support/content/nope')).status).toBe(404);
  });

  // ─── Admin management ──────────────────────────────────────────────────────

  test('non-admin cannot manage support content', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const res = await request(app).post('/api/v1/support/admin/faqs').set(auth(tourist))
      .send({ question: 'Sneaky?', answer: 'No' });
    expect(res.status).toBe(403);
  });

  test('admin can create/edit/delete an emergency contact, each audited; bad phone rejected', async () => {
    const admin = await createUser({ role: 'admin' });
    const bad = await request(app).post('/api/v1/support/admin/emergency-contacts').set(auth(admin))
      .send({ name: 'X', phone: 'call me maybe' });
    expect(bad.status).toBe(400);

    const created = await request(app).post('/api/v1/support/admin/emergency-contacts').set(auth(admin))
      .send({ name: 'Coast Guard', category: 'Coast Guard', phone: '(053) 123-4567' });
    expect(created.status).toBe(201);
    const id = created.body.data._id;

    const edited = await request(app).patch(`/api/v1/support/admin/emergency-contacts/${id}`).set(auth(admin))
      .send({ phone: '0917 000 0000' });
    expect(edited.body.data.phone).toBe('0917 000 0000');

    const del = await request(app).delete(`/api/v1/support/admin/emergency-contacts/${id}`).set(auth(admin));
    expect(del.status).toBe(200);

    for (const action of ['created_emergency_contact', 'edited_emergency_contact', 'deleted_emergency_contact']) {
      expect(await AuditLog.countDocuments({ action })).toBe(1);
    }
  });

  test('admin content upsert creates then updates a page, and the admin list always returns every slug', async () => {
    const admin = await createUser({ role: 'admin' });
    const first = await request(app).put('/api/v1/support/admin/content/contact').set(auth(admin))
      .send({ title: 'Contact', meta: { email: 'tourism@example.gov.ph' } });
    expect(first.status).toBe(200);
    const second = await request(app).put('/api/v1/support/admin/content/contact').set(auth(admin))
      .send({ title: 'Contact us', meta: { email: 'new@example.gov.ph' } });
    expect(second.body.data.meta.email).toBe('new@example.gov.ph');
    expect(await ContentPage.countDocuments({ slug: 'contact' })).toBe(1);

    const list = await request(app).get('/api/v1/support/admin/content').set(auth(admin));
    expect(list.body.count).toBe(5);
    expect((await request(app).put('/api/v1/support/admin/content/bogus').set(auth(admin)).send({ title: 'x' })).status).toBe(404);
  });

  test('seed inserts placeholders once and never overwrites admin edits', async () => {
    const r1 = await seedSupportContent({ connect: false });
    expect(r1.pages).toBe(5);
    const nine = await EmergencyContact.findOne({ phone: '911' });
    expect(nine).toBeTruthy();
    // Every non-911 seeded contact is an honest placeholder with no invented number.
    expect(await EmergencyContact.countDocuments({ phone: '' })).toBeGreaterThan(0);

    await ContentPage.updateOne({ slug: 'privacy' }, { body: 'REAL POLICY' });
    const r2 = await seedSupportContent({ connect: false });
    expect(r2).toEqual({ contacts: 0, faqs: 0, pages: 0 });
    expect((await ContentPage.findOne({ slug: 'privacy' })).body).toBe('REAL POLICY');
  });

  // ─── Issue reports ─────────────────────────────────────────────────────────

  test('tourist files a report; admin triages it; guest/short messages rejected', async () => {
    const tourist = await createUser({ role: 'tourist', fullName: 'Juan Dela Cruz' });
    const admin = await createUser({ role: 'admin' });

    expect((await request(app).post('/api/v1/support/reports').send({ message: 'x'.repeat(20) })).status).toBe(401);
    expect((await request(app).post('/api/v1/support/reports').set(auth(tourist)).send({ message: 'short' })).status).toBe(400);

    const ok = await request(app).post('/api/v1/support/reports').set(auth(tourist))
      .send({ targetType: 'destination', targetLabel: 'Sambawan Island', message: 'The listed fare is outdated.' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.reporterName).toBe('Juan Dela Cruz');

    const list = await request(app).get('/api/v1/support/admin/reports?status=open').set(auth(admin));
    expect(list.body.count).toBe(1);

    const upd = await request(app).patch(`/api/v1/support/admin/reports/${ok.body.data._id}`).set(auth(admin))
      .send({ status: 'resolved', adminNote: 'Fare updated.' });
    expect(upd.body.data.status).toBe('resolved');
    expect(upd.body.data.resolvedAt).toBeTruthy();
    expect(await AuditLog.countDocuments({ action: 'updated_issue_report' })).toBe(1);
  });

  test('report spam is capped per day', async () => {
    const tourist = await createUser({ role: 'tourist' });
    for (let i = 0; i < 10; i += 1) {
      await IssueReport.create({ userId: tourist._id, message: 'Something is wrong here.' });
    }
    const res = await request(app).post('/api/v1/support/reports').set(auth(tourist))
      .send({ message: 'One more problem report.' });
    expect(res.status).toBe(429);
  });

  // ─── Account: change password / delete ────────────────────────────────────

  test('change password requires the correct current password and a different new one', async () => {
    const user = await createUser();
    const wrong = await request(app).patch('/api/v1/auth/change-password').set(auth(user))
      .send({ currentPassword: 'nope-nope', newPassword: 'NewPass123!' });
    expect(wrong.status).toBe(400);

    const same = await request(app).patch('/api/v1/auth/change-password').set(auth(user))
      .send({ currentPassword: 'Password123!', newPassword: 'Password123!' });
    expect(same.status).toBe(400);

    const ok = await request(app).patch('/api/v1/auth/change-password').set(auth(user))
      .send({ currentPassword: 'Password123!', newPassword: 'NewPass123!' });
    expect(ok.status).toBe(200);

    const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'NewPass123!' });
    expect(login.status).toBe(200);
  });

  test('delete account needs the password and removes the user and their reviews', async () => {
    const user = await createUser({ role: 'tourist' });
    const dest = await createDestination();
    await Review.create({ destinationId: dest._id, userId: user._id, rating: 5, comment: 'Great' });

    const wrong = await request(app).delete('/api/v1/auth/me').set(auth(user)).send({ password: 'wrong-wrong' });
    expect(wrong.status).toBe(400);
    expect(await User.countDocuments({ _id: user._id })).toBe(1);

    const ok = await request(app).delete('/api/v1/auth/me').set(auth(user)).send({ password: 'Password123!' });
    expect(ok.status).toBe(200);
    expect(await User.countDocuments({ _id: user._id })).toBe(0);
    expect(await Review.countDocuments({ userId: user._id })).toBe(0);
  });

  test('admins cannot self-delete through the tourist endpoint', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app).delete('/api/v1/auth/me').set(auth(admin)).send({ password: 'Password123!' });
    expect(res.status).toBe(403);
  });

  // ─── My reviews ────────────────────────────────────────────────────────────

  test('GET /reviews/mine/all returns only the caller\'s reviews with destination info', async () => {
    const me = await createUser({ role: 'tourist' });
    const other = await createUser({ role: 'tourist' });
    const d1 = await createDestination({ name: 'Place One' });
    const d2 = await createDestination({ name: 'Place Two' });
    await Review.create({ destinationId: d1._id, userId: me._id, rating: 4, comment: 'ok' });
    await Review.create({ destinationId: d2._id, userId: other._id, rating: 2, comment: 'meh' });

    const res = await request(app).get('/api/v1/reviews/mine/all').set(auth(me));
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data[0].destinationId.name).toBe('Place One');
  });
});
