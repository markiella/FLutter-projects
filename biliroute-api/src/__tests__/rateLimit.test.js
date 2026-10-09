const express = require('express');
const request = require('supertest');

describe('F1 — IP-based rate limiting (skipped during the rest of the suite, proven here)', () => {
  test('the 11th request within the window from one IP is rejected with 429', async () => {
    const originalEnv = process.env.NODE_ENV;
    // The middleware's own `skip` reads NODE_ENV at request time, not at require time — flipping
    // it here (before building the app) exercises the real, non-test-mode throttling behavior.
    process.env.NODE_ENV = 'production';
    jest.resetModules();
    const { loginLimiter } = require('../middleware/rateLimit');

    const app = express();
    app.get('/probe', loginLimiter, (req, res) => res.status(200).json({ ok: true }));

    try {
      for (let i = 0; i < 10; i++) {
        const res = await request(app).get('/probe');
        expect(res.status).toBe(200);
      }
      const eleventh = await request(app).get('/probe');
      expect(eleventh.status).toBe(429);
      expect(eleventh.body.message).toMatch(/too many/i);
    } finally {
      process.env.NODE_ENV = originalEnv;
      jest.resetModules();
    }
  });
});
