const mongoose = require('mongoose');

const geoJsonPointSchema = new mongoose.Schema({
  type: { type: String, enum: ['Point'], default: 'Point' },
  // [longitude, latitude] — GeoJSON standard
  coordinates: { type: [Number], required: true },
}, { _id: false });

const surveyFeeSchema = new mongoose.Schema({
  entrance: { type: Number, default: 0 },
  environmental: { type: Number, default: 0 },
  cottage: { type: Number, default: null },
  other: [{ label: String, amount: Number }],
}, { _id: false });

const surveyTransportSchema = new mongoose.Schema({
  modesObserved: { type: [String], default: [] },
  typicalFareFromNaval: { type: Number, default: null },
  travelTimeFromNaval: { type: String, default: '' },
  notes: { type: String, default: '' },
}, { _id: false });

const surveySignalSchema = new mongoose.Schema({
  hasSignal: { type: Boolean, default: false },
  networks: { type: [String], default: [] },
  strength: {
    type: String,
    enum: ['None', 'Weak', 'Fair', 'Good', 'Excellent'],
    default: 'None',
  },
}, { _id: false });

const surveyPhotoSchema = new mongoose.Schema({
  url: { type: String, required: true },
  caption: { type: String, default: '' },
  takenAt: { type: Date, default: Date.now },
}, { _id: false });

const fieldSurveySchema = new mongoose.Schema({
  // Nullable until linked to a destination after admin approval
  destinationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', default: null },
  // Denormalized — used when destination not yet created
  destinationName: { type: String, required: true, trim: true },

  surveyDate: { type: Date, required: true },
  surveyorTeam: {
    type: [String],
    required: true,
    validate: {
      validator: (v) => v.length > 0,
      message: 'At least one surveyor must be listed',
    },
  },

  // GeoJSON coordinates: [longitude, latitude]
  gps: { type: geoJsonPointSchema, required: true },
  gpsAccuracyMeters: { type: Number, default: null },

  fees: { type: surveyFeeSchema, default: () => ({}) },
  transport: { type: surveyTransportSchema, default: () => ({}) },
  mobileSignal: { type: surveySignalSchema, default: () => ({}) },

  safetyNotes: { type: String, default: '' },
  rawFieldNotes: { type: String, default: '' },
  photos: { type: [surveyPhotoSchema], default: [] },

  // Admin review status
  verificationStatus: {
    type: String,
    enum: ['pending', 'reviewed', 'approved', 'rejected'],
    default: 'pending',
  },
  reviewedBy: { type: String, default: null },
  reviewedAt: { type: Date, default: null },
  reviewNotes: { type: String, default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

fieldSurveySchema.index({ destinationId: 1 });
fieldSurveySchema.index({ verificationStatus: 1 });
fieldSurveySchema.index({ surveyDate: -1 });

module.exports = mongoose.model('FieldSurvey', fieldSurveySchema);
