const mongoose = require('mongoose');
const FareRule = require('../models/FareRule');
const StartingPoint = require('../models/StartingPoint');
const { logAudit } = require('../services/audit.service');
const { loadPlaces, findDuplicates } = require('../services/farePlaces.service');
const FareImport = require('../models/FareImport');
const { planImport, applyImport, undoImport } = require('../services/fareImport.service');

/**
 * Admin CRUD for FareRules — the single source of the fares the app shows. Every change goes to the audit log.
 * The app prices journeys from these rules on each request, so a change shows on the next search (no release).
 */

const { fieldsFrom, labelOf, escapeRegex } = require('../services/fareRuleFields.service');

/**
 * B-47: a rule that would price a ride another rule already prices (same mode, same direction; a town is its main
 * terminal) is refused with 409 and the existing rule, so the admin can edit that one instead. `allowDuplicate: true`
 * saves it anyway (the newer one then wins, see pickRule).
 */
async function duplicateResponse(res, fields, body, excludeId = null) {
  if (body.allowDuplicate === true) return false;
  const [places, rules] = await Promise.all([loadPlaces(), FareRule.find({}).lean()]);
  const dups = findDuplicates(places, rules, fields, excludeId);
  if (!dups.length) return false;
  res.status(409).json({
    success: false,
    code: 'DUPLICATE_FARE_RULE',
    message: `A fare rule for this ride already exists: ${labelOf(dups[0])}. Edit that one instead, or save anyway.`,
    duplicates: dups,
  });
  return true;
}

/** Whether an edit changes what the rule covers (places, mode or direction); a fare-only edit is never a new duplicate. */
const coverageChanged = (before, after) =>
  String(before.from.kind) !== String(after.from.kind) || String(before.from.name) !== String(after.from.name) ||
  String(before.to.kind) !== String(after.to.kind) || String(before.to.name) !== String(after.to.name) ||
  before.mode !== after.mode || Boolean(before.appliesReverse) !== Boolean(after.appliesReverse);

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
    if (await duplicateResponse(res, fields, req.body || {})) return;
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
    if (coverageChanged(before, fields) && await duplicateResponse(res, fields, req.body || {}, rule._id)) return;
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

/**
 * POST /admin/fare-rules/import  { csv, fileName?, dryRun? }
 * dryRun (the default) returns the plan row by row and saves nothing; dryRun: false applies it (rows marked skip are
 * left out), records the batch for undo and writes one audit entry.
 */
exports.importFareRules = async (req, res, next) => {
  try {
    const { csv, fileName = '', dryRun = true } = req.body || {};
    if (typeof csv !== 'string' || !csv.trim()) return res.status(400).json({ success: false, message: 'Attach a CSV file' });
    const plan = await planImport(csv);
    if (plan.error) return res.status(400).json({ success: false, message: plan.error });
    if (dryRun !== false) return res.status(200).json({ success: true, dryRun: true, data: plan });

    const batch = await applyImport(plan, { userId: req.userId, fileName: String(fileName).slice(0, 200) });
    await logAudit({
      actorId: req.userId,
      actorName: req.user && req.user.fullName,
      action: 'imported_fare_rules',
      entityType: 'fare_rule',
      entityId: batch._id,
      entityLabel: `CSV ${fileName || 'upload'}: ${batch.created.length} created, ${batch.updated.length} changed, ${plan.summary.skip} skipped`,
      newValue: { importId: batch._id, summary: plan.summary, created: batch.created, updated: batch.updated.map((u) => u.id) },
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, dryRun: false, data: { ...plan, importId: batch._id } });
  } catch (error) {
    next(error);
  }
};

/** GET /admin/fare-rules/imports — the latest uploads, newest first. */
exports.listFareImports = async (req, res, next) => {
  try {
    const imports = await FareImport.find({}).sort({ createdAt: -1 }).limit(10).populate('createdBy', 'fullName').lean();
    res.status(200).json({
      success: true,
      data: imports.map((i) => ({
        _id: i._id, fileName: i.fileName, createdAt: i.createdAt, createdBy: i.createdBy && i.createdBy.fullName,
        created: i.created.length, updated: i.updated.length, skipped: i.skipped, undoneAt: i.undoneAt,
      })),
    });
  } catch (error) {
    next(error);
  }
};

/** POST /admin/fare-rules/imports/:id/undo — removes what the upload created and restores what it changed. */
exports.undoFareImport = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'Upload not found' });
    const batch = await FareImport.findById(req.params.id);
    if (!batch) return res.status(404).json({ success: false, message: 'Upload not found' });
    if (batch.undoneAt) return res.status(409).json({ success: false, message: 'This upload was already undone' });
    const result = await undoImport(batch, req.userId);
    await logAudit({
      actorId: req.userId,
      actorName: req.user && req.user.fullName,
      action: 'undid_fare_import',
      entityType: 'fare_rule',
      entityId: batch._id,
      entityLabel: `Undo CSV ${batch.fileName || 'upload'}: ${result.removed} removed, ${result.restored} restored`,
      newValue: result,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};
