const mongoose = require('mongoose');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const NetworkSettings = require('../models/NetworkSettings');
const { logAudit } = require('../services/audit.service');
const { validateNetwork } = require('../services/networkValidation.service');
const { importNetwork, readKitFiles } = require('../services/networkImport.service');
const { buildNetworkPayload } = require('../services/networkExport.service');

/**
 * Admin CRUD for the parts the route logic is built from — legs and junctions — plus the network check and
 * the kit import. Every change bumps `NetworkSettings.version` (the app's "has it changed?" signal) and
 * writes one audit entry. Routes are NOT stored here: they are composed from these parts when asked for.
 */

const LEG_FIELDS = ['kind', 'fromName', 'toName', 'mode', 'modes', 'fare', 'travelTime', 'constraint',
  'needsReview', 'bidirectional', 'isActive', 'note', 'source'];
const JUNCTION_FIELDS = ['name', 'kind', 'municipality', 'barangay', 'serves', 'isActive'];

const byIdOrCode = (Model, codeField) => async (id) => (
  mongoose.isValidObjectId(id) ? Model.findById(id) : Model.findOne({ [codeField]: id })
);
const findLeg = byIdOrCode(NetworkLeg, 'legId');
const findJunction = byIdOrCode(NetworkJunction, 'junctionId');

const pick = (body, fields) => Object.fromEntries(fields.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));
const asList = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((s) => String(s).trim()).filter(Boolean);

/** `geometry` may be `{ coordinates }`, a full GeoJSON LineString, or the bare coordinate array. */
function lineFrom(body) {
  const raw = body.geometry !== undefined ? body.geometry : body.coordinates;
  if (raw === undefined) return undefined;
  const coordinates = Array.isArray(raw) ? raw : raw && raw.coordinates;
  return { type: 'LineString', coordinates };
}

/** `location` may be `{ coordinates }`, a GeoJSON Point, or `latitude` + `longitude`. */
function pointFrom(body) {
  if (body.location && body.location.coordinates) return { type: 'Point', coordinates: body.location.coordinates };
  if (body.latitude !== undefined && body.longitude !== undefined) {
    return { type: 'Point', coordinates: [Number(body.longitude), Number(body.latitude)] };
  }
  return undefined;
}

const cleanLegInput = (body) => {
  const data = pick(body, LEG_FIELDS);
  if (data.modes !== undefined) data.modes = asList(data.modes);
  const geometry = lineFrom(body);
  if (geometry) data.geometry = geometry;
  return data;
};

const cleanJunctionInput = (body) => {
  const data = pick(body, JUNCTION_FIELDS);
  if (data.serves !== undefined) data.serves = asList(data.serves);
  const location = pointFrom(body);
  if (location) data.location = location;
  return data;
};

const summarizeLeg = (leg) => `${leg.legId} ${leg.fromName} → ${leg.toName}`;

// ─── Legs ────────────────────────────────────────────────────────────────────

exports.listLegs = async (req, res, next) => {
  try {
    const { kind, q, isActive } = req.query;
    const query = {};
    if (kind) query.kind = kind;
    if (isActive === 'true' || isActive === 'false') query.isActive = isActive === 'true';
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ legId: rx }, { fromName: rx }, { toName: rx }, { mode: rx }];
    }
    const legs = await NetworkLeg.find(query).collation({ locale: 'en', numericOrdering: true }).sort({ legId: 1 }).lean();
    res.status(200).json({ success: true, count: legs.length, data: legs, version: await NetworkSettings.current() });
  } catch (error) {
    next(error);
  }
};

exports.getLeg = async (req, res, next) => {
  try {
    const leg = await findLeg(req.params.id);
    if (!leg) return res.status(404).json({ success: false, message: 'Leg not found' });
    res.status(200).json({ success: true, data: leg });
  } catch (error) {
    next(error);
  }
};

exports.createLeg = async (req, res, next) => {
  try {
    const body = req.body || {};
    const leg = new NetworkLeg({ ...cleanLegInput(body), legId: body.legId, lastModifiedBy: req.userId });
    await leg.save(); // validates the geometry and recomputes the distance from it
    const version = await NetworkSettings.bump();
    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_network_leg',
      entityType: 'network_leg',
      entityId: leg._id,
      entityLabel: summarizeLeg(leg),
      newValue: leg.toObject(),
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, message: 'Leg created', data: leg, version });
  } catch (error) {
    next(error);
  }
};

