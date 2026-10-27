/**
 * The stored routes that come back from Maripipi Port 2 (Sambawan) to Maripipi Port say the habal-habal ride takes
 * 4 minutes, but that road is about 7 km (leg S23: 10–17 minutes). This sets those steps to the middle of S23's time and
 * moves each route's total by the same amount, so the trip total still equals the sum of its steps.
 * Fares, modes and every other step are left alone. Nothing is deleted; the old values are saved for --undo.
 *
 *   node src/scripts/fixPort2StepTimes.js            dry run: lists what it would change
 *   node src/scripts/fixPort2StepTimes.js --apply    saves backups/port2-step-times-before.json, then changes
 *   node src/scripts/fixPort2StepTimes.js --undo     puts the saved times back
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Route = require('../models/Route');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkSettings = require('../models/NetworkSettings');

const FROM = 'Maripipi Port 2 (Sambawan)';
const TO = 'Maripipi Port';
const FILE = process.env.PORT2_STEP_BACKUP || path.join(__dirname, '..', '..', 'backups', 'port2-step-times-before.json');

/** The ride time to use: the middle of the road leg S23 between the two ports. Null when S23 is missing. */
async function targetMinutes() {
  const leg = await NetworkLeg.findOne({ legId: 'S23' }).lean();
  if (!leg) return null;
  return Math.max(1, Math.round((leg.travelTime.minMin + leg.travelTime.maxMin) / 2));
}

async function plan() {
  const target = await targetMinutes();
  if (!target) return { target: null, changes: [], problem: 'Leg S23 (Maripipi Port to Port 2) is not in the road network, so there is no time to use.' };
  const routes = await Route.find({ steps: { $elemMatch: { fromName: FROM, toName: TO, transportMode: /habal/i } } }).select('routeId totalDurationMinutes steps').lean();
  const changes = [];
  for (const r of routes) {
    const steps = [];
    r.steps.forEach((s, index) => {
      if (s.fromName === FROM && s.toName === TO && /habal/i.test(s.transportMode) && s.durationMinutes < target) {
        steps.push({ index, from: s.durationMinutes, to: target });
      }
    });
    if (steps.length) {
      const delta = steps.reduce((sum, s) => sum + (s.to - s.from), 0);
      changes.push({ routeId: r.routeId, _id: String(r._id), steps, totalFrom: r.totalDurationMinutes, totalTo: r.totalDurationMinutes + delta });
    }
  }
  return { target, changes };
}

async function apply() {
  if (fs.existsSync(FILE)) throw new Error(`${FILE} already exists. Run --undo first (or move it) so the earlier backup is not overwritten.`);
  const { target, changes, problem } = await plan();
  if (problem) throw new Error(problem);
  if (changes.length === 0) return { changed: 0, target };
  fs.writeFileSync(FILE, JSON.stringify({ createdAt: new Date().toISOString(), target, changes }, null, 1));
  for (const c of changes) {
    const set = { totalDurationMinutes: c.totalTo };
    c.steps.forEach((s) => { set[`steps.${s.index}.durationMinutes`] = s.to; });
    await Route.updateOne({ _id: c._id }, { $set: set });
  }
  await NetworkSettings.bump(); // phones refresh what they saved
  return { changed: changes.length, target, backup: FILE };
}

async function undo() {
  if (!fs.existsSync(FILE)) throw new Error('No port2-step-times-before.json backup found.');
  const { changes } = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const c of changes) {
    const set = { totalDurationMinutes: c.totalFrom };
    c.steps.forEach((s) => { set[`steps.${s.index}.durationMinutes`] = s.from; });
    await Route.updateOne({ _id: c._id }, { $set: set });
  }
  fs.renameSync(FILE, FILE.replace('.json', `.restored-${Date.now()}.json`));
  return { restored: changes.length };
}

if (require.main === module) {
  dotenv.config();
  const args = process.argv.slice(2);
  mongoose.connect(process.env.MONGO_URI)
    .then(() => (args.includes('--undo') ? undo() : args.includes('--apply') ? apply() : plan().then((p) => ({
      dryRun: true, target: p.target, routes: p.changes.length, problem: p.problem,
      example: p.changes[0] || null,
    }))))
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { plan, apply, undo, FILE, FROM, TO };
