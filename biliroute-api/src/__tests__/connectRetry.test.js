const db = require('./helpers/db');
const connectDB = require('../config/database');

const quiet = () => {
  const lines = [];
  return { lines, log: (m) => lines.push(m), error: (m) => lines.push(m) };
};

describe('MongoDB connection at startup: retries with backoff instead of exiting', () => {
  test('keeps retrying with growing waits, then gives up after the allowed attempts', async () => {
    const out = quiet();
    const started = Date.now();
    await expect(connectDB({
      uri: 'mongodb://127.0.0.1:1/never', // nothing listens on port 1
      attempts: 3, firstDelayMs: 50, maxDelayMs: 80, serverSelectionTimeoutMS: 200, log: out,
    })).rejects.toThrow();
    expect(out.lines.filter((l) => l.includes('attempt 1 failed'))).toHaveLength(1);
    expect(out.lines.some((l) => l.includes('Retrying in'))).toBe(true);
    expect(out.lines.some((l) => l.includes('failed after 3 attempt(s)'))).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(50 + 80); // waited between attempts
  });

  test('connects when MongoDB answers', async () => {
    await db.startStandalone();
    const out = quiet();
    try {
      // helpers/db already connected mongoose; disconnect so connectDB makes its own connection.
      const mongoose = require('mongoose');
      const uri = mongoose.connection.client.s.url;
      await mongoose.disconnect();
      await connectDB({ uri, attempts: 2, firstDelayMs: 10, log: out });
      expect(out.lines.some((l) => l.startsWith('✅ MongoDB connected'))).toBe(true);
    } finally {
      await db.stop();
    }
  });
});
