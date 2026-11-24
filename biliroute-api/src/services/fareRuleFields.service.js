const mongoose = require('mongoose');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { FARE_MODES, FARE_KINDS, NEGOTIABLE_MODES } = require('../constants/fares');
const { BILIRAN_MUNICIPALITIES } = require('../constants/municipalities');

/**
 * The fields of a FareRule, checked the same way for the admin form and the CSV import: places picked from the lists
 * (a town by name, a starting point or destination by id), a mode from the list, fares at least 0.
 */

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Checks one end ({ kind, refId | name }) against the lists and returns it with the name as stored there. */
async function placeFrom(end, label) {
  if (!end || typeof end !== 'object') throw badRequest(`${label} is required`);
  const { kind } = end;
  if (kind === 'town') {
    const town = BILIRAN_MUNICIPALITIES.find((t) => t.toLowerCase() === String(end.name || '').trim().toLowerCase());
    if (!town) throw badRequest(`${label}: unknown town "${end.name}"`);
    return { kind, refId: null, name: town };
  }
  if (kind !== 'startingPoint' && kind !== 'destination') throw badRequest(`${label}: kind must be startingPoint, town or destination`);
  if (!mongoose.isValidObjectId(end.refId)) throw badRequest(`${label}: pick the ${kind === 'startingPoint' ? 'starting point' : 'destination'} from the list`);
  const Model = kind === 'startingPoint' ? StartingPoint : Destination;
  const doc = await Model.findById(end.refId).select('name').lean();
  if (!doc) throw badRequest(`${label}: ${kind} not found`);
  return { kind, refId: doc._id, name: doc.name };
}

const numberOrNull = (v, label, { min = 0 } = {}) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min) throw badRequest(`${label} must be a number of at least ${min}`);
  return n;
};

/** The rule's fields from a request body; `existing` fills what an edit leaves out. */
async function fieldsFrom(body, existing = null) {
  const pick = (k) => (body[k] !== undefined ? body[k] : existing ? existing[k] : undefined);
  const mode = pick('mode');
  if (!FARE_MODES.includes(mode)) throw badRequest(`mode must be one of: ${FARE_MODES.join(', ')}`);
  const kind = pick('kind') ?? 'official';
  if (!FARE_KINDS.includes(kind)) throw badRequest(`kind must be one of: ${FARE_KINDS.join(', ')}`);
  const fields = {
    from: body.from !== undefined ? await placeFrom(body.from, 'From') : existing.from,
    to: body.to !== undefined ? await placeFrom(body.to, 'To') : existing.to,
    mode,
    farePerHead: numberOrNull(pick('farePerHead'), 'Per head fare'),
    farePerTrip: numberOrNull(pick('farePerTrip'), 'Per trip fare'),
    maxPassengers: numberOrNull(pick('maxPassengers'), 'Max passengers', { min: 1 }),
    negotiable: Boolean(pick('negotiable') ?? NEGOTIABLE_MODES.includes(mode)),
    appliesReverse: Boolean(pick('appliesReverse')),
    kind,
    source: String(pick('source') ?? '').trim(),
  };
  if (fields.from.name === fields.to.name && fields.from.kind === fields.to.kind) throw badRequest('From and To must differ');
  if (fields.farePerHead === null && fields.farePerTrip === null && !fields.negotiable) {
    throw badRequest('Give a per head or per trip fare, or mark the fare negotiable');
  }
  return fields;
}

const labelOf = (r) => `${r.from.name} → ${r.to.name} · ${r.mode}`;

module.exports = { fieldsFrom, placeFrom, labelOf, badRequest, escapeRegex };
