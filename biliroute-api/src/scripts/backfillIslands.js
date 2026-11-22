/**
 * Fills in `island` on every Destination and StartingPoint that has none, from its coordinates (or, without
 * coordinates, its town) using islandFor() in src/constants/islands.js. A value already set (by an admin) is kept.
 * Nothing else changes and nothing is deleted; the old values are saved for --undo.
 *
 *   node src/scripts/backfillIslands.js            dry run: prints every record with its distances to each island centre
 *   node src/scripts/backfillIslands.js --apply    saves backups/islands-before.json, then sets the missing islands
 *   node src/scripts/backfillIslands.js --undo     removes the islands this script set
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const { ISLAND_ZONES, MAINLAND, islandFor, distancesToCenters } = require('../constants/islands');

const FILE = process.env.ISLANDS_BACKUP || path.join(__dirname, '..', '..', 'backups', 'islands-before.json');
/** A record closer than this to an island circle's edge (either side) is marked for a look. */
const BOUNDARY_WARNING_KM = 1.0;

/** How far the record is from the nearest circle edge: positive = safely inside its island / outside every circle. */
function marginKm(island, distances) {
  if (!distances) return null;
  const zone = ISLAND_ZONES.find((z) => z.island === island);
  if (zone) return zone.radiusKm - distances[zone.island];
  return Math.min(...ISLAND_ZONES.map((z) => distances[z.island] - z.radiusKm));
}

function rowFor(kind, doc, municipality, status) {
  const coords = doc.geoJson && Array.isArray(doc.geoJson.coordinates) ? doc.geoJson.coordinates : null;
  const { island, reason } = islandFor(coords, municipality);
  const distances = coords ? distancesToCenters(coords) : null;
  const margin = marginKm(island, distances);
  const checks = [];
  if (!coords) checks.push('no coordinates');
  if (margin !== null && margin < BOUNDARY_WARNING_KM) checks.push(`within ${BOUNDARY_WARNING_KM} km of a circle edge`);
  if (island === MAINLAND && /\bisla(nd)?\b/i.test(doc.name)) checks.push('name says island');
  if (doc.island && doc.island !== island) checks.push(`admin set ${doc.island}; kept`);
  return {
    kind, _id: String(doc._id), name: doc.name, status, municipality: municipality || '',
    coordinates: coords, current: doc.island || null, island, reason, distances, marginKm: margin,
    willSet: !doc.island && island !== null, check: checks.join('; '),
  };
}

async function plan() {
  const [destinations, points] = await Promise.all([
    Destination.find({}).select('name island geoJson location.municipality publicationStatus').lean(),
    StartingPoint.find({}).select('name island geoJson municipality status').lean(),
  ]);
  const rows = [
    ...destinations.map((d) => rowFor('Destination', d, d.location && d.location.municipality, d.publicationStatus)),
    ...points.map((p) => rowFor('StartingPoint', p, p.municipality, p.status)),
  ];
  return { rows, changes: rows.filter((r) => r.willSet) };
}

async function apply() {
  if (fs.existsSync(FILE)) throw new Error(`${FILE} already exists. Run --undo first (or move it) so the earlier backup is not overwritten.`);
  const { changes } = await plan();
  if (changes.length === 0) return { changed: 0 };
  fs.writeFileSync(FILE, JSON.stringify({
    createdAt: new Date().toISOString(),
    changes: changes.map((c) => ({ kind: c.kind, _id: c._id, name: c.name, from: c.current, to: c.island })),
  }, null, 1));
  for (const c of changes) {
    const Model = c.kind === 'Destination' ? Destination : StartingPoint;
    // Only where it is still empty, so an island an admin set in the meantime is never overwritten.
    await Model.updateOne({ _id: c._id, island: { $in: [null, ''] } }, { $set: { island: c.island } });
  }
  return { changed: changes.length, backup: FILE };
}

async function undo() {
  if (!fs.existsSync(FILE)) throw new Error('No islands-before.json backup found.');
  const { changes } = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const c of changes) {
    const Model = c.kind === 'Destination' ? Destination : StartingPoint;
    // Only records still holding what this script set.
    await Model.updateOne({ _id: c._id, island: c.to }, c.from ? { $set: { island: c.from } } : { $unset: { island: '' } });
  }
  fs.renameSync(FILE, FILE.replace('.json', `.restored-${Date.now()}.json`));
  return { restored: changes.length };
}

/** The dry-run table as Markdown, closest-to-an-edge first. */
function toMarkdown(rows) {
  const km = (v) => (v === null || v === undefined ? '—' : v.toFixed(2));
  const zones = ISLAND_ZONES.map((z) => z.island);
  const head = ['#', 'Kind', 'Name', 'Status', 'Town', 'lng, lat', 'Island', ...zones.map((z) => `km to ${z} centre`), 'Margin km', 'Set?', 'Check'];
  const sorted = [...rows].sort((a, b) => (a.marginKm ?? -1) - (b.marginKm ?? -1));
  const lines = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  sorted.forEach((r, i) => {
    lines.push(`| ${[
      i + 1, r.kind, r.name.replace(/\|/g, '/'), r.status || '', r.municipality,
      r.coordinates ? `${r.coordinates[0].toFixed(4)}, ${r.coordinates[1].toFixed(4)}` : '—',
      r.island || '—', ...zones.map((z) => km(r.distances && r.distances[z])), km(r.marginKm),
      r.willSet ? 'yes' : (r.current ? 'kept' : 'no'), r.check,
    ].join(' | ')} |`);
  });
  return lines.join('\n');
}

if (require.main === module) {
  dotenv.config();
  const args = process.argv.slice(2);
  mongoose.connect(process.env.MONGO_URI)
    .then(async () => {
      if (args.includes('--undo')) return console.log(JSON.stringify(await undo(), null, 1));
      if (args.includes('--apply')) return console.log(JSON.stringify(await apply(), null, 1));
      const { rows, changes } = await plan();
      console.log(toMarkdown(rows));
      const count = (island) => changes.filter((c) => c.island === island).length;
      console.log(`\nDry run: ${rows.length} records, ${changes.length} would be set (${[MAINLAND, ...ISLAND_ZONES.map((z) => z.island)].map((i) => `${i} ${count(i)}`).join(', ')}), ${rows.filter((r) => r.check).length} marked for a look.`);
    })
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { plan, apply, undo, toMarkdown, FILE, BOUNDARY_WARNING_KM };
