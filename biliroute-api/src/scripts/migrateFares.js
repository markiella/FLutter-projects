/**
 * Turns the fares already stored on route steps into FareRules — the one place fares are kept and edited from now
 * on (admin "Fares" page). No new fare is invented: only a step with a fare above ₱0 and a real source becomes a
 * rule; placeholders and ₱0 stay without a rule (the app then shows the network estimate or "Fare not yet
 * available"). Route steps themselves are not changed.
 *
 * Steps with the same from → to · mode and different amounts are one rule; the most common amount is proposed and
 * every amount is listed so the admin can check it.
 *
 *   node src/scripts/migrateFares.js            dry run: candidate rules, conflicts, and the stored steps and composed
 *                                               rides each one would price
 *   node src/scripts/migrateFares.js --apply    saves backups/fares-before.json, then creates the rules
 *   node src/scripts/migrateFares.js --undo     deletes the rules it created (only ones nobody edited since)
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Route = require('../models/Route');
const FareRule = require('../models/FareRule');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const { FARE_MODES, NEGOTIABLE_MODES } = require('../constants/fares');
const { loadPlaces, resolve, ruleCovers, norm } = require('../services/farePlaces.service');

const FILE = process.env.FARES_BACKUP || path.join(__dirname, '..', '..', 'backups', 'fares-before.json');
const PLACEHOLDER = /placeholder/i;
/** Old stop names on stored steps that now belong to a renamed place (see docs/step-name-drift.md). */
const RENAMED = { 'tomalistis waterfalls': 'Tomalistis Falls' };
const current = (name) => RENAMED[norm(name)] || name;
const VERIFY_NOTE = 'conflicting stored amounts — verify';
const ESTIMATED = /estimat/i;

