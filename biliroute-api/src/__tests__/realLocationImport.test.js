const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const Route = require('../models/Route');
const { recommendRoutes } = require('../services/recommendation.service');
const { importRealLocations, LOCATIONS, toDestinationDoc } = require('../scripts/importRealLocations');

const app = buildApp();

describe('Real-location import (importRealLocations.js)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  // ─── Coordinates & GeoJSON ───────────────────────────────────────────────────

  test('all 21 entries declare valid latitude/longitude ranges', () => {
    expect(LOCATIONS).toHaveLength(21);
    for (const entry of LOCATIONS) {
      expect(entry.latitude).toBeGreaterThanOrEqual(-90);
      expect(entry.latitude).toBeLessThanOrEqual(90);
      expect(entry.longitude).toBeGreaterThanOrEqual(-180);
      expect(entry.longitude).toBeLessThanOrEqual(180);
    }
  });

  test('geoJson ordering is [longitude, latitude] — never swapped', () => {
    const sambawanLike = LOCATIONS.find((e) => e.slug === 'biliran-real-location-008'); // Agta Beach
    const doc = toDestinationDoc(sambawanLike);
    expect(doc.geoJson.type).toBe('Point');
    expect(doc.geoJson.coordinates[0]).toBe(sambawanLike.longitude); // index 0 = longitude
    expect(doc.geoJson.coordinates[1]).toBe(sambawanLike.latitude);  // index 1 = latitude
    // Sanity: for every real-world Biliran point here, longitude (~124) is numerically
    // larger than latitude (~11) — catches an accidental swap no matter which entry is checked.
    for (const entry of LOCATIONS) {
      const d = toDestinationDoc(entry);
      expect(d.geoJson.coordinates[0]).toBeGreaterThan(d.geoJson.coordinates[1]);
    }
  });

  test('coordinates are preserved EXACTLY — no rounding, no modification', () => {
    const entry = LOCATIONS.find((e) => e.slug === 'biliran-real-location-001');
    expect(entry.latitude).toBe(11.806116076899212);
    expect(entry.longitude).toBe(124.30685876674767);
    const doc = toDestinationDoc(entry);
    expect(doc.geoJson.coordinates).toEqual([124.30685876674767, 11.806116076899212]);
  });

  test('an out-of-range coordinate would be REJECTED by the existing Destination validator (sanity check on the schema itself, not the import data)', async () => {
    const bad = new Destination({
      slug: 'out-of-range-check',
      name: 'x',
      category: 'Hiking',
      location: { municipality: 'Naval' },
      geoJson: { type: 'Point', coordinates: [200, 11] }, // invalid longitude
    });
    await expect(bad.validate()).rejects.toThrow();
  });

  // ─── Classification rules (Option 1) ─────────────────────────────────────────

  test('the 6 identifiable locations use their specified real category; the other 15 use the shared ambiguous-category placeholder, never a fabricated specific one', () => {
    const { ALL_CATEGORIES, AMBIGUOUS_CATEGORY_PLACEHOLDER } = require('../constants/destinationCategories');
    const named = {
      'biliran-real-location-008': 'Beach',          // Agta Beach
      'biliran-real-location-014': 'Waterfalls',     // Tomalistis Waterfalls
      'biliran-real-location-015': 'Waterfalls',     // Saob Falls
      'biliran-real-location-016': 'Waterfalls',     // Kasabangan Falls
      'biliran-real-location-017': 'Highland Views', // Kumpay Hills
      'biliran-real-location-019': 'Beach',          // Higatangan Beach
    };
    for (const entry of LOCATIONS) {
      expect(ALL_CATEGORIES).toContain(entry.category);
      if (named[entry.slug]) expect(entry.category).toBe(named[entry.slug]);
      else expect(entry.category).toBe(AMBIGUOUS_CATEGORY_PLACEHOLDER);
    }
  });

  test('the 15 placeholder-category entries carry a verification note flagging them for review', () => {
    const { AMBIGUOUS_CATEGORY_PLACEHOLDER, AMBIGUOUS_CATEGORY_NOTE } = require('../constants/destinationCategories');
    const flagged = LOCATIONS.filter((e) => e.category === AMBIGUOUS_CATEGORY_PLACEHOLDER);
    expect(flagged).toHaveLength(15);
    for (const entry of flagged) {
      const doc = toDestinationDoc(entry);
      expect(doc.verification.verificationNotes).toBe(AMBIGUOUS_CATEGORY_NOTE);
    }
  });

  test('raw reference points keep the literal supplied address as their name (nothing invented)', () => {
    const raw = LOCATIONS.find((e) => e.slug === 'biliran-real-location-021');
    expect(raw.name).toBe('H7H3+6P9, Unnamed Road, Naval, Biliran');
  });

  // ─── Draft / pending — never public, never auto-verified ────────────────────

  test('import produces draft + pending records that the PUBLIC destinations endpoint never returns', async () => {
    await importRealLocations({ connect: false });
    const res = await request(app).get('/api/v1/destinations');
    expect(res.status).toBe(200);
    const slugs = res.body.data.map((d) => d.slug);
    for (const entry of LOCATIONS) expect(slugs).not.toContain(entry.slug);

    const stored = await Destination.find({ slug: { $regex: /^biliran-real-location-/ } });
    expect(stored).toHaveLength(21);
    for (const d of stored) {
      expect(d.publicationStatus).toBe('draft');
      expect(d.verificationStatus).toBe('pending');
      expect(d.isFieldVerified).toBe(false);
    }
  });

  test('every imported record is visible to the admin "all destinations" endpoint', async () => {
    await importRealLocations({ connect: false });
    const admin = await createUser({ role: 'admin' });
    const res = await request(app).get('/api/v1/destinations/admin/all').set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    const slugs = res.body.data.map((d) => d.slug);
    for (const entry of LOCATIONS) expect(slugs).toContain(entry.slug);
  });

  // ─── Idempotency / safety ────────────────────────────────────────────────────

  test('running the importer twice creates no duplicates and reports the second run as unchanged', async () => {
    const first = await importRealLocations({ connect: false });
    expect(first.created).toBe(21);
    expect(first.updated).toBe(0);

    const second = await importRealLocations({ connect: false });
    expect(second.created).toBe(0);
    expect(second.unchanged).toBe(21);

    const count = await Destination.countDocuments({ slug: { $regex: /^biliran-real-location-/ } });
    expect(count).toBe(21); // not 42
  });

  test('re-running the import does not touch unrelated existing destinations, even ones with a colliding real-world name', async () => {
    // A pre-existing, unrelated "Agta Beach" with DIFFERENT coordinates (mirrors the real demo-seed
    // collision discovered during the audit) must survive the import completely untouched.
    const unrelated = await createDestination({
      slug: 'agta-beach',
      name: 'Agta Beach',
      category: 'Beach',
      geoJson: { type: 'Point', coordinates: [124.3789, 11.6167] },
    });

    await importRealLocations({ connect: false });

    const stillThere = await Destination.findById(unrelated._id);
    expect(stillThere).not.toBeNull();
    expect(stillThere.geoJson.coordinates).toEqual([124.3789, 11.6167]); // untouched
    const totalDestinations = await Destination.countDocuments({});
    expect(totalDestinations).toBe(22); // the 1 unrelated + 21 imported — nothing deleted, nothing merged
  });

  test('the import never deletes anything: unrelated collections (Users, Routes) are untouched', async () => {
    const admin = await createUser({ role: 'admin' });
    const dest = await createDestination();
    const route = await Route.create({
      routeId: `route-${Date.now()}`,
      label: 'Recommended',
      originName: 'Naval Port',
      destinationId: dest._id,
      destinationName: dest.name,
      totalFarePHP: 50,
      totalDurationMinutes: 30,
      numberOfTransfers: 0,
      routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Naval Port', toName: dest.name, transportMode: 'Multicab', farePHP: 50, durationMinutes: 30 }],
    });

    await importRealLocations({ connect: false });

    expect(await Destination.findById(admin._id.equals ? dest._id : dest._id)).not.toBeNull();
    expect(await Route.findById(route._id)).not.toBeNull();
    const { createUser: _cu } = require('./helpers/factories');
    void _cu;
    const User = require('../models/User');
    expect(await User.findById(admin._id)).not.toBeNull();
  });

  // ─── Admin authorization still applies to the imported records ──────────────

  test('a non-admin cannot edit an imported record; an admin can', async () => {
    await importRealLocations({ connect: false });
    const imported = await Destination.findOne({ slug: 'biliran-real-location-008' });
    const tourist = await createUser({ role: 'tourist' });
    const admin = await createUser({ role: 'admin' });

    const denied = await request(app)
      .patch(`/api/v1/destinations/${imported._id}`)
      .set('Authorization', `Bearer ${tokenFor(tourist)}`)
      .send({ description: 'hack' });
    expect(denied.status).toBe(403);

    const allowed = await request(app)
      .patch(`/api/v1/destinations/${imported._id}`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ description: 'Reviewed by Tourism Office' });
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.description).toBe('Reviewed by Tourism Office');
  });

  // ─── Recommendation-engine regression ────────────────────────────────────────

  test('existing recommendation code is unaffected: it still matches routes by originName/destinationId and ignores the newly-imported, route-less destinations', async () => {
    const dest = await createDestination({ name: 'Existing Spot', publicationStatus: 'published' });
    await Route.create({
      routeId: `reco-${Date.now()}`,
      label: 'Recommended',
      originName: 'Naval Port',
      destinationId: dest._id,
      destinationName: dest.name,
      totalFarePHP: 40,
      totalDurationMinutes: 20,
      numberOfTransfers: 0,
      routeType: 'Land',
      steps: [{ sequence: 1, fromName: 'Naval Port', toName: dest.name, transportMode: 'Multicab', farePHP: 40, durationMinutes: 20 }],
    });

    await importRealLocations({ connect: false }); // 21 new destinations, deliberately NO routes for them

    const routes = await recommendRoutes({ originName: 'Naval Port', destinationId: dest._id });
    expect(routes).toHaveLength(1);
    expect(routes[0].destinationId.toString()).toBe(dest._id.toString());

    // None of the imported points have any route pointing at them — recommending against one of
    // them must return nothing, not throw, and not accidentally match on geography.
    const imported = await Destination.findOne({ slug: 'biliran-real-location-001' });
    const none = await recommendRoutes({ originName: 'Naval Port', destinationId: imported._id });
    expect(none).toHaveLength(0);
  });
});
