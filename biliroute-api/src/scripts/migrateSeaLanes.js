/**
 * Moves each boat crossing's traced line out of the routes that carry copies of it and into ONE
 * stored lane (SeaLane), then writes that lane back onto every route's boat step for the crossing —
 * so the copies (182 routes share Maripipi Port → Kawayan Port) are identical and there is a single
 * place to edit them (admin → Sea Lanes).
 *
 * For a crossing with no stored lane yet, the line is taken from the active, most recently edited
 * route that has one (the rule `GET /routes/sea-legs` already used). A crossing that already has a
 * stored lane keeps it (re-running is safe). Every line that gets replaced is first written to a JSON
 * backup file.
 *
 * Usage: node src/scripts/migrateSeaLanes.js [--dry-run] [--backup=path/to/backup.json]
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Route = require('../models/Route');
const SeaLane = require('../models/SeaLane');
const { isBoat, laneMap, effectiveLane, saveLane, sameLine, key } = require('../services/seaLane.service');

async function migrateSeaLanes({ dryRun = false, backupPath = null } = {}) {
  const routes = await Route.find({ 'steps.transportMode': /boat|ferry/i })
    .select('routeId isActive steps')
    .sort({ isActive: -1, updatedAt: -1 })
    .lean();

  const existing = await laneMap();
  const toCreate = new Map(); // key → { fromName, toName, coordinates }
  const copies = []; // every boat step that currently carries a line

  for (const route of routes) {
    route.steps.forEach((step, stepIndex) => {
      if (!isBoat(step.transportMode)) return;
      const line = step.customPolyline?.coordinates;
      if (!Array.isArray(line) || line.length < 2) return;
      copies.push({ routeId: route.routeId, stepIndex, fromName: step.fromName, toName: step.toName, coordinates: line });
      const k = key(step.fromName, step.toName);
      if (!existing.has(k) && !toCreate.has(k)) {
        toCreate.set(k, { fromName: step.fromName, toName: step.toName, coordinates: line });
      }
    });
  }

  // The lane every crossing will have once the new ones exist.
  const final = new Map(existing);
  for (const [k, lane] of toCreate) final.set(k, lane);
  const replaced = copies.filter((c) => {
    const lane = effectiveLane(final, c.fromName, c.toName);
    return lane && !sameLine(c.coordinates, lane.coordinates);
  });

  const summary = {
    dryRun,
    lanesToCreate: [...toCreate.values()].map((l) => ({ fromName: l.fromName, toName: l.toName, points: l.coordinates.length })),
    existingLanesKept: existing.size,
    stepsWithLine: copies.length,
    stepsToRewrite: replaced.length,
    backupPath: null,
  };
  if (dryRun) return summary;

  if (replaced.length > 0) {
    const file = backupPath || path.join(process.cwd(), `sea-lane-backup-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify(replaced, null, 2));
    summary.backupPath = file;
  }

  // Create every lane document first, so propagating one direction cannot overwrite the other's line.
  for (const lane of toCreate.values()) await SeaLane.create(lane);
  for (const lane of await SeaLane.find().lean()) {
    await saveLane({ fromName: lane.fromName, toName: lane.toName, coordinates: lane.coordinates });
  }
  return summary;
}

module.exports = { migrateSeaLanes };

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  const backupArg = process.argv.find((a) => a.startsWith('--backup='));
  mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI)
    .then(() => migrateSeaLanes({ dryRun, backupPath: backupArg ? backupArg.slice('--backup='.length) : null }))
    .then((summary) => { console.log(JSON.stringify(summary, null, 2)); return mongoose.disconnect(); })
    .catch((err) => { console.error(err); process.exit(1); });
}
