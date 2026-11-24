const FareRule = require('../models/FareRule');
const FareImport = require('../models/FareImport');
const { loadPlaces, resolve, ruleEndKey, findDuplicates } = require('./farePlaces.service');
const { fieldsFrom, labelOf } = require('./fareRuleFields.service');
const { FARE_MODES } = require('../constants/fares');

/**
 * CSV upload on the admin Fares page. A dry run reads the file and says, row by row, what would happen — create a rule,
 * change an existing one, leave it as it is, or skip it with the reason — without saving anything. Confirming applies
 * the rows that are not skipped and records the batch so it can be undone.
 *
 * Columns (header row required, any order, case and spaces ignored):
 *   from, to, mode, per head, per trip, max passengers, negotiable, reverse, kind, source
 * Places are given by name: a starting point, a town or a destination, as they are named in the admin.
 */

const COLUMNS = {
  from: ['from', 'fromplace'],
  to: ['to', 'toplace'],
  mode: ['mode'],
  farePerHead: ['perhead', 'fareperhead', 'perheadphp'],
  farePerTrip: ['pertrip', 'farepertrip', 'pertripphp'],
  maxPassengers: ['maxpassengers', 'max'],
  negotiable: ['negotiable'],
  appliesReverse: ['reverse', 'appliesreverse', 'alsoappliesinreverse'],
  kind: ['kind'],
  source: ['source'],
};
const MAX_ROWS = 2000;

/** Splits CSV text into rows of cells (quoted cells may hold commas, quotes as "" and line breaks). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

/** A fare as a sheet writes it: "2,000", "₱75.00", " 50 " → "2000", "75.00", "50". */
const amount = (v) => String(v || '').replace(/[₱,\s]|PHP/gi, '');
const yes = (v) => /^(y|yes|true|1|x)$/i.test(String(v || '').trim());
const headerKey = (h) => String(h || '').toLowerCase().replace(/[^a-z]/g, '');

/** A place by name for the import: a town, a starting point or a destination (else an error). */
function placeByName(places, name, label) {
  const r = resolve(places, name);
  if (r && r.ambiguous) {
    throw Object.assign(new Error(`${label}: several unrelated destinations are named "${String(name).trim()}"; add this fare in the form, where you pick the destination`), { statusCode: 400 });
  }
  if (!r || r.kind === 'name') throw Object.assign(new Error(`${label}: no starting point, town or destination is named "${String(name || '').trim()}"`), { statusCode: 400 });
  return r.kind === 'town' ? { kind: 'town', name: r.name } : { kind: r.kind, refId: r.refId };
}

const COMPARED = ['farePerHead', 'farePerTrip', 'maxPassengers', 'negotiable', 'kind', 'source'];