/** Candidate rules from the stored steps, with every amount seen and the steps that carry them. */
function candidatesFrom(routes, places) {
  const groups = new Map();
  for (const r of routes) {
    for (const s of r.steps) {
      if (!(s.farePHP > 0) || PLACEHOLDER.test(s.fareSource || '')) continue;
      const mode = FARE_MODES.find((m) => norm(m) === norm(s.transportMode));
      if (!mode) continue;
      const from = resolve(places, current(s.fromName));
      const to = resolve(places, current(s.toName));
      const key = `${from.key}|${to.key}|${mode}`;
      const g = groups.get(key) || { from, to, mode, amounts: new Map(), sources: new Set(), charter: false, steps: 0 };
      g.amounts.set(s.farePHP, (g.amounts.get(s.farePHP) || 0) + 1);
      g.sources.add(s.fareSource || '');
      if (s.fareType === 'per_charter') g.charter = true;
      g.steps += 1;
      groups.set(key, g);
    }
  }
  return [...groups.values()].map((g) => {
    const [amount] = [...g.amounts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const sources = [...g.sources];
    const estimate = sources.every((x) => ESTIMATED.test(x));
    const end = (p) => ({ kind: p.kind === 'name' ? 'destination' : p.kind, refId: p.refId, name: p.name });
    return {
      rule: {
        from: end(g.from),
        to: end(g.to),
        mode: g.mode,
        farePerHead: g.charter ? null : amount,
        farePerTrip: g.charter ? amount : null,
        maxPassengers: null,
        negotiable: g.charter || NEGOTIABLE_MODES.includes(g.mode),
        appliesReverse: false,
        kind: estimate ? 'estimate' : 'official',
        source: [...sources, ...(g.amounts.size > 1 ? [VERIFY_NOTE] : [])].join('; '),
      },
      amounts: [...g.amounts.entries()].map(([a, n]) => `₱${a} × ${n}`).join(', '),
      conflict: g.amounts.size > 1,
      unresolved: [g.from, g.to].filter((p) => p.kind === 'name').map((p) => p.name),
    };
  });
}

/** Every composed trip from each active starting point to each published destination (rides = composed steps). */
async function composedRides() {
  const { composeRoutes, prepareComposer } = require('../services/routeComposer.service');
  const { travelContext } = require('../services/startingPointSuggestion.service');
  const composer = await prepareComposer();
  const travel = travelContext({}, new Date());
  const [points, destinations] = await Promise.all([
    StartingPoint.find({ status: 'active', geoJson: { $ne: null } }).lean(),
    Destination.find({ publicationStatus: 'published' }).lean(),
  ]);
  const rides = [];
  for (const origin of points) {
    for (const destination of destinations) {
      const routes = await composeRoutes({ origin, destination, travel }, composer);
      for (const r of routes) for (const s of r.steps) rides.push({ from: s.fromName, to: s.toName, mode: s.transportMode });
    }
  }
  return rides;
}

async function plan({ withComposed = true } = {}) {
  const places = await loadPlaces();
  const routes = await Route.find({ isActive: true }).select('routeId steps').lean();
  const candidates = candidatesFrom(routes, places);
  const existing = await FareRule.find({}).lean();
  const rides = withComposed ? await composedRides() : [];
  for (const c of candidates) {
    let steps = 0;
    const routeIds = new Set();
    for (const r of routes) {
      for (const s of r.steps) {
        if (ruleCovers(places, c.rule, current(s.fromName), current(s.toName), s.transportMode)) { steps += 1; routeIds.add(r.routeId); }
      }
    }
    const hit = rides.filter((x) => ruleCovers(places, c.rule, x.from, x.to, x.mode));
    c.storedSteps = steps;
    c.storedRoutes = routeIds.size;
    c.composedRides = hit.length;
    c.alreadyExists = existing.some((e) => ruleCovers(places, e, c.rule.from.name, c.rule.to.name, c.rule.mode));
  }
  let fareSteps = 0;
  let coveredSteps = 0;
  for (const r of routes) {
    for (const s of r.steps) {
      if (/^walk/i.test(s.transportMode)) continue;
      fareSteps += 1;
      if (candidates.some((c) => ruleCovers(places, c.rule, current(s.fromName), current(s.toName), s.transportMode))) coveredSteps += 1;
    }
  }
  const counts = new Map();
  for (const x of rides) {
    if (/^walk/i.test(x.mode)) continue;
    const k = `${x.from} → ${x.to} · ${x.mode}`;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const topRides = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  return { candidates, rides: rides.length, topRides, fareSteps, coveredSteps, existingRules: existing.length };
}

async function apply() {
  if (fs.existsSync(FILE)) throw new Error(`${FILE} already exists. Run --undo first (or move it) so the earlier backup is not overwritten.`);
  const { candidates } = await plan({ withComposed: false });
  const toCreate = candidates.filter((c) => !c.alreadyExists && c.unresolved.length === 0);
  const created = [];
  for (const c of toCreate) {
    const doc = await FareRule.create(c.rule);
    created.push({ _id: String(doc._id), updatedAt: doc.updatedAt.toISOString(), label: `${c.rule.from.name} → ${c.rule.to.name} · ${c.rule.mode}` });
  }
  fs.writeFileSync(FILE, JSON.stringify({ createdAt: new Date().toISOString(), created }, null, 1));
  return { created: created.length, skipped: candidates.length - toCreate.length, backup: FILE };
}

async function undo() {
  if (!fs.existsSync(FILE)) throw new Error('No fares-before.json backup found.');
  const { created } = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let removed = 0;
  const kept = [];
  for (const c of created) {
    // A rule an admin edited since the migration is kept.
    const r = await FareRule.deleteOne({ _id: c._id, updatedAt: new Date(c.updatedAt) });
    if (r.deletedCount) removed += 1; else kept.push(c.label);
  }
  fs.renameSync(FILE, FILE.replace('.json', `.restored-${Date.now()}.json`));
  return { removed, keptBecauseEdited: kept };
}

function toMarkdown(p) {
  const head = ['#', 'From', 'To', 'Mode', 'Per head', 'Per trip', 'Kind', 'Amounts stored', 'Stored steps (routes)', 'Composed rides', 'Note'];
  const lines = [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`];
  const peso = (v) => (v == null ? '—' : `₱${v.toFixed(2)}`);
  p.candidates
    .sort((a, b) => b.storedSteps - a.storedSteps)
    .forEach((c, i) => {
      const notes = [];
      if (c.conflict) notes.push('conflicting amounts — most common proposed');
      if (c.rule.kind === 'estimate') notes.push('source says estimated');
      if (c.unresolved.length) notes.push(`unknown place: ${c.unresolved.join(', ')} — not created`);
      if (c.alreadyExists) notes.push('a rule already exists — not created');
      lines.push(`| ${[i + 1, `${c.rule.from.name} (${c.rule.from.kind})`, `${c.rule.to.name} (${c.rule.to.kind})`, c.rule.mode,
        peso(c.rule.farePerHead), peso(c.rule.farePerTrip), c.rule.kind, c.amounts, `${c.storedSteps} (${c.storedRoutes})`,
        c.composedRides, notes.join('; ')].join(' | ')} |`);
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
      const p = await plan();
      console.log(toMarkdown(p));
      console.log('\nMost common composed rides (not walking), for context:');
      p.topRides.forEach(([k, n]) => console.log(`  ${n} × ${k}`));
      console.log(`\nDry run: ${p.candidates.length} candidate rules from the stored fares; existing FareRules: ${p.existingRules}. ` +
        `They would price ${p.coveredSteps} of ${p.fareSteps} non-walking stored steps; composed rides checked: ${p.rides}. ` +
        'Every other ride falls back to the network estimate or "Fare not yet available". Route steps are not changed.');
    })
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { plan, apply, undo, candidatesFrom, toMarkdown, FILE, VERIFY_NOTE };
