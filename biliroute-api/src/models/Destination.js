const mongoose = require('mongoose');
const { LISTING_TYPES, CATEGORY_BY_LISTING_TYPE, ALL_CATEGORIES } = require('../constants/destinationCategories');
const { ISLANDS } = require('../constants/islands');

// ─── Sub-schemas ─────────────────────────────────────────────────────────────

const geoJsonPointSchema = new mongoose.Schema({
  type: { type: String, enum: ['Point'], required: true, default: 'Point' },
  // CRITICAL: MongoDB GeoJSON uses [longitude, latitude] — NOT [lat, lng]
  // Sambawan Island: [124.26429026111757, 11.766384941701004]
  coordinates: {
    type: [Number],
    required: true,
    validate: {
      validator: (v) => v.length === 2 && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90,
      message: 'coordinates must be [longitude, latitude] with valid ranges',
    },
  },
}, { _id: false });

const otherFeeSchema = new mongoose.Schema({
  label: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
}, { _id: false });

const feesSchema = new mongoose.Schema({
  entrance: { type: Number, default: 0, min: 0 },
  environmental: { type: Number, default: 0, min: 0 },
  cottage: { type: Number, default: null },
  other: { type: [otherFeeSchema], default: [] },
}, { _id: false });

const travelInfoSchema = new mongoose.Schema({
  estimatedTravelTimeFromNaval: { type: String, default: '' },
  availableTransportModes: { type: [String], default: [] },
  mobileSignal: { type: String, default: '' },
  bestVisitingSeason: { type: String, default: '' },
  difficulty: {
    type: String,
    enum: ['Easy', 'Moderate', 'Difficult', 'Extreme'],
    default: 'Moderate',
  },
  estimatedFareFromNaval: { type: Number, default: 0, min: 0 },
}, { _id: false });

const contentSchema = new mongoose.Schema({
  thingsToDo: { type: [String], default: [] },
  whatToBring: { type: [String], default: [] },
  safetyReminders: { type: [String], default: [] },
}, { _id: false });

const packageSchema = new mongoose.Schema({
  name: { type: String, required: true },
  pricePerPerson: { type: Number, required: true, min: 0 },
  duration: { type: String, required: true },
  inclusions: { type: [String], default: [] },
  isPopular: { type: Boolean, default: false },
}, { _id: false });

const galleryItemSchema = new mongoose.Schema({
  url: { type: String, required: true },
  caption: { type: String, default: '' },
  isPrimary: { type: Boolean, default: false },
}, { _id: false });

const verificationSchema = new mongoose.Schema({
  fieldSurveyId: { type: mongoose.Schema.Types.ObjectId, ref: 'FieldSurvey', default: null },
  surveyDate: { type: Date, default: null },
  surveyorTeam: { type: [String], default: [] },
  gpsAccuracyMeters: { type: Number, default: null },
  verificationNotes: { type: String, default: '' },
  verifiedBy: { type: String, default: null },
  verifiedAt: { type: Date, default: null },
  photoEvidenceUrls: { type: [String], default: [] },
}, { _id: false });

const locationSchema = new mongoose.Schema({
  municipality: { type: String, required: true },
  barangay: { type: String, default: null },
  province: { type: String, default: 'Biliran Province' },
  region: { type: String, default: 'Eastern Visayas (Region VIII)' },
}, { _id: false });

// ─── Main Destination Schema ──────────────────────────────────────────────────

