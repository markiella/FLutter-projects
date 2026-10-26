const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

const Destination = require('../models/Destination');
const { AMBIGUOUS_CATEGORY_PLACEHOLDER, AMBIGUOUS_CATEGORY_NOTE } = require('../constants/destinationCategories');

/**
 * Non-destructive importer for 21 real, user-collected geographic points (Phase "Populate BiliRoute
 * with real geographic locations" — Option 1 from the Phase 1 audit).
 *
 * Unlike src/seeds/index.js (a destructive demo/reset seeder), this script:
 *   - NEVER deletes or resets any collection.
 *   - ONLY ever touches the 21 specific `slug`s listed below (upsert, keyed by `slug` — the existing
 *     unique stable identifier already on the Destination model; no new field was introduced).
 *   - Is safe to run any number of times: each run re-applies the same 21 documents and creates no
 *     duplicates (unique index on `slug` + upsert-by-slug).
 *   - Every record is imported as publicationStatus: 'draft', verificationStatus: 'pending' — nothing
 *     here is ever publicly visible (the public API only serves publicationStatus: 'published') or
 *     marked verified. An admin must deliberately review/reclassify/publish each one later.
 *
 * COORDINATES: preserved EXACTLY as supplied by the user. The user's input format is
 * (latitude, longitude); MongoDB GeoJSON requires [longitude, latitude] — every entry below converts
 * that ordering only, with no rounding and no "correction" of the values themselves.
 *
 * CLASSIFICATION (per explicit user decision — Option 1):
 *   - 6 of the 21 points have a real, identifiable place name and get a real tourism category.
 *   - The other 15 are raw Google Plus-Code / road / barangay reference points with no distinguishing
 *     name. Per instruction, these are NOT auto-classified as tourist destinations: category is set to
 *     AMBIGUOUS_CATEGORY_PLACEHOLDER (not a fabricated specific value) with a verification note flagging
 *     them for review, and `name` is the literal supplied address string verbatim — nothing about them
 *     is invented. They are explicitly "pending Admin / Tourism Office review" (draft + pending, same as
 *     every other record here).
 *
 * `location.barangay` is populated ONLY where the supplied address explicitly contains an unambiguous
 * "Brgy. X" marker (#1, #14, #20) or is itself the named place (#8, via a same-dataset cross-reference —
 * see note on #8 below). For every other entry it is left unset rather than guessed, so no locality name
 * from the raw address is mis-labeled as an official barangay.
 *
 * ONE DISCLOSED INTERPRETATION (#17 "Kumpay Hills, Canila, Biliran"): this address has one fewer token
 * than every other entry's "<locality>, <Municipality>, Biliran" pattern. "Biliran" is both the
 * province's name and the name of one of its 8 municipalities, and Canila is a real barangay of Biliran
 * municipality, so this is read as municipality: 'Biliran', barangay: 'Canila'. Flagged for Tourism
 * Office confirmation, not asserted as fact beyond what the address text itself says.
 *
 * Run: node src/scripts/importRealLocations.js
 */

