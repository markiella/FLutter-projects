const mongoose = require('mongoose');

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
  category: {
    type: String,
    required: true,
    enum: ['Island', 'Beach', 'Falls', 'Forest', 'Historical', 'Others'],
  },
  description: { type: String, default: '' },
  location: { type: locationSchema, required: true },

  // GeoJSON Point — coordinates: [longitude, latitude]
  geoJson: {
    type: geoJsonPointSchema,
    required: true,
  },

  fees: { type: feesSchema, default: () => ({}) },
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

// ─── Indexes ─────────────────────────────────────────────────────────────────
destinationSchema.index({ geoJson: '2dsphere' });       // geospatial queries
destinationSchema.index({ publicationStatus: 1 });       // filter published
destinationSchema.index({ verificationStatus: 1 });      // admin dashboard
destinationSchema.index({ category: 1 });                // category filter
destinationSchema.index({ slug: 1 }, { unique: true });  // URL lookup

module.exports = mongoose.model('Destination', destinationSchema);
