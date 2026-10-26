/**
 * Loads the GeoJSON kit's road network (main-road legs, spurs, trails, connectors, sea legs, junctions) into
 * MongoDB. Creates what is missing and leaves everything already there alone, so edits made in the admin are
 * never overwritten; `--overwrite` replaces existing parts with the kit's version.
 *
 * Usage: node src/scripts/importNetwork.js [--dir=path/to/folder] [--overwrite] [--dry-run]
 *   The folder holds the kit's points.geojson and legs.geojson (default: data/network/ in this project).
 */
require('dotenv').config();
const mongoose = require('mongoose');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const { importNetwork, readKitFiles, legToDoc, junctionToDoc } = require('../services/networkImport.service');

async function run({ dir, overwrite, dryRun }) {
  const files = readKitFiles(dir);
  if (!dryRun) return importNetwork({ ...files, overwrite });

  // Dry run: what an import would do, without writing anything.
  const junctionKinds = new Set(NetworkJunction.KINDS);
  const legDocs = files.legs.features.map(legToDoc);
  const junctionDocs = files.points.features
    .filter((f) => junctionKinds.has(f.properties && f.properties.kind))
    .map(junctionToDoc);
  const existingLegs = new Set((await NetworkLeg.find().select('legId').lean()).map((l) => l.legId));
  const existingJunctions = new Set((await NetworkJunction.find().select('junctionId').lean()).map((j) => j.junctionId));
  const count = (docs, key, existing) => ({
    wouldCreate: docs.filter((d) => !existing.has(d[key])).length,
    wouldUpdate: overwrite ? docs.filter((d) => existing.has(d[key])).length : 0,
    wouldSkip: overwrite ? 0 : docs.filter((d) => existing.has(d[key])).length,
  });
  return { dryRun: true, legs: count(legDocs, 'legId', existingLegs), junctions: count(junctionDocs, 'junctionId', existingJunctions) };
}

module.exports = { run };

if (require.main === module) {
  const arg = (name) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : undefined;
  };
  mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI)
    .then(() => run({ dir: arg('dir'), overwrite: process.argv.includes('--overwrite'), dryRun: process.argv.includes('--dry-run') }))
    .then((summary) => { console.log(JSON.stringify(summary, null, 2)); return mongoose.disconnect(); })
    .catch((err) => { console.error(err); process.exit(1); });
}