exports.updateLeg = async (req, res, next) => {
  try {
    const leg = await findLeg(req.params.id);
    if (!leg) return res.status(404).json({ success: false, message: 'Leg not found' });
    const body = req.body || {};
    if (body.legId !== undefined && body.legId !== leg.legId) {
      return res.status(400).json({ success: false, message: 'A leg id cannot be changed. Create a new leg instead.' });
    }
    const before = leg.toObject();
    leg.set({ ...cleanLegInput(body), lastModifiedBy: req.userId });
    await leg.save();
    const version = await NetworkSettings.bump();
    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'edited_network_leg',
      entityType: 'network_leg',
      entityId: leg._id,
      entityLabel: summarizeLeg(leg),
      previousValue: before,
      newValue: leg.toObject(),
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, message: 'Leg updated', data: leg, version });
  } catch (error) {
    next(error);
  }
};

exports.deleteLeg = async (req, res, next) => {
  try {
    const leg = await findLeg(req.params.id);
    if (!leg) return res.status(404).json({ success: false, message: 'Leg not found' });
    await leg.deleteOne();
    const version = await NetworkSettings.bump();
    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deleted_network_leg',
      entityType: 'network_leg',
      entityId: leg._id,
      entityLabel: summarizeLeg(leg),
      previousValue: leg.toObject(),
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, message: 'Leg deleted', version });
  } catch (error) {
    next(error);
  }
};

// ─── Junctions ───────────────────────────────────────────────────────────────

/** J21 after J20: the next free id of the form J<number>. */
async function nextJunctionId() {
  const ids = await NetworkJunction.find({ junctionId: /^J\d+$/ }).select('junctionId').lean();
  const highest = ids.reduce((max, j) => Math.max(max, Number(j.junctionId.slice(1))), 0);
  return `J${highest + 1}`;
}

exports.listJunctions = async (req, res, next) => {
  try {
    const { kind, q } = req.query;
    const query = {};
    if (kind) query.kind = kind;
    if (q) {
      const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ junctionId: rx }, { name: rx }, { municipality: rx }, { serves: rx }];
    }
    const junctions = await NetworkJunction.find(query).collation({ locale: 'en', numericOrdering: true }).sort({ junctionId: 1 }).lean();
    res.status(200).json({ success: true, count: junctions.length, data: junctions, version: await NetworkSettings.current() });
  } catch (error) {
    next(error);
  }
};

exports.getJunction = async (req, res, next) => {
  try {
    const junction = await findJunction(req.params.id);
    if (!junction) return res.status(404).json({ success: false, message: 'Junction not found' });
    res.status(200).json({ success: true, data: junction });
  } catch (error) {
    next(error);
  }
};

exports.createJunction = async (req, res, next) => {
  try {
    const body = req.body || {};
    const junction = new NetworkJunction({
      ...cleanJunctionInput(body),
      junctionId: (body.junctionId && String(body.junctionId).trim()) || (await nextJunctionId()),
      lastModifiedBy: req.userId,
    });
    await junction.save();
    const version = await NetworkSettings.bump();
    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'created_network_junction',
      entityType: 'network_junction',
      entityId: junction._id,
      entityLabel: `${junction.junctionId} ${junction.name}`,
      newValue: junction.toObject(),
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, message: 'Junction created', data: junction, version });
  } catch (error) {
    next(error);
  }
};

exports.updateJunction = async (req, res, next) => {
  try {
    const junction = await findJunction(req.params.id);
    if (!junction) return res.status(404).json({ success: false, message: 'Junction not found' });
    const body = req.body || {};
    if (body.junctionId !== undefined && body.junctionId !== junction.junctionId) {
      return res.status(400).json({ success: false, message: 'A junction id cannot be changed. Create a new junction instead.' });
    }
    const before = junction.toObject();
    junction.set({ ...cleanJunctionInput(body), lastModifiedBy: req.userId });
    await junction.save();
    const version = await NetworkSettings.bump();
    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'edited_network_junction',
      entityType: 'network_junction',
      entityId: junction._id,
      entityLabel: `${junction.junctionId} ${junction.name}`,
      previousValue: before,
      newValue: junction.toObject(),
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, message: 'Junction updated', data: junction, version });
  } catch (error) {
    next(error);
  }
};