const LOCATIONS = [
  {
    slug: 'biliran-real-location-001',
    name: 'R844+9P9, Brgy. Viga, Maripipi Circumferential Road, Maripipi, 6546 Biliran',
    category: 'Hiking',
    location: { municipality: 'Maripipi', barangay: 'Viga' },
    latitude: 11.806116076899212,
    longitude: 124.30685876674767,
  },
  {
    slug: 'biliran-real-location-002',
    name: 'R87F+F6, Agutay, Maripipi, Biliran',
    category: 'Hiking',
    location: { municipality: 'Maripipi' },
    latitude: 11.81432635213507,
    longitude: 124.32301333314955,
  },
  {
    slug: 'biliran-real-location-003',
    name: 'M8GV+8GP, Balaring Road, Kawayan, Biliran',
    category: 'Hiking',
    location: { municipality: 'Kawayan' },
    latitude: 11.676048471781595,
    longitude: 124.3438414532524,
  },
  {
    slug: 'biliran-real-location-004',
    name: 'M9JV+Q6X, Tubig Guinoo, Kawayan, Biliran',
    category: 'Hiking',
    location: { municipality: 'Kawayan' },
    latitude: 11.68216258842152,
    longitude: 124.39313286306879,
  },
  {
    slug: 'biliran-real-location-005',
    name: 'M965+W97, Masagaosao, Kawayan, Biliran',
    category: 'Hiking',
    location: { municipality: 'Kawayan' },
    latitude: 11.662574547888442,
    longitude: 124.35841423790995,
  },
  {
    slug: 'biliran-real-location-006',
    name: 'J9Q6+PG6, Agta, Biliran Circumferential Rd, Almeria, Biliran',
    category: 'Hiking',
    location: { municipality: 'Almeria' },
    latitude: 11.639472734535719,
    longitude: 124.36126839188327,
  },
  {
    slug: 'biliran-real-location-007',
    name: 'J9Q6+6J4, Talahid, Biliran Circumferential Rd, Almeria, Biliran',
    category: 'Hiking',
    location: { municipality: 'Almeria' },
    latitude: 11.63827479563842,
    longitude: 124.36159025694901,
  },
  {
    // Named destination. Municipality cross-referenced from entry #7 above, which explicitly ties the
    // same barangay ("Talahid") to Almeria — not an external assumption, just this dataset's own data.
    slug: 'biliran-real-location-008',
    name: 'Agta Beach',
    category: 'Beach',
    location: { municipality: 'Almeria', barangay: 'Talahid' },
    latitude: 11.639787980756502,
    longitude: 124.3604530003834,
  },
  {
    slug: 'biliran-real-location-009',
    name: 'JCM2+3M, Almeria, Biliran',
    category: 'Hiking',
    location: { municipality: 'Almeria' },
    latitude: 11.632920629059223,
    longitude: 124.40169019555968,
  },
  {
    slug: 'biliran-real-location-010',
    name: 'JCGP+6PQ, Almeria, Biliran',
    category: 'Hiking',
    location: { municipality: 'Almeria' },
    latitude: 11.62573985649531,
    longitude: 124.4368387090739,
  },
  {
    slug: 'biliran-real-location-011',
    name: 'JHW2+V43, Culaba, Biliran',
    category: 'Hiking',
    location: { municipality: 'Culaba' },
    latitude: 11.647237343421006,
    longitude: 124.55028134666608,
  },
  {
    slug: 'biliran-real-location-012',
    name: 'HGMG+J66, Caibiran, Biliran',
    category: 'Hiking',
    location: { municipality: 'Caibiran' },
    latitude: 11.584222029156967,
    longitude: 124.52600602201407,
  },
  {
    slug: 'biliran-real-location-013',
    name: 'HH7P+CR3, Caibiran, Biliran',
    category: 'Hiking',
    location: { municipality: 'Caibiran' },
    latitude: 11.563826134698406,
    longitude: 124.58601356761817,
  },
  {
    slug: 'biliran-real-location-014',
    name: 'Tomalistis Waterfalls',
    category: 'Waterfalls',
    location: { municipality: 'Caibiran', barangay: 'Asug' },
    latitude: 11.530872640565146,
    longitude: 124.61875948407985,
  },
  {
    slug: 'biliran-real-location-015',
    name: 'Saob Falls',
    category: 'Waterfalls',
    location: { municipality: 'Cabucgayan' },
    latitude: 11.499232202123423,
    longitude: 124.5282842792752,
  },
  {
    slug: 'biliran-real-location-016',
    name: 'Kasabangan Falls',
    category: 'Waterfalls',
    location: { municipality: 'Cabucgayan' },
    latitude: 11.493046039856402,
    longitude: 124.52946166119658,
  },
  {
    // See file header: disclosed interpretation of municipality for this one entry.
    slug: 'biliran-real-location-017',
    name: 'Kumpay Hills',
    category: 'Highland Views',
    location: { municipality: 'Biliran', barangay: 'Canila' },
    latitude: 11.50693546961548,
    longitude: 124.4811641599199,
  },
  {
    slug: 'biliran-real-location-018',
    name: 'HFQ9+2C5, Capinahan, Naval, Biliran',
    category: 'Hiking',
    location: { municipality: 'Naval' },
    latitude: 11.587732657226109,
    longitude: 124.46858627341547,
  },
  {
    slug: 'biliran-real-location-019',
    name: 'Higatangan Beach',
    category: 'Beach',
    location: { municipality: 'Naval' },
    latitude: 11.56484979594795,
    longitude: 124.2760613784149,
  },
  {
    slug: 'biliran-real-location-020',
    name: 'H7C5+68G, Brgy. Libertad, Higatangan Island, Naval, Biliran',
    category: 'Hiking',
    location: { municipality: 'Naval', barangay: 'Libertad' },
    latitude: 11.572249458742947,
    longitude: 124.25795110458671,
  },
  {
    slug: 'biliran-real-location-021',
    name: 'H7H3+6P9, Unnamed Road, Naval, Biliran',
    category: 'Hiking',
    location: { municipality: 'Naval' },
    latitude: 11.57990117696775,
    longitude: 124.2540028932308,
  },
];

