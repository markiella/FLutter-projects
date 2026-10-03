const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userPreferencesSchema = new mongoose.Schema({
  preferenceProfile: {
    type: String,
    enum: ['budget', 'fastest', 'fewer_transfers', 'recommended'],
    default: 'recommended',
  },
  customWeights: { type: mongoose.Schema.Types.Mixed, default: null },
}, { _id: false });

const userSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: [true, 'Full name is required'],
    trim: true,
    minlength: [3, 'Full name must be at least 3 characters'],
    maxlength: [50, 'Full name must not exceed 50 characters'],
    // Unicode letters + spaces, hyphens, apostrophes and periods (initials / "Jr."). API-level rules for
    // tourist registration (auth.validator.js) remain stricter and are unchanged.
    match: [/^[\p{L}\p{M}][\p{L}\p{M}\s'’.\-]*$/u, 'Full name may only contain letters, spaces, hyphens, apostrophes and periods'],
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
  },
  // NEVER store plaintext passwords — always bcrypt hashed
  passwordHash: {
    type: String,
    required: true,
    select: false, // excluded from queries by default
  },
  role: {
    type: String,
    enum: ['tourist', 'admin', 'stakeholder'],
    default: 'tourist',
  },
  emailVerified: { type: Boolean, default: false },
  emailVerifiedAt: { type: Date, default: null },
  avatarUrl: { type: String, default: '' },
  coverUrl: { type: String, default: '' },
  bio: { type: String, default: '' },
  hometown: { type: String, default: '' },
  phoneNumber: { type: String, default: '' },
  // OTP is stored as a bcrypt hash, never plaintext
  otpHash: { type: String, select: false, default: null },
  otpExpiresAt: { type: Date, default: null },
  preferences: { type: userPreferencesSchema, default: () => ({}) },
  savedDestinations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],

  // ─── Stakeholder fields (Phase 4A) ──────────────────────────────────────────
  // The single destination this stakeholder manages. Uniqueness across users is
  // enforced by a DB-level partial unique index below — never rely on app-level
  // checks alone for this guarantee.
  assignedDestinationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', default: null },
  // Suspended accounts are rejected by both login and the `protect` middleware.
  accountStatus: { type: String, enum: ['active', 'suspended'], default: 'active' },
  // Which admin verified this stakeholder's identity in person and created the account.
  verifiedByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedAt: { type: Date, default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

// ─── Indexes ────────────────────────────────────────────────────────────────
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1 });
// A destination may be assigned to at most one stakeholder. Partial index so
// any number of users may share `assignedDestinationId: null` — only a real
// ObjectId value must be unique. Verified against the live dev MongoDB
// (mongod 8.3.8 / Mongoose 8.5.3) during design review: multiple nulls coexist,
// a duplicate non-null value is rejected with E11000.
userSchema.index(
  { assignedDestinationId: 1 },
  { unique: true, partialFilterExpression: { assignedDestinationId: { $type: 'objectId' } } }
);

// ─── Instance Methods ────────────────────────────────────────────────────────

/** Compare a plaintext password against the stored hash. */
userSchema.methods.comparePassword = async function (plaintext) {
  return bcrypt.compare(plaintext, this.passwordHash);
};

/** Compare a plaintext OTP against the stored hash. */
userSchema.methods.compareOtp = async function (plaintext) {
  if (!this.otpHash || !this.otpExpiresAt) return false;
  if (new Date() > this.otpExpiresAt) return false;
  return bcrypt.compare(String(plaintext), this.otpHash);
};

/** Return a safe public version of the user (no secrets). */
userSchema.methods.toPublicJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  delete obj.otpHash;
  delete obj.otpExpiresAt;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
