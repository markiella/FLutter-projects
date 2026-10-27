/**
 * Removes every sea LINE so the admin can redraw them (Admin → Sea Lanes). Roads, spurs, boat trips, fares,
 * times and timetables are not touched — only:
 *   1. the stored Sea Lanes (the traced boat lines),
 *   2. the boat line copied onto each boat step of the stored routes (steps[].customPolyline),
 *   3. the network's sea legs (kit B01–B04 and the Phase 4 ones, B05–B08), which carry the same lines.
 *
 *   node src/scripts/removeSeaLines.js           dry run: counts what would go
 *   node src/scripts/removeSeaLines.js --apply   saves backups/sea-lines-removed.json, then removes
 *   node src/scripts/removeSeaLines.js --undo    puts everything back from that file
 *
 * Afterwards the admin's Sea Lanes page still lists every crossing (they come from the route steps), ready to
 * trace. Do not re-import the GeoJSON kit afterwards: it contains the kit's boat legs and would add them again.
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { EJSON } = require('bson');
const NetworkSettings = require('../models/NetworkSettings');

// SEA_LINES_BACKUP lets the tests use a temporary file instead of the real backup.
const FILE = process.env.SEA_LINES_BACKUP || path.join(__dirname, '..', '..', 'backups', 'sea-lines-removed.json');
const BOAT = /boat|ferry/i;

async function collect(db) {
  const lanes = await db.collection('sealanes').find({}).toArray();
  const legs = await db.collection('networklegs').find({ kind: 'sea' }).toArray();
  const routes = await db.collection('routes').find({ 'steps.customPolyline': { $exists: true } }).project({ steps: 1 }).toArray();
  const stepLines = [];
  for (const r of routes) {
    (r.steps || []).forEach((s, index) => {
      if (BOAT.test(s.transportMode || '') && s.customPolyline) stepLines.push({ routeId: r._id, index, customPolyline: s.customPolyline });
    });
  }
  return { lanes, legs, stepLines };
}

async function status(db) {
  const { lanes, legs, stepLines } = await collect(db);
  return { seaLanes: lanes.length, seaLegs: legs.length, boatStepLines: stepLines.length };
}

async function remove(db) {
  if (fs.existsSync(FILE)) throw new Error(`${FILE} already exists — run --undo first (or move it) so an earlier backup is not overwritten.`);
  const data = await collect(db);
  fs.writeFileSync(FILE, EJSON.stringify({ createdAt: new Date().toISOString(), ...data }, { relaxed: false }));
  await db.collection('sealanes').deleteMany({});
  await db.collection('networklegs').deleteMany({ kind: 'sea' });
  // Unset the line on boat steps only (a Walk/Multicab step never has one), without touching updatedAt.
  await db.collection('routes').updateMany(
    { 'steps.customPolyline': { $exists: true } },
    { $unset: { 'steps.$[s].customPolyline': '' } },
    { arrayFilters: [{ 's.transportMode': { $regex: 'boat|ferry', $options: 'i' } }] },
  );
  await NetworkSettings.bump(); // phones download the network again
  return { removed: { seaLanes: data.lanes.length, seaLegs: data.legs.length, boatStepLines: data.stepLines.length }, backup: FILE };
}

async function undo(db) {
  if (!fs.existsSync(FILE)) throw new Error('No sea-lines-removed.json backup found.');
  const data = EJSON.parse(fs.readFileSync(FILE, 'utf8'), { relaxed: false });
  if (data.lanes.length) await db.collection('sealanes').insertMany(data.lanes);
  for (const leg of data.legs) await db.collection('networklegs').replaceOne({ _id: leg._id }, leg, { upsert: true });
  for (const s of data.stepLines) {
    await db.collection('routes').updateOne({ _id: s.routeId }, { $set: { [`steps.${s.index}.customPolyline`]: s.customPolyline } });
  }
  await NetworkSettings.bump();
  fs.renameSync(FILE, FILE.replace('.json', `.restored-${Date.now()}.json`));
  return { restored: { seaLanes: data.lanes.length, seaLegs: data.legs.length, boatStepLines: data.stepLines.length } };
}

if (require.main === module) {
  dotenv.config();
  const args = process.argv.slice(2);
  mongoose.connect(process.env.MONGO_URI)
    .then(async () => {
      const db = mongoose.connection.db;
      if (args.includes('--undo')) return undo(db);
      if (args.includes('--apply')) return remove(db);
      return { dryRun: true, wouldRemove: await status(db), next: 'run again with --apply' };
    })
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { status, remove, undo, FILE };
