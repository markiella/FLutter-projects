const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');
const Event = require('../models/Event');
const AuditLog = require('../models/AuditLog');

const app = buildApp();

function daysFromNow(n) {
  return new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();
}

describe('Events — admin CRUD + public upcoming feed', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  // ─── Public feed ────────────────────────────────────────────────────────────

  test('GET /events returns only upcoming, active events, soonest first', async () => {
    await Event.create({ title: 'Future Fiesta', category: 'Festival', startDate: daysFromNow(10) });
    await Event.create({ title: 'Sooner Fair', category: 'Tourism', startDate: daysFromNow(2) });
    await Event.create({ title: 'Past Event', category: 'Other', startDate: daysFromNow(-5) });
    await Event.create({ title: 'Inactive Event', category: 'Other', startDate: daysFromNow(3), isActive: false });

    const res = await request(app).get('/api/v1/events');
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.data[0].title).toBe('Sooner Fair');
    expect(res.body.data[1].title).toBe('Future Fiesta');
  });

  test('GET /events includes a multi-day event until its endDate passes', async () => {
    await Event.create({
      title: 'Ongoing Festival', category: 'Festival',
      startDate: daysFromNow(-1), endDate: daysFromNow(3),
    });
    const res = await request(app).get('/api/v1/events');
    expect(res.body.count).toBe(1);
  });

  // ─── Admin CRUD ─────────────────────────────────────────────────────────────

  test('non-admin cannot create an event', async () => {
    const tourist = await createUser({ role: 'tourist' });
    const res = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(tourist)}`)
      .send({ title: 'Sneaky Event', startDate: daysFromNow(5) });
    expect(res.status).toBe(403);
  });

  test('admin can create, edit, and delete an event, each logged to the audit trail', async () => {
    const admin = await createUser({ role: 'admin', fullName: 'Admin User' });
    const token = tokenFor(admin);

    const create = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Biliran Day', category: 'Festival', startDate: daysFromNow(14), location: 'Naval' });
    expect(create.status).toBe(201);
    const id = create.body.data._id;
    expect(await AuditLog.countDocuments({ action: 'created_event', entityId: id })).toBe(1);

    const edit = await request(app)
      .patch(`/api/v1/events/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ location: 'Naval Civic Center' });
    expect(edit.status).toBe(200);
    expect(edit.body.data.location).toBe('Naval Civic Center');
    expect(await AuditLog.countDocuments({ action: 'edited_event', entityId: id })).toBe(1);

    const del = await request(app)
      .delete(`/api/v1/events/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(200);
    expect(await Event.findById(id)).toBeNull();
    expect(await AuditLog.countDocuments({ action: 'deleted_event', entityId: id })).toBe(1);
  });

  test('rejects an event with no title or no startDate', async () => {
    const admin = await createUser({ role: 'admin' });
    const token = tokenFor(admin);

    const noTitle = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ startDate: daysFromNow(5) });
    expect(noTitle.status).toBe(400);

    const noDate = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'No Date Event' });
    expect(noDate.status).toBe(400);
  });

  test('rejects an endDate before startDate', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ title: 'Backwards Event', startDate: daysFromNow(10), endDate: daysFromNow(5) });
    expect(res.status).toBe(400);
  });

  test('GET /events/admin/all returns every event including inactive/past ones', async () => {
    const admin = await createUser({ role: 'admin' });
    await Event.create({ title: 'Past', category: 'Other', startDate: daysFromNow(-10) });
    await Event.create({ title: 'Inactive', category: 'Other', startDate: daysFromNow(10), isActive: false });

    const res = await request(app)
      .get('/api/v1/events/admin/all')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
  });
});
