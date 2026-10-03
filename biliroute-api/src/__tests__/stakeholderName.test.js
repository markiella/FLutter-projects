const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');
const User = require('../models/User');

const app = buildApp();
let n = 0;
const email = () => `name-test-${Date.now()}-${n++}@example.com`;

describe('Stakeholder full-name rule', () => {
  let A;
  beforeAll(async () => {
    await db.startStandalone();
    A = tokenFor(await createUser({ role: 'admin' }));
  });
  afterAll(async () => { await db.stop(); });

  const create = (body) => request(app).post('/api/v1/admin/stakeholders').set('Authorization', `Bearer ${A}`).send(body);

  test.each([
    'Mark Kenneth A. Nacua',   // the reported name: initial with a period
    'Mark Kenneth A Nacua',
    'Juan Dela Cruz Jr.',
    'Peña Niño',
    'José Ramírez',
    "Ma. Theresa O'Brien-Reyes",
  ])('accepts %s', async (fullName) => {
    const res = await create({ fullName, email: email() });
    expect(res.status).toBe(201);
    expect((await User.findOne({ _id: res.body.data.user._id })).fullName).toBe(fullName);
  });

  test.each([
    ['Resort 88 Owner', 'digit'],
    ['Santos, Maria', 'comma'],
    ['Juan & Maria Cruz', 'ampersand'],
    ['<b>Juan</b> Cruz', 'markup'],
    ['. Juan Cruz', 'leading period'],
    ['Jo', 'too short'],
    ['A'.repeat(25) + ' ' + 'B'.repeat(25), 'too long (51)'],
  ])('still rejects %s (%s)', async (fullName) => {
    const res = await create({ fullName, email: email() });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.field)).toContain('fullName');
  });

  test('the phone number stays optional: omitted, empty string and null all work', async () => {
    for (const phone of [undefined, '', null]) {
      const body = { fullName: 'Ana Reyes', email: email() };
      if (phone !== undefined) body.phoneNumber = phone;
      expect((await create(body)).status).toBe(201);
    }
  });

  test('tourist registration is deliberately unchanged (still rejects periods)', async () => {
    const res = await request(app).post('/api/v1/auth/register')
      .send({ fullName: 'Mark Kenneth A. Nacua', email: email(), password: 'Password123!' });
    expect(res.status).toBe(400);
  });
});
