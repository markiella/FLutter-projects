const mongoose = require('mongoose');
const { ALL_CATEGORIES } = require('../constants/destinationCategories');

// ─── Proposed data sub-schema ─────────────────────────────────────────────────
// Mirrors the subset of Destination fields a stakeholder is allowed to propose.
// Deliberately excludes verificationStatus, publicationStatus, verification,
// isFieldVerified, rating, and slug — those stay admin-only and are stripped
// server-side even if a client sends them (see stakeholderSelf.controller.js).

const otherFeeSchema = new mongoose.Schema({
  label: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
}, { _id: false });

const proposedFeesSchema = new mongoose.Schema({
  entrance: { type: Number, min: 0 },
  environmental: { type: Number, min: 0 },
  cottage: { type: Number }, // no default: an omitted field must stay omitted (see flattenProposedData)
  other: { type: [otherFeeSchema], default: undefined },
}, { _id: false });

const proposedTravelInfoSchema = new mongoose.Schema({
  estimatedTravelTimeFromNaval: String,
  availableTransportModes: { type: [String], default: undefined },
  mobileSignal: String,
  bestVisitingSeason: String,
  difficulty: { type: String, enum: ['Easy', 'Moderate', 'Difficult', 'Extreme'] },
  estimatedFareFromNaval: { type: Number, min: 0 },
}, { _id: false });

const proposedContentSchema = new mongoose.Schema({
  thingsToDo: { type: [String], default: undefined },
  whatToBring: { type: [String], default: undefined },
  safetyReminders: { type: [String], default: undefined },
}, { _id: false });

const proposedPackageSchema = new mongoose.Schema({
  name: { type: String, required: true },
  pricePerPerson: { type: Number, required: true, min: 0 },
  duration: { type: String, required: true },
  inclusions: { type: [String], default: undefined },
  isPopular: { type: Boolean },
}, { _id: false });

const proposedGalleryItemSchema = new mongoose.Schema({
  url: { type: String, required: true },
  caption: { type: String },
  isPrimary: { type: Boolean },
}, { _id: false });

const proposedLocationSchema = new mongoose.Schema({
  municipality: String,
  barangay: String,
  province: String,
  region: String,
}, { _id: false });

const proposedGeoJsonSchema = new mongoose.Schema({
  type: { type: String, enum: ['Point'] }, // set explicitly to 'Point' when applied
  coordinates: {
    type: [Number],
    validate: {
      validator: (v) => !v || (v.length === 2 && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90),
      message: 'coordinates must be [longitude, latitude] with valid ranges',
    },
  },
}, { _id: false });

const proposedDataSchema = new mongoose.Schema({
  name: String,
  category: { type: String, enum: ALL_CATEGORIES },
  description: String,
  location: proposedLocationSchema,
  geoJson: proposedGeoJsonSchema,
  fees: proposedFeesSchema,
  travelInfo: proposedTravelInfoSchema,
  content: proposedContentSchema,
  packages: { type: [proposedPackageSchema], default: undefined },
  gallery: { type: [proposedGalleryItemSchema], default: undefined },
}, { _id: false, minimize: false });

// ─── Main DestinationSubmission schema ────────────────────────────────────────

const destinationSubmissionSchema = new mongoose.Schema({
  submissionType: { type: String, enum: ['create', 'edit'], required: true },

  // Required for 'edit' submissions; null for 'create' until approval creates
  // the real Destination document.
  destinationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', default: null },

  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  proposedData: { type: proposedDataSchema, required: true },

  // Denormalized snapshot of who owned `destinationId` at submission time.
  // Used by the reassignment-staleness guard at approval time — if the
  // destination's CURRENT assignedDestinationId owner no longer matches
  // `submittedBy`, the submission must not be silently applied.
  submitterAssignedDestinationIdAtSubmission: { type: mongoose.Schema.Types.ObjectId, default: null },

  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },

  // Durable operation state for an in-flight (or interrupted) approval. While
  // present, `status` is STILL 'pending' — a submission is only ever 'approved'
  // after every side effect succeeded and the final conditional flip landed.
  //   token         — identifies the request that owns the claim
  //   destinationId — for 'create': the _id pre-allocated for the new Destination.
  //                   Persisted BEFORE any side effect so a retry reuses the same
  //                   destination (ownership is by this id, never by slug).
  //   failedAt      — set when a side effect failed after work may have been done;
  //                   the claim is kept (not released) so the association survives.
  // A claim is takeable by a later approve when it has `failedAt` or is older
  // than APPROVAL_CLAIM_TTL_MS. See docs/stakeholder-approval-recovery.md.
  approvalClaim: {
    type: new mongoose.Schema({
      token: { type: String, required: true },
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      at: { type: Date, required: true },
      destinationId: { type: mongoose.Schema.Types.ObjectId, default: null },
      failedAt: { type: Date, default: null },
      failureMessage: { type: String, default: null },
    }, { _id: false }),
    default: undefined,
  },

  // ObjectId (not a name string like FieldSurvey.reviewedBy) — deliberate:
  // queryable, consistent with AuditLog.actorId elsewhere in this codebase.
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  reviewNotes: { type: String, default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
  toJSON: {
    transform: (doc, ret) => {
      if (ret.approvalClaim) delete ret.approvalClaim.token; // internal ownership token
      return ret;
    },
  },
});

// ─── Indexes ──────────────────────────────────────────────────────────────────

// At most one pending 'edit' submission per destination at a time.
destinationSubmissionSchema.index(
  { destinationId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'pending', destinationId: { $type: 'objectId' } } }
);
// At most one pending "propose a new destination" submission per stakeholder.
destinationSubmissionSchema.index(
  { submittedBy: 1, submissionType: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'pending', submissionType: 'create' } }
);
destinationSubmissionSchema.index({ status: 1, createdAt: -1 });
destinationSubmissionSchema.index({ submittedBy: 1 });

module.exports = mongoose.model('DestinationSubmission', destinationSubmissionSchema);
