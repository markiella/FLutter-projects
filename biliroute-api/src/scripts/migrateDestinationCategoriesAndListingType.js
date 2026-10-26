const mongoose = require('mongoose');
const dotenv = require('dotenv');
const readline = require('readline');

dotenv.config();

const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const {
  CATEGORY_BY_LISTING_TYPE,
  AMBIGUOUS_CATEGORY_PLACEHOLDER,
  AMBIGUOUS_CATEGORY_NOTE,
} = require('../constants/destinationCategories');

/**
 * One-time, non-destructive migration for the new `listingType` field and the replaced "Where to Go"
 * category enum (Island/Beach/Falls/Forest/Historical/Others → Beach/Pools/Waterfalls/Highland
 * Views/Hot Springs/Hiking/Islands). Same safety pattern as importStartingPoints.js/
 * importRealLocations.js: upsert/update-by-stable-key, never deletes, safe to re-run.
 *
 * What it does, in order:
 *   1. Backfills `listingType: 'Go'` on every Destination that doesn't already have one set.
 *   2. Renames the 3 live seeded destinations' categories (by slug, only if still the expected old
 *      value — never overwrites a category an admin already hand-edited to something else).
 *   3. Renames the `biliran-real-location-*` drafts' categories where a real mapping exists
 *      (Falls→Waterfalls, Kumpay Hills→Highland Views — a disclosed inference from its own name,
 *      same convention importRealLocations.js already uses for this entry). The remaining drafts
 *      (raw Plus-Code/road-reference points, category 'Others', no defensible new-enum mapping)
 *      are either interactively reviewed (default, real terminal) or given a placeholder category
 *      plus a verification note flagging them for manual Tourism Office review (--non-interactive).
 *      Every touched draft stays `draft`/`pending` — a placeholder can never reach tourists.
 *   4. Drops StartingPoint's old unique index on `municipality` (ignored if already gone) — Mongoose
 *      won't drop a pre-existing index on its own just because the schema no longer declares it. No
 *      `type` is back-assigned to existing starting points; that's new data entry, not a migration.
 *
 * Run: node src/scripts/migrateDestinationCategoriesAndListingType.js [--non-interactive]
 */

const GO_CATEGORIES = CATEGORY_BY_LISTING_TYPE.Go;

const LIVE_RENAMES = [
  { slug: 'sambawan-island', from: 'Island', to: 'Islands' },
  { slug: 'agta-beach', from: 'Beach', to: 'Beach' },
  { slug: 'tinago-falls', from: 'Falls', to: 'Waterfalls' },
];

const DRAFT_RENAMES = [
  { slug: 'biliran-real-location-008', from: 'Beach', to: 'Beach' },
  { slug: 'biliran-real-location-014', from: 'Falls', to: 'Waterfalls' },
  { slug: 'biliran-real-location-015', from: 'Falls', to: 'Waterfalls' },
  { slug: 'biliran-real-location-016', from: 'Falls', to: 'Waterfalls' },
  { slug: 'biliran-real-location-017', from: 'Others', to: 'Highland Views' }, // Kumpay Hills
  { slug: 'biliran-real-location-019', from: 'Beach', to: 'Beach' },
];

function prompt(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function resolveAmbiguousCategory(doc, { interactive, rl }) {
  if (!interactive) {
    return { category: AMBIGUOUS_CATEGORY_PLACEHOLDER, flagged: true };
  }
  console.log(`\n  "${doc.name}" (${doc.slug}) — current category: ${doc.category}`);
  GO_CATEGORIES.forEach((c, i) => console.log(`    ${i + 1}. ${c}`));
  const answer = await prompt(rl, '  Pick 1-7, or press Enter to defer: ');
  const index = parseInt(answer, 10);
  if (Number.isInteger(index) && index >= 1 && index <= GO_CATEGORIES.length) {
    return { category: GO_CATEGORIES[index - 1], flagged: false };
  }
  return { category: AMBIGUOUS_CATEGORY_PLACEHOLDER, flagged: true };
}

async function migrate({ connect = true, nonInteractive = false } = {}) {
  if (connect) {
    await mongoose.connect(process.env.MONGO_URI);
  }

  const summary = { listingTypeBackfilled: 0, categoriesRenamed: 0, flaggedForReview: [], indexDropped: false };

  // 1. Backfill listingType
  const backfillResult = await Destination.updateMany(
    { listingType: { $exists: false } },
    { $set: { listingType: 'Go' } }
  );
  summary.listingTypeBackfilled = backfillResult.modifiedCount || 0;

  // 2 & 3a. Known renames (live + draft)
  for (const { slug, from, to } of [...LIVE_RENAMES, ...DRAFT_RENAMES]) {
    const res = await Destination.findOneAndUpdate(
      { slug, category: from },
      { $set: { category: to } },
      { new: true }
    );
    if (res) summary.categoriesRenamed += 1;
  }

  // 3b. Ambiguous drafts — anything still carrying an old, now-invalid category value.
  const OLD_CATEGORIES = ['Island', 'Falls', 'Forest', 'Historical', 'Others'];
  const ambiguous = await Destination.find({ category: { $in: OLD_CATEGORIES } });

  const interactive = !nonInteractive && Boolean(process.stdin.isTTY);
  const rl = interactive ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;

  for (const doc of ambiguous) {
    const { category, flagged } = await resolveAmbiguousCategory(doc, { interactive, rl });
    doc.category = category;
    if (flagged) {
      if (!doc.verification) doc.verification = {};
      if (!(doc.verification.verificationNotes || '').includes(AMBIGUOUS_CATEGORY_NOTE)) {
        doc.verification.verificationNotes = [doc.verification.verificationNotes, AMBIGUOUS_CATEGORY_NOTE]
          .filter(Boolean)
          .join(' ');
      }
      summary.flaggedForReview.push(doc.slug);
    }
    await doc.save();
    summary.categoriesRenamed += 1;
  }

  if (rl) rl.close();

  // 4. StartingPoint index fixup — ignore if already dropped/never existed.
  try {
    await StartingPoint.collection.dropIndex('municipality_1');
    summary.indexDropped = true;
  } catch (err) {
    if (err.codeName !== 'IndexNotFound' && err.code !== 27) throw err;
  }

  return summary;
}

if (require.main === module) {
  (async () => {
    try {
      const nonInteractive = process.argv.includes('--non-interactive');
      console.log('🔄 Connecting to MongoDB for the category/listingType migration...');
      const summary = await migrate({ nonInteractive });
      console.log(`✅ Migration complete.`);
      console.log(`   listingType backfilled: ${summary.listingTypeBackfilled}`);
      console.log(`   categories renamed/reasserted: ${summary.categoriesRenamed}`);
      console.log(`   StartingPoint municipality index dropped: ${summary.indexDropped}`);
      if (summary.flaggedForReview.length > 0) {
        console.log(`\n⚠️  ${summary.flaggedForReview.length} destinations still need manual category review:`);
        summary.flaggedForReview.forEach((slug) => console.log(`     - ${slug}`));
      }
      await mongoose.disconnect();
      process.exit(0);
    } catch (error) {
      console.error('❌ Migration failed:', error.message);
      process.exit(1);
    }
  })();
}

module.exports = { migrate, LIVE_RENAMES, DRAFT_RENAMES, AMBIGUOUS_CATEGORY_PLACEHOLDER, AMBIGUOUS_CATEGORY_NOTE };
