/**
 * Fills empty destination content from a CSV (e.g. docs/go-batch-content.csv). Never overwrites anything.
 *
 * Columns used: _id, slug, description, content.thingsToDo, content.whatToBring, content.safetyReminders (list items
 * separated by " | "). Other columns (name, listingType, confidence, sources, notes) are not stored; rows whose notes say
 * "NEEDS FIELD CHECK" are listed at the end. A row whose notes say "CONFIRM NAME" is skipped (its text may describe a
 * differently named place) and listed there as "confirm name".
 *
 * Rules: a row is used only when its _id and slug belong to the same destination. A field is set only when the
 * destination's field is empty (no text / no items) and the CSV has a value; existing text and lists are kept.
 *
 *   node src/scripts/importDestinationContent.js [file]            dry run: what each row would set
 *   node src/scripts/importDestinationContent.js [file] --apply    saves backups/content-before-<file>.json, then sets the fields
 *   node src/scripts/importDestinationContent.js [file] --undo     empties again exactly the fields that file's apply set
 *
 * Each input file has its own backup (backups/content-before-go-batch-content.json, …), so files undo separately.
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Destination = require('../models/Destination');
const { parseCsv } = require('../services/fareImport.service');

const DEFAULT_FILE = path.join(__dirname, '..', '..', '..', 'docs', 'go-batch-content.csv');
/** The undo backup of one input file. */
const backupFor = (file) => process.env.CONTENT_BACKUP ||
  path.join(__dirname, '..', '..', 'backups', `content-before-${path.basename(file, path.extname(file))}.json`);
const LISTS = ['thingsToDo', 'whatToBring', 'safetyReminders'];

const splitItems = (cell) => String(cell || '').split(' | ').map((s) => s.trim()).filter(Boolean);
const isEmptyText = (v) => !v || !String(v).trim();
const isEmptyList = (v) => !Array.isArray(v) || v.length === 0;

/** Reads the CSV into rows keyed by column name. */
function readRows(file) {
  const table = parseCsv(fs.readFileSync(file, 'utf8'));
  const header = table[0].map((h) => String(h).trim());
  for (const col of ['_id', 'slug', 'description', ...LISTS.map((l) => `content.${l}`)]) {
    if (!header.includes(col)) throw new Error(`Missing column "${col}" in ${file}`);
  }
  return table.slice(1).map((cells, i) => {
    const row = { line: i + 2 };
    header.forEach((h, j) => { row[h] = String(cells[j] ?? '').trim(); });
    return row;
  });
}

/** What each row would do. Nothing is saved. */
async function plan(file) {
  const rows = readRows(file);
  const out = [];
  for (const r of rows) {
    const confirmName = /CONFIRM NAME/i.test(r.notes || '');
    const p = {
      line: r.line, id: r._id, slug: r.slug, name: r.name || '', set: {}, kept: [], skip: null,
      fieldCheck: confirmName || /NEEDS FIELD CHECK/i.test(r.notes || ''), notes: r.notes || '', confirmName,
    };
    out.push(p);
    if (confirmName) { p.skip = 'confirm name first (notes: CONFIRM NAME)'; continue; }
    if (!mongoose.isValidObjectId(r._id)) { p.skip = `not a valid _id "${r._id}"`; continue; }
    const d = await Destination.findById(r._id).select('slug name description content').lean();
    if (!d) { p.skip = 'no destination with this _id'; continue; }
    if (d.slug !== r.slug) { p.skip = `_id and slug disagree (the _id is "${d.slug}")`; continue; }
    p.name = d.name;

    const text = r.description;
    if (text) {
      if (isEmptyText(d.description)) p.set.description = text;
      else p.kept.push('description');
    }
    for (const l of LISTS) {
      const items = splitItems(r[`content.${l}`]);
      if (!items.length) continue;
      if (isEmptyList(d.content && d.content[l])) p.set[`content.${l}`] = items;
      else p.kept.push(l);
    }
  }
  return out;
}

