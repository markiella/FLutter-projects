/**
 * Finds sea lanes saved BACKWARDS (the line starts at the "to" port and ends at the "from" port) and turns them
 * round, through the same saveLane() the admin uses, so every route step gets the corrected line too.
 * A lane is only touched when both ports have a pin and the line is clearly nearer the opposite port at both ends.
 *
 *   node src/scripts/fixSeaLaneDirections.js           dry run: lists what it would turn round
 *   node src/scripts/fixSeaLaneDirections.js --apply   saves backups/sea-lanes-before-direction-fix.json, then fixes
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const SeaLane = require('../models/SeaLane');
const StartingPoint = require('../models/StartingPoint');
const { saveLane } = require('../services/seaLane.service');

const metres = (a, b) => Math.hypot((a[0] - b[0]) * 109000, (a[1] - b[1]) * 110600);

async function findBackwards() {
  const pins = {};
  (await StartingPoint.find({ geoJson: { $ne: null } }).select('name geoJson').lean()).forEach((p) => { pins[p.name] = p.geoJson.coordinates; });
  const lanes = await SeaLane.find({}).lean();
  const found = [];
  for (const lane of lanes) {
    const a = pins[lane.fromName];
    const b = pins[lane.toName];
    if (!a || !b) continue;
    const first = lane.coordinates[0];
    const last = lane.coordinates[lane.coordinates.length - 1];
    const backwards = metres(first, b) < metres(first, a) && metres(last, a) < metres(last, b);
    if (backwards) found.push({ lane, startToFrom: Math.round(metres(first, a)), startToTo: Math.round(metres(first, b)) });
  }
  return found;
}

async function fix({ apply }) {
  const found = await findBackwards();
  const names = found.map((f) => `${f.lane.fromName} → ${f.lane.toName} (starts ${f.startToTo} m from "${f.lane.toName}", ${f.startToFrom} m from "${f.lane.fromName}")`);
  if (!apply || found.length === 0) return { applied: false, backwards: names };
  const file = path.join(__dirname, '..', '..', 'backups', 'sea-lanes-before-direction-fix.json');
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(found.map((f) => f.lane), null, 1));
  let routes = 0;
  for (const { lane } of found) {
    const r = await saveLane({ fromName: lane.fromName, toName: lane.toName, coordinates: [...lane.coordinates].reverse(), actorId: lane.lastModifiedBy });
    routes += r.routesUpdated;
  }
  return { applied: true, turnedRound: names, routeStepsUpdated: routes, backup: file };
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(() => fix({ apply: process.argv.includes('--apply') }))
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { fix, findBackwards };
