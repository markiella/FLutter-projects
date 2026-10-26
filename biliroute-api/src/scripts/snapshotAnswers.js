/**
 * Records what the live API answers for every origin × destination, so a change can be proven not to alter
 * anything (Phase 4 with its switch OFF must give identical answers).
 *
 *   node src/scripts/snapshotAnswers.js before      → backups/answers-before.json
 *   node src/scripts/snapshotAnswers.js after       → backups/answers-after.json
 *   node src/scripts/snapshotAnswers.js --compare before after
 *
 * Needs the API running on API_URL (default http://127.0.0.1:5000/api/v1). Only reads.
 */
const fs = require('fs');
const path = require('path');

const API = process.env.API_URL || 'http://127.0.0.1:5000/api/v1';
const OUT = path.join(__dirname, '..', '..', 'backups');
const TRAVEL_DATE = '2026-11-02'; // fixed, so boat timetables answer the same on every run
// Fixed tourist positions for the starting-point suggestion: Naval, Kawayan, Maripipi, Caibiran.
const POSITIONS = [[11.5612, 124.3946], [11.6786, 124.3575], [11.7774, 124.3497], [11.5722, 124.5822]];

const get = async (url) => {
  const r = await fetch(url);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

/** Keeps what a tourist sees; drops ids and timestamps that differ between runs. */
function routeSummary(r) {
  return {
    label: r.label,
    origin: r.originName,
    fare: r.totalFarePHP ?? r.totalFare ?? null,
    minutes: r.totalDurationMinutes ?? null,
    transfers: r.numberOfTransfers ?? null,
    sea: Boolean(r.hasSeaTravel),
    composed: Boolean(r.composed),
    steps: (r.steps || r.segments || []).map((s) => [s.fromName, s.toName, s.transportMode, s.farePHP ?? null, s.durationMinutes ?? null].join(' | ')),
  };
}

const list = (res) => {
  const d = res.body && (res.body.data ?? res.body);
  return Array.isArray(d) ? d : [];
};

async function snapshot(name) {
  const dests = [];
  for (const type of ['Go', 'Eat', 'Stay']) {
    dests.push(...list(await get(`${API}/destinations?limit=1000&listingType=${type}`)).filter((d) => d._id));
  }
  const points = list(await get(`${API}/starting-points?limit=1000`)).map((p) => p.name).filter(Boolean);
  // Stored routes also start from town names ("Naval") and ports that are not starting points: ask for those too.
  const mongoose = require('mongoose');
  require('dotenv').config();
  await mongoose.connect(process.env.MONGO_URI);
  const routeOrigins = await mongoose.connection.db.collection('routes').distinct('originName');
  await mongoose.disconnect();
  const origins = [...new Set([...points, ...routeOrigins])].filter(Boolean).sort();
  const answers = {};
  let n = 0;
  for (const d of dests) {
    for (const o of origins) {
      const q = `destinationId=${d._id}&originName=${encodeURIComponent(o)}`;
      const direct = await get(`${API}/recommendations/direct?${q}&travelDate=${TRAVEL_DATE}`);
      const routes = await get(`${API}/routes?${q}`);
      const a = list(direct).map(routeSummary);
      const b = list(routes).map(routeSummary);
      if (a.length || b.length || direct.status !== 200) answers[`${d.name} <- ${o}`] = { direct: [direct.status, a], routes: [routes.status, b] };
      n += 2;
    }
    for (const [lat, lng] of POSITIONS) {
      const s = await post(`${API}/recommendations/starting-point`, { destinationId: d._id, latitude: lat, longitude: lng, travelDate: TRAVEL_DATE });
      const body = s.body && (s.body.data ?? s.body);
      answers[`${d.name} @ ${lat},${lng}`] = [s.status, body && {
        status: body.status,
        suggested: body.suggested && body.suggested.name,
        alternatives: (body.alternatives || []).map((x) => x.name),
      }];
      n += 1;
    }
  }
  const file = path.join(OUT, `answers-${name}.json`);
  fs.writeFileSync(file, JSON.stringify({ createdAt: new Date().toISOString(), requests: n, answers }, null, 1));
  return { file, requests: n, keys: Object.keys(answers).length };
}

function compare(a, b) {
  const A = JSON.parse(fs.readFileSync(path.join(OUT, `answers-${a}.json`), 'utf8')).answers;
  const B = JSON.parse(fs.readFileSync(path.join(OUT, `answers-${b}.json`), 'utf8')).answers;
  const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort();
  const diffs = keys.filter((k) => JSON.stringify(A[k]) !== JSON.stringify(B[k]));
  return { total: keys.length, different: diffs.length, examples: diffs.slice(0, 15) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--compare') {
    const r = compare(args[1], args[2]);
    console.log(JSON.stringify(r, null, 1));
    process.exitCode = r.different ? 1 : 0;
  } else {
    snapshot(args[0] || 'before')
      .then((r) => console.log(JSON.stringify(r)))
      .catch((e) => { console.error(e); process.exitCode = 1; });
  }
}

module.exports = { snapshot, compare, routeSummary };
