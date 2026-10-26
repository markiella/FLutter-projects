/**
 * Snaps the START of a sea lane exactly onto its "from" port pin (or the END onto the "to" pin), through the same
 * saveLane() the admin uses, so every route step gets the corrected line too. Only the first (or last) point
 * moves; the rest of the traced line is untouched.
 *
 *   node src/scripts/snapLaneToPin.js                         dry run, default lane (Maripipi Port 2 -> Sambawan Island)
 *   node src/scripts/snapLaneToPin.js --apply                 saves backups/lane-port2-before-snap.json, then snaps
 *   node src/scripts/snapLaneToPin.js --undo                  puts the saved line back
 *   node src/scripts/snapLaneToPin.js --from "A" --to "B"     another lane
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const SeaLane = require('../models/SeaLane');
const StartingPoint = require('../models/StartingPoint');
const { saveLane } = require('../services/seaLane.service');

const DEFAULT_FROM = 'Maripipi Port 2 (Sambawan)';
const DEFAULT_TO = 'Sambawan Island';
const BACKUP = path.join(__dirname, '..', '..', 'backups', 'lane-port2-before-snap.json');

const metres = (a, b) => Math.hypot((a[0] - b[0]) * 109000, (a[1] - b[1]) * 110600);

async function snap({ from = DEFAULT_FROM, to = DEFAULT_TO, apply = false } = {}) {
  const lane = await SeaLane.findOne({ fromName: from, toName: to }).lean();
  if (!lane) return { applied: false, problem: `no lane "${from} → ${to}"` };
  const pin = await StartingPoint.findOne({ name: from, geoJson: { $ne: null } }).select('geoJson').lean();
  if (!pin) return { applied: false, problem: `no pin "${from}" with a position` };

  const pinAt = pin.geoJson.coordinates;
  const before = lane.coordinates;
  const gapM = Math.round(metres(before[0], pinAt));
  const after = [pinAt, ...before.slice(1)];
  if (!apply || gapM === 0) return { applied: false, gapMetres: gapM, firstPoint: before[0], pin: pinAt };

  if (!fs.existsSync(BACKUP)) fs.writeFileSync(BACKUP, JSON.stringify({ fromName: from, toName: to, coordinates: before }, null, 1));
  const r = await saveLane({ fromName: from, toName: to, coordinates: after, actorId: lane.lastModifiedBy });
  return { applied: true, gapMetresBefore: gapM, firstPoint: pinAt, routeStepsUpdated: r.routesUpdated, backup: BACKUP };
}

async function undo() {
  if (!fs.existsSync(BACKUP)) return { restored: false, problem: 'no backup file' };
  const saved = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
  const lane = await SeaLane.findOne({ fromName: saved.fromName, toName: saved.toName }).lean();
  const r = await saveLane({ fromName: saved.fromName, toName: saved.toName, coordinates: saved.coordinates, actorId: lane ? lane.lastModifiedBy : null });
  return { restored: true, routeStepsUpdated: r.routesUpdated };
}

if (require.main === module) {
  dotenv.config();
  const args = process.argv.slice(2);
  const opt = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  mongoose.connect(process.env.MONGO_URI)
    .then(() => (args.includes('--undo') ? undo() : snap({ from: opt('--from'), to: opt('--to'), apply: args.includes('--apply') })))
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { snap, undo, BACKUP };
