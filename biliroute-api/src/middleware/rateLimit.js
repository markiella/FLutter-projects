const rateLimit = require('express-rate-limit');

// F1 hardening: IP-based throttling, on top of (not instead of) the per-account OTP
// lockout in User.js — that protects one account from a distributed attacker trying many
// accounts from many IPs; this protects the server/any single account from one IP hammering it.
//
// Skipped entirely in tests: the limiter's counters are process-lifetime, shared across every
// test file in the same Jest worker (this module is require-cached), and this project's own auth
// tests deliberately fire many rapid requests (e.g. 5+ wrong OTPs in a row) to exercise the
// separate per-account lockout above — those would trip this IP limiter first and fail for an
// unrelated reason. Real throttling behavior is exercised by hitting the Express app directly in
// a real run, not by unit/integration tests re-implementing a sliding window.
const skip = () => process.env.NODE_ENV === 'test';

/** Login: generous enough for a mistyped password a few times, tight enough to slow brute force. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip,
  message: { success: false, message: 'Too many login attempts from this network. Try again in 15 minutes.' },
});

/** Password-reset request/verify: tighter — these mint or spend a 6-digit code. */
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip,
  message: { success: false, message: 'Too many password-reset attempts from this network. Try again in 15 minutes.' },
});

/** Profile photo uploads: a person changes their photo rarely; this stops one address filling the image storage. */
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip,
  message: { success: false, message: 'Too many photo uploads from this network. Try again in an hour.' },
});

module.exports = { loginLimiter, passwordResetLimiter, uploadLimiter };