function print(rows) {
  const short = (v) => (Array.isArray(v) ? `${v.length} item${v.length === 1 ? '' : 's'}` : `${v.length} chars`);
  console.log('\nLine  Destination                              description   thingsToDo   whatToBring   safetyReminders   Kept (already filled)');
  console.log('----  ---------------------------------------  ------------  -----------  ------------  ----------------  ---------------------');
  for (const r of rows) {
    if (r.skip) {
      console.log(`${String(r.line).padEnd(4)}  ${(r.name || r.slug).slice(0, 39).padEnd(39)}  SKIPPED: ${r.skip}`);
      continue;
    }
    const col = (k, w) => (r.set[k] ? short(r.set[k]) : '—').padEnd(w);
    console.log(`${String(r.line).padEnd(4)}  ${r.name.slice(0, 39).padEnd(39)}  ${col('description', 12)}  ${col('content.thingsToDo', 11)}  ${col('content.whatToBring', 12)}  ${col('content.safetyReminders', 16)}  ${r.kept.join(', ') || '—'}`);
  }
  const used = rows.filter((r) => !r.skip);
  const count = (k) => used.filter((r) => r.set[k]).length;
  console.log(`\n${rows.length} rows: ${used.length} matched, ${rows.length - used.length} skipped. Would set: ` +
    `description ${count('description')}, thingsToDo ${count('content.thingsToDo')}, whatToBring ${count('content.whatToBring')}, ` +
    `safetyReminders ${count('content.safetyReminders')}. Kept (already filled): ${used.reduce((s, r) => s + r.kept.length, 0)} field(s).`);

  // The admin form edits these lists as comma-separated text: an item with a comma would be split there.
  const commas = used.flatMap((r) => LISTS.flatMap((l) => (r.set[`content.${l}`] || []).filter((i) => i.includes(',')).map((i) => `${r.name} · ${l}: "${i}"`)));
  console.log(commas.length ? `\nItems containing a comma (the admin form would split them on save):\n  ${commas.join('\n  ')}` : '\nNo list item contains a comma.');

  const check = rows.filter((r) => r.fieldCheck);
  console.log(`\nNEEDS FIELD CHECK (${check.length}):`);
  for (const r of check) {
    console.log(`  line ${r.line}  ${r.name || r.slug}: ${r.confirmName ? 'confirm name (row skipped). ' : ''}${r.notes}`);
  }
}

async function apply(rows, file) {
  const BACKUP = backupFor(file);
  const touched = rows.filter((r) => !r.skip && Object.keys(r.set).length);
  const before = await Destination.find({ _id: { $in: touched.map((r) => r.id) } }).select('description content').lean();
  fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
  fs.writeFileSync(BACKUP, JSON.stringify({
    savedAt: new Date().toISOString(),
    destinations: before,
    setFields: Object.fromEntries(touched.map((r) => [r.id, Object.keys(r.set)])),
  }, null, 2));
  console.log(`\nBackup: ${BACKUP}`);
  let fields = 0;
  const setCounts = { description: 0, 'content.thingsToDo': 0, 'content.whatToBring': 0, 'content.safetyReminders': 0 };
  for (const r of touched) {
    // Checked again at write time: only fields that are still empty are set.
    const filter = { _id: r.id, slug: r.slug };
    for (const [k, v] of Object.entries(r.set)) {
      const empty = k === 'description'
        ? { $or: [{ description: { $exists: false } }, { description: null }, { description: { $regex: /^\s*$/ } }] }
        : { $or: [{ [k]: { $exists: false } }, { [k]: { $size: 0 } }] };
      const res = await Destination.updateOne({ ...filter, ...empty }, { $set: { [k]: v } }, { runValidators: false });
      fields += res.modifiedCount;
      setCounts[k] += res.modifiedCount;
    }
  }
  console.log(`Applied: ${fields} field(s) on ${touched.length} destination(s). Set: ${JSON.stringify(setCounts)}`);
  return { fields, destinations: touched.length, setCounts };
}

async function undo(file) {
  const BACKUP = backupFor(file);
  if (!fs.existsSync(BACKUP)) throw new Error(`No backup at ${BACKUP}`);
  const b = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
  let fields = 0;
  for (const d of b.destinations) {
    for (const k of b.setFields[String(d._id)] || []) {
      const value = k === 'description' ? (d.description ?? '') : ((d.content || {})[k.replace('content.', '')] ?? []);
      const res = await Destination.updateOne({ _id: d._id }, { $set: { [k]: value } }, { runValidators: false });
      fields += res.modifiedCount;
    }
  }
  console.log(`Undone: ${fields} field(s) on ${b.destinations.length} destination(s) put back from ${BACKUP}.`);
}

async function main() {
  dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });
  const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || DEFAULT_FILE;
  await mongoose.connect(process.env.MONGO_URI);
  try {
    if (process.argv.includes('--undo')) return await undo(file);
    const rows = await plan(file);
    print(rows);
    if (process.argv.includes('--apply')) await apply(rows, file);
    else console.log('\nDry run: nothing was changed. Take a mongodump to backups/full-YYYY-MM-DD-HHMM/, then run with --apply.');
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { readRows, splitItems, plan, apply, undo, backupFor };
