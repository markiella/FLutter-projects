/**
 * Phase 4, step 3: makes the network's boat parts match the CURRENT system (the admin-traced Sea Lanes and the
 * boat steps of the stored routes) instead of the kit's guesses. Everything it adds is tagged phase4:'add' and
 * every kit part it replaces is tagged phase4:'retire', so with the admin switch `composeSeaTrips` OFF the
 * network — and every answer — stays exactly as before. Nothing is deleted. Safe to run again (idempotent).
 *
 *   node src/scripts/phase4SeaLegs.js            (prints what it did)
 */
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkSettings = require('../models/NetworkSettings');
const SeaLane = require('../models/SeaLane');
const Route = require('../models/Route');

/** Kit boat legs the current system contradicts (different landing points), and why. */
const RETIRE = {
  B01: 'Naval → Higatangan: the current routes land at Higatangan Port (Libertad)/(Mabini); no lane traced yet, so these trips stay on stored routes.',
  B03: 'Kawayan ↔ Maripipi: replaced by one leg per direction along the traced Sea Lanes.',
  B04: 'Ol-og → Sambawan charter: the current trips leave from Maripipi Port 2 (Sambawan) or Kawayan Port.',
};

const BOAT = /boat|ferry/i;

/** The most common boat step for a crossing in the stored routes: mode, fare, minutes, negotiable, fare type. */
async function storedCrossing(fromName, toName) {
  const rows = await Route.aggregate([
    { $match: { isActive: true } },
    { $unwind: '$steps' },
    { $match: { 'steps.fromName': fromName, 'steps.toName': toName, 'steps.transportMode': BOAT } },
    {
      $group: {
        _id: {
          mode: '$steps.transportMode', fare: '$steps.farePHP', minutes: '$steps.durationMinutes',
          negotiable: '$steps.fareIsNegotiable', fareType: '$steps.fareType',
        },
        n: { $sum: 1 },
      },
    },
    { $sort: { n: -1 } },
  ]);
  return rows.length ? { ...rows[0]._id, routes: rows.reduce((s, r) => s + r.n, 0) } : null;
}

function legFromLane(legId, lane, crossing) {
  const charter = /charter/i.test(crossing.mode) || crossing.fareType === 'per_charter';
  return {
    legId,
    kind: 'sea',
    fromName: lane.fromName,
    toName: lane.toName,
    mode: charter ? 'Pumpboat (charter)' : 'Pumpboat',
    modes: [charter ? 'boat-charter' : 'boat'],
    geometry: { type: 'LineString', coordinates: lane.coordinates },
    fare: {
      amount: crossing.fare ?? null,
      negotiable: Boolean(crossing.negotiable),
      note: `${charter ? 'per boat (charter)' : 'per person'}; from the current routes${crossing.negotiable ? ', negotiable' : ''}`,
    },
    travelTime: { minMin: crossing.minutes || 0, maxMin: crossing.minutes || 0 },
    constraint: 'C2',
    bidirectional: false, // each direction has its own traced lane and its own fare/time
    isActive: true,
    phase4: 'add',
    source: 'phase4: admin Sea Lane + stored route boat steps',
    note: `From ${crossing.routes} stored route step(s).`,
  };
}

/** Maripipi Port 2 (Sambawan) is reached by land from Maripipi Port along the start of the S19 road. */
async function port2Spur() {
  const s19 = await NetworkLeg.findOne({ legId: 'S19' }).lean();
  const port2 = await mongoose.connection.db.collection('startingpoints').findOne({ name: 'Maripipi Port 2 (Sambawan)' });
  if (!s19 || !port2 || !port2.geoJson) return null;
  const p = port2.geoJson.coordinates;
  const line = s19.geometry.coordinates;
  const d = (a, b) => Math.hypot((a[0] - b[0]) * 109000, (a[1] - b[1]) * 110600);
  let best = 0;
  line.forEach((q, i) => { if (d(q, p) < d(line[best], p)) best = i; });
  const along = (end) => line.slice(1, end + 1).reduce((sum, q, i) => sum + d(line[i], q), 0);
  const share = Math.min(1, along(best) / Math.max(1, along(line.length - 1))); // the part of S19 this link covers
  return {
    legId: 'S23',
    kind: 'spur',
    fromName: 'Maripipi Port',
    toName: 'Maripipi Port 2 (Sambawan)',
    mode: s19.mode, // tricycle / habal-habal (pakyaw), like the road it follows
    modes: s19.modes,
    geometry: { type: 'LineString', coordinates: [...line.slice(0, best + 1), p] },
    fare: { amount: null, negotiable: true, note: 'negotiable (pakyaw), like the current routes' },
    travelTime: { minMin: Math.max(1, Math.round(s19.travelTime.minMin * share)), maxMin: Math.max(1, Math.round(s19.travelTime.maxMin * share)) },
    constraint: null,
    bidirectional: true,
    isActive: true,
    phase4: 'add',
    source: 'phase4: start of S19 + Maripipi Port 2 pin',
    note: 'Follows S19 from Maripipi Port to the Port 2 pin (now at Ol-og); time scaled from S19.',
  };
}

async function run() {
  const report = { added: [], updated: [], retired: [], skipped: [] };

  const lanes = await SeaLane.find({}).lean();
  const wanted = [];
  for (const lane of lanes) {
    const crossing = await storedCrossing(lane.fromName, lane.toName);
    if (!crossing) { report.skipped.push(`${lane.fromName} → ${lane.toName}: no stored boat step to take fare/time from`); continue; }
    wanted.push({ lane, crossing });
  }
  // Stable ids, in a fixed order, so running again updates instead of adding.
  wanted.sort((a, b) => `${a.lane.fromName}>${a.lane.toName}`.localeCompare(`${b.lane.fromName}>${b.lane.toName}`));
  const docs = wanted.map(({ lane, crossing }, i) => legFromLane(`B${String(5 + i).padStart(2, '0')}`, lane, crossing));
  const spur = await port2Spur();
  if (spur) docs.push(spur); else report.skipped.push('Maripipi Port 2 land link: S19 or the port pin is missing');

  for (const doc of docs) {
    const existing = await NetworkLeg.findOne({ legId: doc.legId });
    if (existing && existing.phase4 !== 'add') {
      report.skipped.push(`${doc.legId} already exists and is not a Phase 4 part — left alone`);
      continue;
    }
    if (existing) {
      existing.set(doc);
      await existing.save();
      report.updated.push(`${doc.legId} ${doc.fromName} → ${doc.toName}`);
    } else {
      await NetworkLeg.create(doc);
      report.added.push(`${doc.legId} ${doc.fromName} → ${doc.toName} (${doc.mode}, ₱${doc.fare.amount ?? '—'}${doc.fare.negotiable ? ' negotiable' : ''}, ${doc.travelTime.maxMin} min)`);
    }
  }

  for (const [legId, why] of Object.entries(RETIRE)) {
    const res = await NetworkLeg.updateOne({ legId, phase4: { $ne: 'add' } }, { $set: { phase4: 'retire', note: `Phase 4: ${why}` } });
    if (res.matchedCount) report.retired.push(`${legId}: ${why}`);
  }

  if (report.added.length || report.updated.length || report.retired.length) await NetworkSettings.bump();
  return report;
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(run)
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { run, RETIRE };
