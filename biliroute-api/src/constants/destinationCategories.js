// A Destination is either a tourist attraction ("Go"), a restaurant/eatery ("Eat"), or an
// accommodation ("Stay") — `listingType` picks which, and which `category` values are valid
// depends on it. Single source of truth, mirrored in biliroute-admin-web's TS constants.

const LISTING_TYPES = ['Go', 'Eat', 'Stay'];

const CATEGORY_BY_LISTING_TYPE = {
  Go: ['Beach', 'Pools', 'Waterfalls', 'Highland Views', 'Hot Springs', 'Hiking', 'Islands'],
  Eat: ['Restaurant', 'Carinderia', 'Cafe', 'Street Food', 'Bakery'],
  Stay: ['Resort', 'Hotel', 'Homestay', 'Lodge', 'Guesthouse'],
};

// Flattened union — the coarse Mongoose-level `enum` gate; the real per-listingType gate is the
// custom validator in Destination.js that checks CATEGORY_BY_LISTING_TYPE directly.
const ALL_CATEGORIES = [...new Set(Object.values(CATEGORY_BY_LISTING_TYPE).flat())];

// A destination with no defensible category mapping gets this placeholder plus a note flagging it
// for manual review — never silently guessed as something specific. Shared by importRealLocations.js
// and migrateDestinationCategoriesAndListingType.js so the convention stays identical either way.
const AMBIGUOUS_CATEGORY_PLACEHOLDER = 'Hiking';
const AMBIGUOUS_CATEGORY_NOTE = 'AUTO-MIGRATED PLACEHOLDER CATEGORY — needs Tourism Office review before publish.';

module.exports = {
  LISTING_TYPES,
  CATEGORY_BY_LISTING_TYPE,
  ALL_CATEGORIES,
  AMBIGUOUS_CATEGORY_PLACEHOLDER,
  AMBIGUOUS_CATEGORY_NOTE,
};
