/**
 * Empties and seeds the TEST database the admin web's Playwright tests run against.
 *
 *   MONGO_URI=mongodb://localhost:27017/biliroute_e2e node src/scripts/seedE2e.js
 *
 * Refuses to run unless the database name ends in "_e2e" (the live "biliroute" database is never touched). Seeds a known
 * set: an admin account (test-only credentials below), 4 starting points, 2 destinations, 1 route and 2 fare rules.
 * Prints the admin credentials as JSON on the last line for the test runner.
 */
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const E2E_ADMIN = { email: 'e2e-admin@biliroute.test', password: 'E2e-Admin-Test-2026!', fullName: 'Playwright Admin' };

/** The database name in a MongoDB URI ("mongodb://host:27017/biliroute_e2e?x=y" → "biliroute_e2e"). */
function databaseName(uri) {
  const m = String(uri || '').match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/);
  return m ? decodeURIComponent(m[1]) : '';
}

/** The guard: only a database whose name ends in "_e2e". */
function assertTestDatabase(uri) {
  const name = databaseName(uri);
  if (!name || !name.endsWith('_e2e')) {
    throw new Error(`Refusing to seed "${name || '(no database in MONGO_URI)'}": the test database name must end in "_e2e".`);
  }
  return name;
}

const point = (lng, lat) => ({ type: 'Point', coordinates: [lng, lat] });

async function seed(uri) {
  const name = assertTestDatabase(uri);
  await mongoose.connect(uri);
  try {
    if (mongoose.connection.db.databaseName !== name) throw new Error('Connected to the wrong database');
    await mongoose.connection.db.dropDatabase();

    const User = require('../models/User');
    const StartingPoint = require('../models/StartingPoint');
    const Destination = require('../models/Destination');
    const Route = require('../models/Route');
    const FareRule = require('../models/FareRule');

    await User.create({
      fullName: E2E_ADMIN.fullName,
      email: E2E_ADMIN.email,
      passwordHash: await bcrypt.hash(E2E_ADMIN.password, 10),
      role: 'admin',
      emailVerified: true,
    });

    await StartingPoint.create([
      { name: 'Bus/Van Terminal', municipality: 'Naval', type: 'Main Terminal', status: 'active', geoJson: point(124.39148, 11.560735) },
      { name: 'Kawayan Terminal', municipality: 'Kawayan', type: 'Main Terminal', status: 'active', geoJson: point(124.3615, 11.6389) },
      { name: 'Kawayan Port', municipality: 'Kawayan', type: 'Port', status: 'active', geoJson: point(124.3501, 11.6801) },
      { name: 'Bliss Calumpang', municipality: 'Naval', type: 'Sub Terminal', status: 'active', geoJson: point(124.395, 11.575) },
    ]);

    const common = { publicationStatus: 'published', location: { municipality: 'Kawayan', province: 'Biliran Province' } };
    const beach = await Destination.create({
      ...common, name: 'E2E Beach', slug: 'e2e-beach', listingType: 'Go', category: 'Beach', geoJson: point(124.345, 11.69),
    });
    await Destination.create({
      ...common, name: 'E2E Cafe', slug: 'e2e-cafe', listingType: 'Eat', category: 'Cafe', geoJson: point(124.362, 11.639),
    });

    // Bus/Van Terminal → Kawayan → Kawayan Port → E2E Beach. The habal-habal to the port has no fare rule (Data health).
    await Route.create({
      routeId: 'E2E-1', label: 'Recommended', originName: 'Naval', destinationId: beach._id, destinationName: beach.name,
      isActive: true, isAvailable: true, routeType: 'Land', totalFarePHP: 0, totalDurationMinutes: 70, numberOfTransfers: 2,
      steps: [
        { sequence: 1, fromName: 'Naval', toName: 'Kawayan', transportMode: 'Multicab', farePHP: 55, durationMinutes: 45 },
        { sequence: 2, fromName: 'Kawayan', toName: 'Kawayan Port', transportMode: 'Habal-habal', farePHP: 0, durationMinutes: 10 },
        { sequence: 3, fromName: 'Kawayan Port', toName: beach.name, transportMode: 'Boat Charter', farePHP: 0, durationMinutes: 15 },
      ],
    });

    await FareRule.create([
      { from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 55, source: 'e2e seed' },
      {
        from: { kind: 'startingPoint', name: 'Kawayan Port' }, to: { kind: 'destination', refId: beach._id, name: beach.name },
        mode: 'Boat Charter', farePerTrip: 1500, maxPassengers: 10, negotiable: true, kind: 'estimate', source: 'e2e seed',
      },
    ]);
  } finally {
    await mongoose.disconnect();
  }
  return { database: name, admin: E2E_ADMIN };
}

if (require.main === module) {
  seed(process.env.MONGO_URI)
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { seed, databaseName, assertTestDatabase, E2E_ADMIN };
