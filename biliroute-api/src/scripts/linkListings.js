/**
 * Links the listings that are the same place under different types (Go / Eat / Stay) and gives them one name.
 *
 * A group is listings of different types at the same spot (within SAME_PLACE_M) whose names match once the type
 * words are taken off ("Agta Beach Resort" / "Agta Beach Resort (Stay)"; "Mondelo's Nature Park" / "… Eatery" / "… Stay").
 * Each listing in a group gets the others in `relatedListingIds`, and every copy takes the group's name (the Go
 * listing's, else the shortest one without the suffix). Routes to a renamed listing get the new name too: their
 * `destinationName` and the step names that used the old one. Slugs do not change (they are the listings' ids in
 * links).
 *
 *   node src/scripts/linkListings.js            dry run: prints each group, the renames and the route changes
 *   node src/scripts/linkListings.js --apply    saves backups/listings-before.json, then links, renames and updates routes
 *   node src/scripts/linkListings.js --undo     puts back the names, links and route names from that backup
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Destination = require('../models/Destination');
const Route = require('../models/Route');

const FILE = process.env.LISTINGS_BACKUP || path.join(__dirname, '..', '..', 'backups', 'listings-before.json');
const SAME_PLACE_M = 25;
const TYPE_ORDER = { Go: 0, Eat: 1, Stay: 2 };

/** The name without a listing-type suffix: "X (Stay)", "X (Eat)", "X Eatery", "X Stay" → "X". */
const baseName = (name) => String(name).trim()
  .replace(/\s*\((stay|eat|go)\)\s*$/i, '')
  .replace(/\s+(eatery|stay)\s*$/i, '')
  .trim();
const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();

