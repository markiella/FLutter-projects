/**
 * Phase 4, step 5: the side-by-side comparison, WITHOUT turning the switch on. For every active stored route
 * that uses a boat, composes the same trip (same origin, same destination) from the network as it would be with
 * `composeSeaTrips` ON, and compares what a tourist would see. Only reads.
 *
 *   node src/scripts/comparePhase4.js      → backups/phase4-compare.json and backups/phase4-compare.html
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Route = require('../models/Route');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const Advisory = require('../models/Advisory');
const { buildGraph, legsForSwitch } = require('../services/networkGraph.service');
const { composeRoutes } = require('../services/routeComposer.service');
const { loadLegSchedules } = require('../services/legSchedule.service');
const { getAlgorithmParameters } = require('../services/algorithmParameters.service');
const { travelContext } = require('../services/startingPointSuggestion.service');

const OUT = path.join(__dirname, '..', '..', 'backups');
const TRAVEL = { travelDate: '2026-11-02', travelTime: '08:00' };
const BOAT = /boat|ferry/i;

const ports = (r) => (r.steps || []).filter((s) => BOAT.test(s.transportMode)).map((s) => `${s.fromName} → ${s.toName}`);
const summary = (r) => ({
  fare: r.totalFarePHP,
  minutes: r.totalDurationMinutes,
  transfers: r.numberOfTransfers,
  boats: ports(r),
  steps: (r.steps || []).map((s) => `${s.fromName} → ${s.toName} · ${s.transportMode} · ₱${s.farePHP}${s.fareIsNegotiable ? ' (neg.)' : ''} · ${s.durationMinutes} min`),
});

function verdict(stored, composed) {
  if (!composed) return 'composer cannot reach (stored route keeps answering)';
  const sameBoats = JSON.stringify(stored.boats) === JSON.stringify(composed.boats);
  const dt = composed.minutes - stored.minutes;
  const df = composed.fare - stored.fare;
  if (sameBoats && Math.abs(dt) <= 10 && Math.abs(df) <= 20) return 'same';
  if (!sameBoats) return 'different crossing';
  if (dt <= 0 && df <= 0) return 'composed faster/cheaper';
  // The stored routes often carry ₱0 (fare unknown) for the land part; the composed one prices it from town fares.
  const storedLandUnpriced = stored.steps.some((st) => !/boat|ferry/i.test(st) && /· ₱0/.test(st));
  return storedLandUnpriced && dt <= 15 ? 'composed prices the land part (stored had ₱0)' : 'composed slower/dearer';
}

async function run() {
  const params = (await getAlgorithmParameters()).toObject();
  params.composeSeaTrips = true; // as it would be with the switch ON — the live setting is not touched
  const [legs, junctions, startingPoints, schedules, advisories] = await Promise.all([
    NetworkLeg.find({ isActive: true }).lean(),
    NetworkJunction.find({ isActive: true }).lean(),
    StartingPoint.find({ geoJson: { $ne: null } }).select('name municipality type status geoJson updatedAt').lean(),
    loadLegSchedules(),
    Advisory.find({ isActive: true, expiresAt: { $gt: new Date() }, affectedLegIds: { $exists: true, $ne: [] } }).lean(),
  ]);
  const graph = buildGraph({ legs: legsForSwitch(legs, true), junctions, startingPoints, walkingKmh: params.speeds.walking });
  const context = { graph, params, schedules, advisories };
  const travel = travelContext(TRAVEL, new Date());

  const stored = await Route.find({ isActive: true, hasSeaTravel: true }).lean();
  const pairs = new Map();
  for (const r of stored) {
    const key = `${r.originName}|${r.destinationId}`;
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(r);
  }

  const rows = [];
  for (const routes of pairs.values()) {
    const first = routes[0];
    const origin = startingPoints.find((p) => p.name.toLowerCase() === first.originName.toLowerCase());
    const destination = await Destination.findById(first.destinationId).lean();
    const composed = origin && destination ? await composeRoutes({ origin, destination, travel }, context) : [];
    const best = (list) => list.slice().sort((a, b) => a.totalDurationMinutes - b.totalDurationMinutes)[0];
    const s = summary(best(routes));
    // Compare like with like: the composed variant that uses the same boat crossing(s), when there is one
    // (the composer offers a Fastest and a Budget-Friendly variant).
    const same = composed.find((r) => JSON.stringify(ports(r)) === JSON.stringify(s.boats));
    const c = composed.length ? summary(same || best(composed)) : null;
    rows.push({
      origin: first.originName,
      destination: first.destinationName,
      reason: !origin ? 'origin is a town name, not a starting point' : (!destination ? 'destination missing' : null),
      verdict: verdict(s, c),
      stored: s,
      composed: c,
    });
  }
  rows.sort((a, b) => a.verdict.localeCompare(b.verdict) || a.origin.localeCompare(b.origin) || a.destination.localeCompare(b.destination));
  const counts = rows.reduce((m, r) => ({ ...m, [r.verdict]: (m[r.verdict] || 0) + 1 }), {});
  const result = { createdAt: new Date().toISOString(), travel: TRAVEL, trips: rows.length, counts, rows };
  fs.writeFileSync(path.join(OUT, 'phase4-compare.json'), JSON.stringify(result, null, 1));
  fs.writeFileSync(path.join(OUT, 'phase4-compare.html'), html(result));
  return { trips: rows.length, counts };
}

function html(result) {
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
  const cell = (x) => (x ? `₱${x.fare} · ${x.minutes} min<br><small>${x.steps.map(esc).join('<br>')}</small>` : '—');
  return `<!doctype html><meta charset="utf-8"><title>Phase 4 comparison</title>
<style>body{font:14px system-ui;margin:24px}td,th{border:1px solid #ccc;padding:6px;vertical-align:top}table{border-collapse:collapse}small{color:#555}</style>
<h1>Phase 4: stored boat routes vs composed (switch ON)</h1>
<p>${result.trips} trips · ${Object.entries(result.counts).map(([k, v]) => `${esc(k)}: ${v}`).join(' · ')} · travel ${result.travel.travelDate} ${result.travel.travelTime}</p>
<table><tr><th>Verdict</th><th>Origin</th><th>Destination</th><th>Stored (today)</th><th>Composed</th></tr>
${result.rows.map((r) => `<tr><td>${esc(r.verdict)}${r.reason ? `<br><small>${esc(r.reason)}</small>` : ''}</td><td>${esc(r.origin)}</td><td>${esc(r.destination)}</td><td>${cell(r.stored)}</td><td>${cell(r.composed)}</td></tr>`).join('\n')}
</table>`;
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(run)
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { run, verdict };
