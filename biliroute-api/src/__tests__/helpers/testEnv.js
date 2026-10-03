// Jest setupFiles entry — runs before each test file's module graph loads.
// Keeps tests fully isolated from the real .env (no real secrets needed to
// run the suite), and prevents any accidental outbound email during tests.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-do-not-use-in-production';
process.env.JWT_EXPIRES_IN = '1h';
process.env.OTP_EXPIRES_MINUTES = '10';
process.env.NODE_ENV = 'test';
// No SMTP_USER/SMTP_PASS set → email.service.js falls back to its existing
// "print OTP to console" dev behavior instead of attempting real SMTP.
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