function metres(a, b) {
  if (!a || !b) return Infinity;
  const [x1, y1] = a.coordinates;
  const [x2, y2] = b.coordinates;
  const t = Math.PI / 180;
  const h = Math.sin(((y2 - y1) * t) / 2) ** 2 + Math.cos(y1 * t) * Math.cos(y2 * t) * Math.sin(((x2 - x1) * t) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** The groups of listings (2 or more, different types) that are one place. */
function findGroups(destinations) {
  const groups = [];
  const used = new Set();
  for (const d of destinations) {
    if (used.has(String(d._id))) continue;
    const group = destinations.filter((o) =>
      !used.has(String(o._id)) && norm(baseName(o.name)) === norm(baseName(d.name)) && metres(o.geoJson, d.geoJson) <= SAME_PLACE_M);
    if (group.length < 2 || new Set(group.map((g) => g.listingType)).size < group.length) continue;
    group.sort((a, b) => TYPE_ORDER[a.listingType] - TYPE_ORDER[b.listingType]);
    group.forEach((g) => used.add(String(g._id)));
    const go = group.find((g) => g.listingType === 'Go');
    const name = go ? go.name.trim() : group.map((g) => baseName(g.name)).sort((a, b) => a.length - b.length)[0];
    groups.push({ name, listings: group });
  }
  return groups;
}

/** Everything the apply would change, from the current data. */
async function plan() {
  const destinations = await Destination.find({}).select('name listingType category publicationStatus slug geoJson relatedListingIds').lean();
  const groups = findGroups(destinations);
  const changes = [];
  for (const g of groups) {
    for (const l of g.listings) {
      const related = g.listings.filter((o) => o !== l).map((o) => String(o._id));
      const routes = l.name !== g.name
        ? await Route.find({ destinationId: l._id }).select('routeId destinationName steps.fromName steps.toName').lean()
        : [];
      changes.push({
        id: String(l._id), slug: l.slug, listingType: l.listingType, status: l.publicationStatus,
        oldName: l.name, newName: g.name, related,
        alreadyLinked: related.every((r) => (l.relatedListingIds || []).map(String).includes(r)),
        routes: routes.map((r) => ({
          id: String(r._id), routeId: r.routeId,
          destinationName: r.destinationName,
          stepNames: (r.steps || []).filter((s) => s.toName === l.name || s.fromName === l.name).length,
        })),
      });
    }
  }
  return { groups, changes };
}

function print({ groups, changes }) {
  console.log(`\n${groups.length} place(s) listed under more than one type:\n`);
  for (const g of groups) {
    console.log(`■ ${g.name}`);
    for (const l of g.listings) {
      const c = changes.find((x) => x.id === String(l._id));
      const rename = c.oldName === c.newName ? 'name kept' : `rename "${c.oldName}" → "${c.newName}"`;
      const routes = c.routes.length
        ? ` · ${c.routes.length} route(s): destinationName, ${c.routes.reduce((s, r) => s + r.stepNames, 0)} step name(s)`
        : '';
      console.log(`   ${l.listingType.padEnd(4)} ${l.category.padEnd(18)} ${l.publicationStatus.padEnd(9)} slug ${l.slug.padEnd(36)} ${rename}${routes}`);
      console.log(`        same place as: ${c.related.map((r) => changes.find((x) => x.id === r).listingType).join(', ')}${c.alreadyLinked ? ' (already linked)' : ''}`);
    }
    console.log('');
  }
  const renamed = changes.filter((c) => c.oldName !== c.newName);
  console.log(`Totals: ${changes.length} listings linked, ${renamed.length} renamed, ` +
    `${renamed.reduce((s, c) => s + c.routes.length, 0)} routes renamed (${renamed.reduce((s, c) => s + c.routes.reduce((t, r) => t + r.stepNames, 0), 0)} step names).`);
}

async function apply(p) {
  const destinationIds = p.changes.map((c) => c.id);
  const routeIds = p.changes.flatMap((c) => c.routes.map((r) => r.id));
  const backup = {
    savedAt: new Date().toISOString(),
    destinations: await Destination.find({ _id: { $in: destinationIds } }).select('name relatedListingIds').lean(),
    routes: await Route.find({ _id: { $in: routeIds } }).select('destinationName steps').lean(),
  };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(backup, null, 2));
  console.log(`Backup: ${FILE}`);

  for (const c of p.changes) {
    await Destination.updateOne({ _id: c.id }, { $set: { name: c.newName, relatedListingIds: c.related } }, { runValidators: false });
    if (c.oldName === c.newName) continue;
    for (const r of c.routes) {
      const route = await Route.findById(r.id);
      route.destinationName = c.newName;
      for (const s of route.steps) {
        if (s.toName === c.oldName) s.toName = c.newName;
        if (s.fromName === c.oldName) s.fromName = c.newName;
      }
      await route.save({ validateBeforeSave: false });
    }
  }
  console.log(`Applied: ${p.changes.length} listings linked, ${p.changes.filter((c) => c.oldName !== c.newName).length} renamed.`);
}

async function undo() {
  if (!fs.existsSync(FILE)) throw new Error(`No backup at ${FILE}`);
  const backup = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const d of backup.destinations) {
    await Destination.updateOne({ _id: d._id }, { $set: { name: d.name, relatedListingIds: d.relatedListingIds || [] } }, { runValidators: false });
  }
  for (const r of backup.routes) {
    const route = await Route.findById(r._id);
    if (!route) continue;
    route.destinationName = r.destinationName;
    // Steps have no ids of their own: the backup holds them in the same order.
    route.steps.forEach((s, i) => {
      const before = r.steps[i];
      if (before) { s.fromName = before.fromName; s.toName = before.toName; }
    });
    await route.save({ validateBeforeSave: false });
  }
  console.log(`Undone: ${backup.destinations.length} listings and ${backup.routes.length} routes restored from ${FILE}.`);
}

async function main() {
  dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });
  await mongoose.connect(process.env.MONGO_URI);
  try {
    if (process.argv.includes('--undo')) return await undo();
    const p = await plan();
    print(p);
    if (process.argv.includes('--apply')) await apply(p);
    else console.log('\nDry run: nothing was changed. Run with --apply to save.');
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { baseName, findGroups, plan, apply, undo };
