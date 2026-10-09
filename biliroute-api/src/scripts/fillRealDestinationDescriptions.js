const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

const Destination = require('../models/Destination');

/**
 * Fills in `description` and `content.thingsToDo` for the handful of REAL, named destinations
 * among the bulk `biliran-real-location-*` imports — the ones with an actual place name, not a
 * raw Google Maps Plus Code. Content below is compiled from public tourism sources (cited in the
 * description text itself), NOT from BiliRoute's own on-site field survey — so `isFieldVerified`
 * and `verificationStatus` are deliberately left untouched (still false/pending), unlike
 * Sambawan Island's description, which explicitly says "on-site primary research."
 *
 * Deliberately NOT touched: images/gallery (the admin is uploading those personally), fees,
 * packages, travelInfo (fares/times/difficulty) — those are operational facts that change and
 * need real verification, not a web search. Only descriptive/informational text is set here.
 *
 * Non-destructive: only sets `description` + `content.thingsToDo` via targeted $set, matching
 * every other import script in this folder (upsert-free here since these documents already exist
 * — this never creates or deletes a destination, only fills two fields on specific existing ones).
 *
 * Run: node src/scripts/fillRealDestinationDescriptions.js
 */

const SOURCE_NOTE = ' (Compiled from public tourism sources — not yet BiliRoute field-verified.)';

const UPDATES = [
  {
    slug: 'biliran-real-location-008', // Agta Beach, Almeria
    description:
      "Biliran's most popular beach, with powdery white sand and the calm turquoise waters of the " +
      'Biliran Strait, facing nearby Dalutan Island. A family-run resort here has welcomed guests ' +
      'since the early 1980s.' + SOURCE_NOTE,
    thingsToDo: ['Swimming', 'Snorkeling', 'Kayaking', 'Island Hopping to Dalutan Island', 'Sunset Viewing'],
  },
  {
    slug: 'biliran-real-location-019', // Higatangan Beach, Naval
    description:
      "Home to the Philippines' only shifting sandbar — a roughly 200-meter tongue of white sand off " +
      'Barangay Mabini that moves with the monsoon. Reached by about a 45-minute boat ride from Naval, ' +
      "the island also has a sea cave, a watchtower, and the 'Capilla del Mar' underwater chapel." +
      SOURCE_NOTE,
    thingsToDo: ['Sandbar Walking', 'Sunrise Watching', 'Cliff Diving', 'Scuba Diving', 'Cycling the Circumferential Road'],
  },
  {
    slug: 'biliran-real-location-016', // Kasabangan Falls, Cabucgayan
    description:
      'A 13-tier waterfall system in Brgy. Balaquid, reached via a short monkey-rail walk along a creek ' +
      'and developed into a leisure park about 20 minutes from Cabucgayan town proper. Its name comes ' +
      'from the Visayan word for "meeting place," where several mountain streams converge.' + SOURCE_NOTE,
    thingsToDo: ['Swimming', 'Picnicking', 'Waterfall Trekking'],
  },
  {
    slug: 'biliran-real-location-017', // Kumpay Hills, Biliran
    description:
      'A nature park in Barangay Canila named after the fodder grass still growing on its slopes, once ' +
      "part of a cattle ranch. It holds the province's first national historical marker, unveiled in " +
      "2008 for Biliran pueblo's 296th founding anniversary, near the Padre Gaspar Shrine." + SOURCE_NOTE,
    thingsToDo: ['Nature Walking', 'Historical Marker Visit', 'Hiking'],
  },
  {
    slug: 'biliran-real-location-015', // Saob Falls, Cabucgayan
    description:
      'The tallest waterfall in Biliran province at about 100 meters, tucked in Brgy. Balaquid as the ' +
      'dramatic seventh tier of the Kasabangan Falls system. Reaching its basin takes a rugged ' +
      '45-minute river trek through boulders and chest-deep water, popular for rappelling and ' +
      'photography.' + SOURCE_NOTE,
    thingsToDo: ['Waterfall Rappelling', 'River Trekking', 'Nature Photography'],
  },
  {
    slug: 'biliran-real-location-014', // Tomalistis Waterfalls, Caibiran
    description:
      'A falls-to-sea waterfall in Brgy. Asug, about 5 minutes from the town center, known locally for ' +
      'some of the sweetest-tasting fresh water around. It pours straight into the sea and is reachable ' +
      'only at low tide or by boat, with cottages and a boardwalk built for visitors.' + SOURCE_NOTE,
    thingsToDo: ['Swimming', 'Dipping in the Falls-to-Sea Pool', 'Photography'],
  },
];

async function fillRealDestinationDescriptions({ connect = true } = {}) {
  if (connect) {
    await mongoose.connect(process.env.MONGO_URI);
  }

  const results = { updated: 0, skipped: 0, notFound: 0, names: [] };

  for (const entry of UPDATES) {
    const dest = await Destination.findOne({ slug: entry.slug });
    if (!dest) {
      results.notFound += 1;
      continue;
    }

    dest.description = entry.description;
    dest.content.thingsToDo = entry.thingsToDo;
    await dest.save();

    results.updated += 1;
    results.names.push(dest.name);
  }

  return results;
}

if (require.main === module) {
  (async () => {
    try {
      console.log('🔄 Connecting to MongoDB...');
      const results = await fillRealDestinationDescriptions();
      console.log(`✅ Updated ${results.updated} destination(s), ${results.notFound} not found.`);
      console.log(`   Updated: ${results.names.join(', ')}`);
      await mongoose.disconnect();
      process.exit(0);
    } catch (error) {
      console.error('❌ Update failed:', error.message);
      process.exit(1);
    }
  })();
}

module.exports = { fillRealDestinationDescriptions, UPDATES };