exports.deleteJunction = async (req, res, next) => {
  try {
    const junction = await findJunction(req.params.id);
    if (!junction) return res.status(404).json({ success: false, message: 'Junction not found' });
    await junction.deleteOne();
    const version = await NetworkSettings.bump();
    await logAudit({
      actorId: req.userId,
      actorName: req.user.fullName,
      action: 'deleted_network_junction',
      entityType: 'network_junction',
      entityId: junction._id,
      entityLabel: `${junction.junctionId} ${junction.name}`,
      previousValue: junction.toObject(),
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, message: 'Junction deleted', version });
  } catch (error) {
    next(error);
  }
};

// ─── The network for the app (public) ────────────────────────────────────────

// GET /network[?since=<version>] — the whole network (kit-shaped points + legs) and its version. With `since`
// equal to the current version nothing is sent but `{ version, changed: false }`, so the app only downloads
// when an admin has changed something.
exports.publicNetwork = async (req, res, next) => {
  try {
    const since = Number(req.query.since);
    const version = await NetworkSettings.current();
    if (Number.isFinite(since) && since === version) {
      return res.status(200).json({ success: true, data: { version, changed: false } });
    }
    res.status(200).json({ success: true, data: { ...(await buildNetworkPayload()), changed: true } });
  } catch (error) {
    next(error);
  }
};

// ─── Check, status, import ───────────────────────────────────────────────────

exports.validate = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await validateNetwork() });
  } catch (error) {
    next(error);
  }
};

exports.status = async (req, res, next) => {
  try {
    const [version, legs, junctions] = await Promise.all([
      NetworkSettings.current(),
      NetworkLeg.countDocuments(),
      NetworkJunction.countDocuments(),
    ]);
    res.status(200).json({ success: true, data: { version, legs, junctions } });
  } catch (error) {
    next(error);
  }
};

// POST /network/import — body `{ overwrite?, points?, legs? }` (GeoJSON FeatureCollections as in the kit's
// points.geojson / legs.geojson). With no files in the body it loads the copy shipped in `data/network/`.
exports.importKit = async (req, res, next) => {
  try {
    const body = req.body || {};
    const files = body.points && body.legs ? { points: body.points, legs: body.legs } : readKitFiles();
    const summary = await importNetwork({ ...files, overwrite: body.overwrite === true, actorId: req.userId });
    const settings = await NetworkSettings.findOne({ key: 'default' }).lean();
    const touched = summary.legs.created + summary.legs.updated + summary.junctions.created + summary.junctions.updated;
    if (touched > 0 && settings) {
      await logAudit({
        actorId: req.userId,
        actorName: req.user.fullName,
        action: 'created_network_leg',
        entityType: 'settings',
        entityId: settings._id,
        entityLabel: `Imported road network (${summary.legs.created + summary.legs.updated} legs, ${summary.junctions.created + summary.junctions.updated} junctions)`,
        newValue: summary,
        ipAddress: req.ip,
      });
    }
    res.status(200).json({ success: true, message: 'Network imported', data: summary });
  } catch (error) {
    next(error);
  }
};

// GET /network/preview?origin=<starting point name>&destination=<destination name or id>[&date=&time=] — what the
// logic composes for that trip, with the generated line, so an admin can check the data they entered.
exports.preview = async (req, res, next) => {
  try {
    const { origin: originName, destination: destinationRef, date, time } = req.query;
    if (!originName || !destinationRef) {
      return res.status(400).json({ success: false, message: 'origin and destination are required.' });
    }
    const StartingPoint = require('../models/StartingPoint');
    const Destination = require('../models/Destination');
    const { composeRoutes } = require('../services/routeComposer.service');
    const { travelContext } = require('../services/startingPointSuggestion.service');
    const escape = (s) => String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const origin = await StartingPoint.findOne({ name: new RegExp(`^${escape(originName)}$`, 'i') }).lean();
    if (!origin) return res.status(404).json({ success: false, message: `No starting point named "${originName}".` });
    const destination = mongoose.isValidObjectId(destinationRef)
      ? await Destination.findById(destinationRef).lean()
      : await Destination.findOne({ name: new RegExp(`^${escape(destinationRef)}$`, 'i') }).lean();
    if (!destination) return res.status(404).json({ success: false, message: `No destination "${destinationRef}".` });

    const travel = travelContext({ travelDate: date, travelTime: time }, new Date());
    const routes = await composeRoutes({ origin, destination, travel, includeGeometry: true });
    res.status(200).json({
      success: true,
      data: {
        origin: origin.name,
        destination: destination.name,
        reachable: routes.length > 0,
        routes,
      },
    });
  } catch (error) {
    next(error);
  }
};
