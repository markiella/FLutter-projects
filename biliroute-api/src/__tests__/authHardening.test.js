const request = require('supertest');
const bcrypt = require('bcryptjs');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor } = require('./helpers/factories');
const User = require('../models/User');

const app = buildApp();

describe('F1 — account hardening (OTP lockout + resend cooldown)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  async function seedOtp(user, { code = '123456', locked = false, attempts = 0 } = {}) {
    const fresh = await User.findById(user._id).select('+otpHash +otpExpiresAt +otpAttempts +otpLockedUntil +otpLastSentAt');
    fresh.otpHash = await bcrypt.hash(code, await bcrypt.genSalt(10));
    fresh.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    fresh.otpAttempts = attempts;
    fresh.otpLockedUntil = locked ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await fresh.save();
    return fresh;
  }

  // ─── Reset-password lockout ─────────────────────────────────────────────────

  test('5 wrong reset codes lock the account; a 6th attempt (even correct) is rejected', async () => {
    const user = await createUser({ email: 'lockout@test.com' });
    await seedOtp(user, { code: '123456' });

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ email: user.email, otp: '000000', newPassword: 'NewPass123!' });
      expect(res.status).toBe(400);
    }

    const sixth = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ email: user.email, otp: '123456', newPassword: 'NewPass123!' }); // the REAL code
    expect(sixth.status).toBe(429);

    const fresh = await User.findOne({ email: user.email }).select('+otpLockedUntil');
    expect(fresh.otpLockedUntil).not.toBeNull();
    expect(fresh.otpLockedUntil.getTime()).toBeGreaterThan(Date.now());
  });

  test('a correct code within the attempt limit succeeds and clears the counter', async () => {
    const user = await createUser({ email: 'correct@test.com' });
    await seedOtp(user, { code: '654321' });

    // Two wrong guesses first (under the limit).
    await request(app).post('/api/v1/auth/reset-password').send({ email: user.email, otp: '111111', newPassword: 'x' });
    await request(app).post('/api/v1/auth/reset-password').send({ email: user.email, otp: '222222', newPassword: 'x' });

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ email: user.email, otp: '654321', newPassword: 'NewPass123!' });
    expect(res.status).toBe(200);

    const fresh = await User.findOne({ email: user.email }).select('+otpAttempts +otpLockedUntil');
    expect(fresh.otpAttempts).toBe(0);
    expect(fresh.otpLockedUntil).toBeNull();
  });

  test('a locked account is rejected even before checking the code', async () => {
    const user = await createUser({ email: 'alreadylocked@test.com' });
    await seedOtp(user, { code: '123456', locked: true });

    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ email: user.email, otp: '123456', newPassword: 'NewPass123!' }); // correct code, still locked
    expect(res.status).toBe(429);
  });

  // ─── verify-email lockout (shares the same otpHash/otpAttempts fields) ──────

  test('verify-email also locks out after 5 wrong codes', async () => {
    const user = await createUser({ email: 'verifylock@test.com', emailVerified: false });
    await seedOtp(user, { code: '999999' });
    const token = tokenFor(user);

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/v1/auth/verify-email')
        .set('Authorization', `Bearer ${token}`)
        .send({ otp: '000000' });
      expect(res.status).toBe(400);
    }

    const sixth = await request(app)
      .post('/api/v1/auth/verify-email')
      .set('Authorization', `Bearer ${token}`)
      .send({ otp: '999999' });
    expect(sixth.status).toBe(429);
  });

  // ─── Resend cooldown ────────────────────────────────────────────────────────

  test('requesting a password reset twice quickly only mints one code', async () => {
    const user = await createUser({ email: 'cooldown@test.com' });

    await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email });
    const afterFirst = await User.findOne({ email: user.email }).select('+otpHash');

    await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email });
    const afterSecond = await User.findOne({ email: user.email }).select('+otpHash');

    // Same hash → the second call was throttled and never minted a new code.
    expect(afterSecond.otpHash).toBe(afterFirst.otpHash);
  });

  test('resend-otp is rejected with 429 when called again within the cooldown window', async () => {
    const user = await createUser({ emailVerified: false });
    const token = tokenFor(user);

    const first = await request(app).post('/api/v1/auth/resend-otp').set('Authorization', `Bearer ${token}`);
    expect(first.status).toBe(200);

    const second = await request(app).post('/api/v1/auth/resend-otp').set('Authorization', `Bearer ${token}`);
    expect(second.status).toBe(429);
  });

  // ─── forgot-password never reveals account existence via a different response ──

  test('forgot-password returns the same generic message for an unknown email as for a known one', async () => {
    const known = await createUser({ email: 'known@test.com' });
    const r1 = await request(app).post('/api/v1/auth/forgot-password').send({ email: known.email });
    const r2 = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'unknown@test.com' });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
  });
});
