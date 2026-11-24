const mongoose = require('mongoose');
const FareRule = require('../models/FareRule');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { FARE_MODES, FARE_KINDS, NEGOTIABLE_MODES } = require('../constants/fares');
const { BILIRAN_MUNICIPALITIES } = require('../constants/municipalities');
const { logAudit } = require('../services/audit.service');

/**
 * Admin CRUD for FareRules — the single source of the fares the app shows. Every change goes to the audit log.
 * The app prices journeys from these rules on each request, so a change shows on the next search (no release).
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

/** GET /admin/fare-rules?q=&mode=&town= */
exports.listFareRules = async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.mode) filter.mode = req.query.mode;
    const and = [];
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q), 'i');
      and.push({ $or: [{ 'from.name': rx }, { 'to.name': rx }, { source: rx }] });
    }
    if (req.query.town) {
      // A town's rules: either end is the town itself, or a starting point in it.
      const town = String(req.query.town);
      const points = await StartingPoint.find({ municipality: new RegExp(`^${escapeRegex(town)}$`, 'i') }).select('_id').lean();
      and.push({ $or: [
        { 'from.kind': 'town', 'from.name': new RegExp(`^${escapeRegex(town)}$`, 'i') },
        { 'to.kind': 'town', 'to.name': new RegExp(`^${escapeRegex(town)}$`, 'i') },
        { 'from.refId': { $in: points.map((p) => p._id) } },
        { 'to.refId': { $in: points.map((p) => p._id) } },
      ] });
    }
    if (and.length) filter.$and = and;
    const rules = await FareRule.find(filter).sort({ 'from.name': 1, 'to.name': 1, mode: 1 }).lean();
    res.status(200).json({ success: true, count: rules.length, data: rules });
  } catch (error) {
    next(error);
  }
};

/** GET /admin/fare-rules/:id */
exports.getFareRule = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'Fare rule not found' });
    const rule = await FareRule.findById(req.params.id).lean();
    if (!rule) return res.status(404).json({ success: false, message: 'Fare rule not found' });
    res.status(200).json({ success: true, data: rule });
  } catch (error) {
    next(error);
  }
};

/** POST /admin/fare-rules */
exports.createFareRule = async (req, res, next) => {
  try {
    const fields = await fieldsFrom(req.body || {});
    const rule = await FareRule.create({ ...fields, createdBy: req.userId, updatedBy: req.userId });
    await logAudit({
      actorId: req.userId,
      actorName: req.user && req.user.fullName,
      action: 'created_fare_rule',
      entityType: 'fare_rule',
      entityId: rule._id,
      entityLabel: labelOf(rule),
      newValue: rule.toObject(),
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, data: rule });
  } catch (error) {
    if (error.statusCode === 400) return res.status(400).json({ success: false, message: error.message });
    next(error);
  }
};

/** PATCH /admin/fare-rules/:id */
exports.updateFareRule = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'Fare rule not found' });
    const rule = await FareRule.findById(req.params.id);
    if (!rule) return res.status(404).json({ success: false, message: 'Fare rule not found' });
    const before = rule.toObject();
    const fields = await fieldsFrom(req.body || {}, before);
    rule.set({ ...fields, updatedBy: req.userId });
    await rule.save();
    await logAudit({
      actorId: req.userId,
      actorName: req.user && req.user.fullName,
      action: 'edited_fare_rule',
      entityType: 'fare_rule',
      entityId: rule._id,
      entityLabel: labelOf(rule),
      previousValue: before,
      newValue: rule.toObject(),
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, data: rule });
  } catch (error) {
    if (error.statusCode === 400) return res.status(400).json({ success: false, message: error.message });
    next(error);
  }
};

/** DELETE /admin/fare-rules/:id */
exports.deleteFareRule = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'Fare rule not found' });
    const rule = await FareRule.findByIdAndDelete(req.params.id).lean();
    if (!rule) return res.status(404).json({ success: false, message: 'Fare rule not found' });
    await logAudit({
      actorId: req.userId,
      actorName: req.user && req.user.fullName,
      action: 'deleted_fare_rule',
      entityType: 'fare_rule',
      entityId: rule._id,
      entityLabel: labelOf(rule),
      previousValue: rule,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, message: 'Fare rule deleted' });
  } catch (error) {
    next(error);
  }
};