const destinationSchema = new mongoose.Schema({
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  name: {
    type: String,
    required: [true, 'Destination name is required'],
    trim: true,
  },
  // Go (tourist attraction) / Eat (restaurant) / Stay (accommodation) — which `category` values are
  // valid depends on this (see CATEGORY_BY_LISTING_TYPE). Defaults to 'Go' so every destination
  // created before this field existed stays valid untouched.
  listingType: {
    type: String,
    enum: LISTING_TYPES,
    default: 'Go',
  },
  // The same place listed under another type (e.g. a resort that is both a place to go and a place to stay): kept as
  // separate listings, linked both ways. The app shows them as one map pin and "Also listed under" on the details.
  relatedListingIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
  category: {
    type: String,
    required: true,
    enum: ALL_CATEGORIES,
    validate: {
      // Only enforced here for document validation (save()/create(), where `this` is the full
      // document and `this.listingType` is reliable). findByIdAndUpdate's "update validators" run
      // this same function with `this` bound to the Query, not the document — `this.listingType`
      // would then silently read as undefined and wrongly default to 'Go' regardless of what the
      // update actually sets. Partial-update correctness is handled entirely by the
      // pre('findOneAndUpdate') hook below instead, which has full before/after context.
      validator: function (value) {
        if (typeof this.getUpdate === 'function') return true; // update-validator context — skip, see above
        const allowed = CATEGORY_BY_LISTING_TYPE[this.listingType || 'Go'] || [];
        return allowed.includes(value);
      },
      message: function (props) {
        const listingType = props.instance ? (props.instance.listingType || 'Go') : 'Go';
        const allowed = CATEGORY_BY_LISTING_TYPE[listingType] || [];
        return `Category "${props.value}" is not valid for listingType "${listingType}". Allowed: ${allowed.join(', ')}`;
      },
    },
  },
  description: { type: String, default: '' },
  location: { type: locationSchema, required: true },

  // GeoJSON Point — coordinates: [longitude, latitude]
  geoJson: {
    type: geoJsonPointSchema,
    required: true,
  },

  // The island the place stands on (src/constants/islands.js). A boat is needed only between two islands.
  // Empty until set: readers fall back to islandFor(coordinates, municipality).
  island: { type: String, enum: ISLANDS, default: undefined },

  fees:{ type: feesSchema, default: () => ({}) },
  travelInfo: { type: travelInfoSchema, default: () => ({}) },
  content: { type: contentSchema, default: () => ({}) },
  packages: { type: [packageSchema], default: [] },

  // Embedded gallery (URLs, max ~20 per destination)
  gallery: { type: [galleryItemSchema], default: [] },

  // Verification workflow: pending → fieldSurveyed → verified → published
  verificationStatus: {
    type: String,
    enum: ['pending', 'fieldSurveyed', 'verified', 'published', 'archived'],
    default: 'pending',
  },
  // Publication status is independent — can be surveyed but not yet published
  publicationStatus: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft',
  },
  verification: { type: verificationSchema, default: () => ({}) },

  // Quick flag for Flutter display badge
  isFieldVerified: { type: Boolean, default: false },

  rating: { type: Number, default: null, min: 0, max: 5 },

  // F18 — real tourist-review aggregate, kept separate from the legacy hand-set `rating` above.
  // Recomputed by `review.service.js` whenever a review is created/edited/hidden/unhidden, over
  // only `status: 'visible'` reviews. Null/0 until the destination's first visible review exists
  // — never backfilled or guessed from `rating`.
  ratingAverage: { type: Number, default: null, min: 0, max: 5 },
  ratingCount: { type: Number, default: 0, min: 0 },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

// A standalone field validator (above) only sees `this.listingType` reliably on save()/create() —
// findByIdAndUpdate (used by updateDestination) validates the raw update object, where a PATCH that
// only touches `category` wouldn't have `listingType` in scope to check against. This hook merges the
// existing document with whatever the update actually touches so a category/listingType mismatch is
// still caught on a partial PATCH, not just on create.
destinationSchema.pre('findOneAndUpdate', async function (next) {
  const update = this.getUpdate() || {};
  const set = update.$set || update;
  const touchesCategory = set.category !== undefined;
  const touchesListingType = set.listingType !== undefined;
  if (!touchesCategory && !touchesListingType) return next();

  const existing = await this.model.findOne(this.getQuery()).select('category listingType').lean();
  const effectiveListingType = set.listingType ?? existing?.listingType ?? 'Go';
  const effectiveCategory = set.category ?? existing?.category;
  const allowed = CATEGORY_BY_LISTING_TYPE[effectiveListingType] || [];

  if (effectiveCategory && !allowed.includes(effectiveCategory)) {
    return next(new Error(
      `Category "${effectiveCategory}" is not valid for listingType "${effectiveListingType}". Allowed: ${allowed.join(', ')}`
    ));
  }
  next();
});

// ─── Indexes ─────────────────────────────────────────────────────────────────
destinationSchema.index({ geoJson: '2dsphere' });       // geospatial queries
destinationSchema.index({ publicationStatus: 1 });       // filter published
destinationSchema.index({ verificationStatus: 1 });      // admin dashboard
destinationSchema.index({ category: 1 });                // category filter
destinationSchema.index({ listingType: 1 });              // Go / Eat / Stay filter
destinationSchema.index({ slug: 1 }, { unique: true });  // URL lookup

module.exports = mongoose.model('Destination', destinationSchema);
