/**
 * Shared helpers for the stakeholder destination-submission workflow.
 * Single source of truth for which Destination fields a stakeholder may ever
 * propose — used both when a submission is created (so nothing else can be
 * smuggled in) and when it is approved (so nothing else is ever applied to
 * the live Destination).
 */

const Destination = require('../models/Destination');

const PROPOSABLE_FIELDS = [
  'name',
  'category',
  'description',
  'location',
  'geoJson',
  'fees',
  'travelInfo',
  'content',
  'packages',
  'gallery',
];

/**
 * A claim is considered abandoned after this long without completing.
 * A later approve may then take it over (see claimSubmission).
 */
const APPROVAL_CLAIM_TTL_MS = 2 * 60 * 1000;

/**
 * Returns a new object containing only the whitelisted top-level keys present
 * in `input`. Anything else the client sent (verificationStatus,
 * publicationStatus, verification, isFieldVerified, rating, slug, or any
 * unrecognized field) is silently dropped — never trusted from the request.
 */
function whitelistProposedData(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of PROPOSABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(input, key)) {
      out[key] = input[key];
    }
  }
  return out;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}

/**
 * Turns a proposal into dot-path `$set` operations containing ONLY the fields
 * that were explicitly submitted:
 *   { fees: { entrance: 60 } }        -> { 'fees.entrance': 60 }
 *   { location: { barangay: 'X' } }   -> { 'location.barangay': 'X' }
 * so every untouched nested value on the live Destination is preserved.
 *  - Arrays (fees.other, packages, gallery, content.*, ...) are leaf values and
 *    are replaced only when explicitly supplied.
 *  - `geoJson` is applied as a whole Point (a coordinate pair is meaningless
 *    half-updated).
 *  - An explicit `null` is kept (it clears the value); `undefined` is skipped.
 */
function flattenProposedData(proposed) {
  const out = {};

  const walk = (obj, prefix) => {
    for (const [key, value] of Object.entries(obj || {})) {
      if (value === undefined) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      if (path === 'geoJson') {
        if (value && Array.isArray(value.coordinates)) {
          out.geoJson = { type: 'Point', coordinates: value.coordinates };
        }
        continue;
      }
      if (isPlainObject(value)) {
        walk(value, path);
      } else {
        out[path] = value;
      }
    }
  };

  walk(proposed, '');
  return out;
}

/** Plain object of a stored proposal (Mongoose subdocument -> POJO). */
function proposalToPlain(proposedData) {
  if (!proposedData) return {};
  return typeof proposedData.toObject === 'function'
    ? proposedData.toObject({ minimize: false })
    : proposedData;
}

function mapValidationError(err) {
  return Object.values(err.errors || {}).map((e) => ({ field: e.path, message: e.message }));
}

/**
 * Validates a proposal against the real Destination schema BEFORE it is stored
 * (submit / resubmit), so an unapprovable proposal is rejected up front with a
 * clear message instead of failing later at approval.
 *  - 'create': the proposal must be a complete, valid Destination on its own.
 *  - 'edit'  : the proposal is merged (dot-paths) into the CURRENT destination
 *              in memory and only the touched paths are validated.
 * Returns null when valid, otherwise an array of { field, message }.
 */
async function validateProposal({ submissionType, destination, proposedPlain }) {
  if (submissionType === 'create') {
    const candidate = new Destination({
      ...proposedPlain,
      slug: 'validation-only', // slug is generated at approval; only needed to satisfy `required` here
    });
    try {
      await candidate.validate();
      return null;
    } catch (err) {
      if (err.name === 'ValidationError') return mapValidationError(err);
      throw err;
    }
  }

  const ops = flattenProposedData(proposedPlain);
  const paths = Object.keys(ops);
  if (paths.length === 0) {
    return [{ field: 'proposedData', message: 'No changes were proposed.' }];
  }
  for (const [path, value] of Object.entries(ops)) destination.set(path, value);
  try {
    await destination.validate(paths);
    return null;
  } catch (err) {
    if (err.name === 'ValidationError') return mapValidationError(err);
    throw err;
  } finally {
    // The document was only used as an in-memory merge target; never saved.
  }
}

// ─── Slug helpers (create approval) ──────────────────────────────────────────

function slugBase(name) {
  return (
    String(name || 'destination')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'destination'
  );
}

const slugAt = (base, index) => (index === 0 ? base : `${base}-${index + 1}`);

/**
 * First free slug at or after suffix index `startIndex`. Returns
 * { slug, index } so a caller that loses a race (E11000 on slug) can resume
 * from `index + 1`.
 */
async function pickSlug(name, startIndex, session) {
  const base = slugBase(name);
  let index = startIndex;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const slug = slugAt(base, index);
    const exists = await Destination.findOne({ slug }).session(session || null);
    if (!exists) return { slug, index };
    index += 1;
  }
}

/** True when a Mongo duplicate-key error was caused by the `slug` unique index. */
function isSlugConflict(err) {
  if (!err || err.code !== 11000) return false;
  if (err.keyPattern && err.keyPattern.slug) return true;
  return typeof err.message === 'string' && err.message.includes('slug');
}

module.exports = {
  PROPOSABLE_FIELDS,
  APPROVAL_CLAIM_TTL_MS,
  whitelistProposedData,
  flattenProposedData,
  proposalToPlain,
  validateProposal,
  slugBase,
  pickSlug,
  isSlugConflict,
};
