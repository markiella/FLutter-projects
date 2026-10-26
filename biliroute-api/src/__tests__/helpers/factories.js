const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const Destination = require('../../models/Destination');

async function createUser(overrides = {}) {
  const passwordHash = await bcrypt.hash('Password123!', 10);
  return User.create({
    fullName: 'Test User',
    email: `user${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
    passwordHash,
    role: 'tourist',
    emailVerified: true,
    ...overrides,
  });
}

function tokenFor(user) {
  return jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

async function createDestination(overrides = {}) {
  const n = Date.now() + Math.floor(Math.random() * 100000);
  return Destination.create({
    slug: `test-destination-${n}`,
    name: `Test Destination ${n}`,
    category: 'Islands',
    location: { municipality: 'Naval' },
    geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
    publicationStatus: 'published',
    ...overrides,
  });
}

module.exports = { createUser, tokenFor, createDestination };
