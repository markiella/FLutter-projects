/**
 * Puts every Phase 4 collection back exactly as it was in backups/phase4-before (see backupPhase4.js).
 * Each collection is replaced wholesale with the saved documents (same _ids). Run only when you want to undo
 * Phase 4's data changes:   node src/scripts/restorePhase4.js --yes
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { EJSON } = require('bson');
const { DIR } = require('./backupPhase4');

async function restore() {
  const manifestPath = path.join(DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) throw new Error(`No Phase 4 backup found in ${DIR}.`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const db = mongoose.connection.db;
  const restored = {};
  for (const name of Object.keys(manifest.collections)) {
    const docs = EJSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8'), { relaxed: false });
    await db.collection(name).deleteMany({});
    if (docs.length) await db.collection(name).insertMany(docs);
    restored[name] = docs.length;
  }
  return restored;
}

if (require.main === module) {
  if (!process.argv.includes('--yes')) {
    console.log('This replaces routes, network legs, sea lanes, starting points and settings with the Phase 4 backup.');
    console.log('Run again with --yes to do it.');
    process.exit(0);
  }
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(restore)
    .then((r) => console.log('Restored:', JSON.stringify(r), '— restart the API server so it reloads the network.'))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { restore };
