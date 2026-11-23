/**
 * Read-only report: every stop name on active route steps (fromName/toName) that is not a starting point, a network
 * junction, a town or a destination, with the closest real name. Places are matched by name, so a renamed place
 * silently stops matching its routes, fares and lanes (AUDIT B-05). Nothing is changed.
 *
 *   node src/scripts/reportStepNameDrift.js > ../docs/step-name-drift.md
 */
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');
const NetworkJunction = require('../models/NetworkJunction');
const Destination = require('../models/Destination');
const { BILIRAN_MUNICIPALITIES } = require('../constants/municipalities');

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

async function report() {
  const [routes, points, junctions, destinations] = await Promise.all([
    Route.find({ isActive: true }).select('routeId steps.fromName steps.toName').lean(),
    StartingPoint.find({}).select('name status').lean(),
    NetworkJunction.find({}).select('name').lean(),
    Destination.find({}).select('name publicationStatus').lean(),
  ]);
  const known = [
    ...points.map((p) => ({ name: p.name, kind: `starting point${p.status === 'inactive' ? ' (inactive)' : ''}` })),
    ...junctions.map((j) => ({ name: j.name, kind: 'junction' })),
    ...BILIRAN_MUNICIPALITIES.map((t) => ({ name: t, kind: 'town' })),
    ...destinations.map((d) => ({ name: d.name, kind: `destination (${d.publicationStatus})` })),
  ];
  const knownNames = new Set(known.map((k) => norm(k.name)));
  const unknown = new Map();
  for (const r of routes) {
    for (const s of r.steps) {
      for (const name of [s.fromName, s.toName]) {
        if (knownNames.has(norm(name))) continue;
        const u = unknown.get(name) || { name, steps: 0, routes: new Set() };
        u.steps += 1;
        u.routes.add(r.routeId);
        unknown.set(name, u);
      }
    }
  }
  const rows = [...unknown.values()].map((u) => {
    const best = known
      .map((k) => ({ ...k, d: distance(norm(u.name), norm(k.name)) }))
      .sort((a, b) => a.d - b.d)[0];
    return { ...u, routes: u.routes.size, closest: best };
  }).sort((a, b) => b.steps - a.steps);
  return { rows, stopNames: new Set(routes.flatMap((r) => r.steps.flatMap((s) => [s.fromName, s.toName]))).size };
}

function toMarkdown({ rows, stopNames }) {
  const lines = [
    '# Step name drift (read-only report)',
    '',
    `Generated ${new Date().toISOString().slice(0, 10)} by \`biliroute-api/src/scripts/reportStepNameDrift.js\`. ` +
      'Stop names on active route steps that are not a starting point, network junction, town or destination, with ' +
      'the closest real name (edit distance). Routes, fares and sea lanes match places by name, so these steps miss ' +
      'their place. **Nothing was changed.**',
    '',
    `${rows.length} unmatched names out of ${stopNames} distinct stop names.`,
    '',
    '| # | Name on the steps | Steps | Routes | Closest real name | Kind | Edit distance |',
    '|---|---|---|---|---|---|---|',
    ...rows.map((r, i) => `| ${i + 1} | ${r.name} | ${r.steps} | ${r.routes} | ${r.closest.name} | ${r.closest.kind} | ${r.closest.d} |`),
  ];
  return lines.join('\n');
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(report)
    .then((r) => console.log(toMarkdown(r)))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { report, toMarkdown, distance };
