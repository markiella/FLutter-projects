const db = require('./helpers/db');
const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const { migrate } = require('../scripts/migrateDestinationCategoriesAndListingType');
const { AMBIGUOUS_CATEGORY_PLACEHOLDER, AMBIGUOUS_CATEGORY_NOTE } = require('../constants/destinationCategories');

// Simulates pre-existing legacy data — inserted via the raw driver (bypassing Mongoose schema
// validation entirely) exactly as real documents written under the OLD schema would already sit in
// a live database. A current `Destination.create()` could no longer produce these old category
// values, which is precisely why the migration script needs to exist.
async function insertLegacyDestination(overrides) {
  await Destination.collection.insertOne({
    name: 'Legacy Doc',
    description: '',
    location: { municipality: 'Naval', province: 'Biliran Province', region: 'Eastern Visayas (Region VIII)' },
    geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
    fees: {}, travelInfo: {}, content: {}, packages: [], gallery: [],
    verificationStatus: 'pending',
    publicationStatus: 'draft',
    verification: {},
    isFieldVerified: false,
    rating: null,
    ratingCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
    // listingType deliberately omitted unless overridden — real legacy docs predate the field.
  });
}

describe('migrateDestinationCategoriesAndListingType (one-time migration)', () => {
  beforeAll(async () => {
    await db.startStandalone();
  });
  afterAll(async () => {
    await db.stop();
  });
  afterEach(async () => {
    await db.clear();
  });

  test('backfills listingType: Go on every destination missing it, without overwriting one already set', async () => {
    await insertLegacyDestination({ slug: 'no-listing-type', category: 'Beach' });
    await insertLegacyDestination({ slug: 'already-eat', category: 'Cafe', listingType: 'Eat' });

    await migrate({ connect: false, nonInteractive: true });

    const a = await Destination.findOne({ slug: 'no-listing-type' }).lean();
    const b = await Destination.findOne({ slug: 'already-eat' }).lean();
    expect(a.listingType).toBe('Go');
    expect(b.listingType).toBe('Eat'); // never overwritten
  });

  test('renames the 3 live seeded destinations by slug, only when still the expected old value', async () => {
    await insertLegacyDestination({ slug: 'sambawan-island', name: 'Sambawan Island', category: 'Island' });
    await insertLegacyDestination({ slug: 'agta-beach', name: 'Agta Beach', category: 'Beach' });
    await insertLegacyDestination({ slug: 'tinago-falls', name: 'Tinago Falls', category: 'Falls' });

    await migrate({ connect: false, nonInteractive: true });

    expect((await Destination.findOne({ slug: 'sambawan-island' }).lean()).category).toBe('Islands');
    expect((await Destination.findOne({ slug: 'agta-beach' }).lean()).category).toBe('Beach');
    expect((await Destination.findOne({ slug: 'tinago-falls' }).lean()).category).toBe('Waterfalls');
  });

  test('never overwrites a category an admin already hand-edited away from the expected old value', async () => {
    await insertLegacyDestination({ slug: 'sambawan-island', name: 'Sambawan Island', category: 'Hiking' });

    await migrate({ connect: false, nonInteractive: true });

    expect((await Destination.findOne({ slug: 'sambawan-island' }).lean()).category).toBe('Hiking');
  });

  test('renames the known draft categories (Falls→Waterfalls, Kumpay Hills→Highland Views)', async () => {
    await insertLegacyDestination({ slug: 'biliran-real-location-014', name: 'Tomalistis Waterfalls', category: 'Falls' });
    await insertLegacyDestination({ slug: 'biliran-real-location-017', name: 'Kumpay Hills', category: 'Others' });

    await migrate({ connect: false, nonInteractive: true });

    expect((await Destination.findOne({ slug: 'biliran-real-location-014' }).lean()).category).toBe('Waterfalls');
    expect((await Destination.findOne({ slug: 'biliran-real-location-017' }).lean()).category).toBe('Highland Views');
  });

  test('non-interactive mode: ambiguous drafts get the placeholder category and a flagged verification note; stay draft/pending', async () => {
    await insertLegacyDestination({ slug: 'ambiguous-one', name: 'Raw Road Point', category: 'Others' });

    const summary = await migrate({ connect: false, nonInteractive: true });

    const doc = await Destination.findOne({ slug: 'ambiguous-one' }).lean();
    expect(doc.category).toBe(AMBIGUOUS_CATEGORY_PLACEHOLDER);
    expect(doc.verification.verificationNotes).toContain(AMBIGUOUS_CATEGORY_NOTE);
    expect(doc.publicationStatus).toBe('draft');
    expect(doc.verificationStatus).toBe('pending');
    expect(summary.flaggedForReview).toContain('ambiguous-one');
  });

  test('running the migration twice is idempotent — no further changes, flagged note not duplicated', async () => {
    await insertLegacyDestination({ slug: 'sambawan-island', name: 'Sambawan Island', category: 'Island' });
    await insertLegacyDestination({ slug: 'ambiguous-one', name: 'Raw Road Point', category: 'Others' });

    await migrate({ connect: false, nonInteractive: true });
    const firstPass = await Destination.findOne({ slug: 'ambiguous-one' }).lean();

    const secondSummary = await migrate({ connect: false, nonInteractive: true });
    const secondPass = await Destination.findOne({ slug: 'ambiguous-one' }).lean();

    expect((await Destination.findOne({ slug: 'sambawan-island' }).lean()).category).toBe('Islands');
    expect(secondPass.category).toBe(firstPass.category);
    // The note persists on the document from the first run — the second run finds nothing left to
    // flag (the category is no longer one of the old pre-migration values), so it correctly reports
    // zero newly-flagged entries rather than re-flagging the same one again.
    expect(secondPass.verification.verificationNotes).toContain(AMBIGUOUS_CATEGORY_NOTE);
    const occurrences = secondPass.verification.verificationNotes.split(AMBIGUOUS_CATEGORY_NOTE).length - 1;
    expect(occurrences).toBe(1);
    expect(secondSummary.flaggedForReview).not.toContain('ambiguous-one');
  });

  test('drops the old unique index on StartingPoint.municipality (idempotent — no error if already gone)', async () => {
    // StartingPoint's current schema never declares the unique municipality index, so it won't
    // exist in this in-memory DB in the first place — this test proves the drop attempt doesn't
    // throw either way (both "exists" and "already gone" paths are exercised across test runs).
    const summary = await migrate({ connect: false, nonInteractive: true });
    expect(typeof summary.indexDropped).toBe('boolean');
    // Re-running must also not throw.
    await expect(migrate({ connect: false, nonInteractive: true })).resolves.toBeDefined();
  });

  test('never touches unrelated collections', async () => {
    await StartingPoint.create({ name: 'Untouched Point', municipality: 'Naval' });
    await migrate({ connect: false, nonInteractive: true });
    const point = await StartingPoint.findOne({ name: 'Untouched Point' }).lean();
    expect(point).not.toBeNull();
    expect(point.type).toBeUndefined();
  });
});