/** Reads the file and plans each row. Nothing is saved. */
async function planImport(csv) {
  const table = parseCsv(csv);
  if (table.length < 2) return { error: 'The file needs a header row and at least one fare.' };
  if (table.length - 1 > MAX_ROWS) return { error: `The file has ${table.length - 1} rows; at most ${MAX_ROWS} at a time.` };
  const header = table[0].map(headerKey);
  const index = {};
  for (const [field, names] of Object.entries(COLUMNS)) index[field] = header.findIndex((h) => names.includes(h));
  const missing = ['from', 'to', 'mode'].filter((f) => index[f] < 0);
  if (missing.length) return { error: `Missing column(s): ${missing.join(', ')}. Expected: ${Object.keys(COLUMNS).join(', ')}.` };

  const [places, rules] = await Promise.all([loadPlaces(), FareRule.find({}).lean()]);
  const seen = new Map();
  const rows = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    const get = (f) => (index[f] >= 0 ? String(cells[index[f]] ?? '').trim() : '');
    const row = { line: i + 1, from: get('from'), to: get('to'), mode: get('mode'), farePerHead: get('farePerHead'), farePerTrip: get('farePerTrip') };
    try {
      const from = placeByName(places, row.from, 'From');
      const to = placeByName(places, row.to, 'To');
      const mode = modeAsListed(row.mode);
      const fromKey = ruleEndKey(places, { ...from, name: row.from });
      const toKey = ruleEndKey(places, { ...to, name: row.to });
      const key = `${fromKey}>${toKey}|${mode.toLowerCase()}`;
      if (seen.has(key)) throw Object.assign(new Error(`Same ride and mode as line ${seen.get(key)}`), { statusCode: 400 });
      seen.set(key, row.line);

      // The rule for exactly this ride (same places, mode, direction) is updated; one that covers it another way
      // (reverse) is a duplicate and the row is skipped.
      const same = rules.find((r) => r.mode === mode && ruleEndKey(places, r.from) === fromKey && ruleEndKey(places, r.to) === toKey);

      // Only the filled-in cells are taken: for an existing rule an empty cell keeps its value (an empty Kind does not
      // turn an estimate into an official fare); for a new rule an empty cell is "not set".
      const body = { from, to, mode };
      const given = (f) => get(f) !== '';
      if (given('farePerHead')) body.farePerHead = amount(get('farePerHead'));
      if (given('farePerTrip')) body.farePerTrip = amount(get('farePerTrip'));
      if (given('maxPassengers')) body.maxPassengers = amount(get('maxPassengers'));
      if (given('appliesReverse')) body.appliesReverse = yes(get('appliesReverse'));
      if (given('negotiable')) body.negotiable = yes(get('negotiable'));
      if (given('kind')) body.kind = get('kind').toLowerCase();
      if (given('source')) body.source = get('source');
      const fields = await fieldsFrom(body, same || null);
      if (same) {
        const changes = COMPARED.filter((f) => String(same[f] ?? '') !== String(fields[f] ?? ''))
          .map((f) => `${f}: ${same[f] ?? '—'} → ${fields[f] ?? '—'}`);
        Object.assign(row, changes.length
          // The fare details change; the rule keeps its places as the admin set them (a town stays a town).
          ? { action: 'update', existingId: String(same._id), changes, fields: { ...fields, from: same.from, to: same.to } }
          : { action: 'unchanged', existingId: String(same._id) });
      } else {
        const dups = findDuplicates(places, rules, fields);
        if (dups.length) Object.assign(row, { action: 'skip', error: `Already priced by ${labelOf(dups[0])} (edit that rule instead)` });
        else Object.assign(row, { action: 'create', fields });
      }
    } catch (e) {
      if (e.statusCode !== 400) throw e;
      Object.assign(row, { action: 'skip', error: e.message });
    }
    rows.push(row);
  }
  const count = (a) => rows.filter((r) => r.action === a).length;
  return { rows, summary: { rows: rows.length, create: count('create'), update: count('update'), unchanged: count('unchanged'), skip: count('skip') } };
}

/** The mode as the list writes it ("multicab" → "Multicab"); unknown modes stay as typed and fail validation. */
function modeAsListed(mode) {
  return FARE_MODES.find((m) => m.toLowerCase() === String(mode || '').trim().toLowerCase()) || String(mode || '').trim();
}

/** Applies a plan's create/update rows and records the batch for undo. */
async function applyImport(plan, { userId, fileName }) {
  const created = [];
  const updated = [];
  for (const row of plan.rows) {
    if (row.action === 'create') {
      const rule = await FareRule.create({ ...row.fields, createdBy: userId, updatedBy: userId });
      created.push(rule._id);
    } else if (row.action === 'update') {
      const rule = await FareRule.findById(row.existingId);
      if (!rule) continue;
      updated.push({ id: rule._id, before: rule.toObject() });
      rule.set({ ...row.fields, updatedBy: userId });
      await rule.save();
    }
  }
  return FareImport.create({ fileName, created, updated, skipped: plan.summary.skip, createdBy: userId });
}

/** Undoes a batch: removes the rules it created and puts back the ones it changed. */
async function undoImport(batch, userId) {
  const removed = await FareRule.deleteMany({ _id: { $in: batch.created } });
  let restored = 0;
  for (const u of batch.updated) {
    const before = { ...u.before };
    delete before._id;
    delete before.__v;
    const r = await FareRule.findByIdAndUpdate(u.id, { $set: before }, { new: true });
    if (r) restored += 1;
  }
  batch.undoneAt = new Date();
  batch.undoneBy = userId;
  await batch.save();
  return { removed: removed.deletedCount, restored };
}

module.exports = { parseCsv, planImport, applyImport, undoImport };