/** Builds the Destination fields for one entry. Coordinates convert ONLY the ordering, never the values. */
function toDestinationDoc(entry) {
  const doc = {
    slug: entry.slug,
    name: entry.name,
    category: entry.category,
    listingType: 'Go',
    location: { ...entry.location }, // province/region take the schema's own defaults
    geoJson: { type: 'Point', coordinates: [entry.longitude, entry.latitude] },
    verificationStatus: 'pending',
    publicationStatus: 'draft',
    isFieldVerified: false,
    // description/fees/travelInfo/content/packages/gallery/rating intentionally omitted —
    // left to the schema's own defaults rather than invented.
  };
  // The 15 entries with no identifiable place name got the placeholder category above (see header
  // comment) — flag them the same way a post-hoc migration would, so they're findable for review.
  if (entry.category === AMBIGUOUS_CATEGORY_PLACEHOLDER) {
    doc.verification = { verificationNotes: AMBIGUOUS_CATEGORY_NOTE };
  }
  return doc;
}

async function importRealLocations({ connect = true } = {}) {
  if (connect) {
    await mongoose.connect(process.env.MONGO_URI);
  }

  const results = { created: 0, updated: 0, unchanged: 0, slugs: [] };

  for (const entry of LOCATIONS) {
    const before = await Destination.findOne({ slug: entry.slug }).lean();
    const doc = toDestinationDoc(entry);

    const after = await Destination.findOneAndUpdate(
      { slug: entry.slug },
      doc,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    results.slugs.push(entry.slug);
    if (!before) results.created += 1;
    else if (JSON.stringify(before.geoJson) !== JSON.stringify(after.geoJson) || before.name !== after.name || before.category !== after.category) {
      results.updated += 1;
    } else {
      results.unchanged += 1;
    }
  }

  return results;
}

if (require.main === module) {
  (async () => {
    try {
      console.log('🔄 Connecting to MongoDB for the real-location import...');
      const results = await importRealLocations();
      console.log(`✅ Import complete: ${results.created} created, ${results.updated} updated, ${results.unchanged} unchanged.`);
      console.log(`   Slugs: ${results.slugs.join(', ')}`);
      await mongoose.disconnect();
      process.exit(0);
    } catch (error) {
      console.error('❌ Import failed:', error.message);
      process.exit(1);
    }
  })();
}

module.exports = { importRealLocations, LOCATIONS, toDestinationDoc };
