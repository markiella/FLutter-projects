/**
 * Phase 4 restore point: exports every collection Phase 4 can change to backups/phase4-before/<name>.json
 * (Extended JSON, so ObjectIds and dates come back exactly). Refuses to overwrite an existing backup.
 * Run: node src/scripts/backupPhase4.js        Restore: node src/scripts/restorePhase4.js
 */
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { EJSON } = require('bson');

const COLLECTIONS = ['routes', 'networklegs', 'networkjunctions', 'networksettings', 'sealanes', 'startingpoints', 'algorithmparameters', 'legschedules', 'advisories'];
const DIR = path.join(__dirname, '..', '..', 'backups', 'phase4-before');

async function backup() {
  if (fs.existsSync(path.join(DIR, 'manifest.json'))) {
    throw new Error(`A Phase 4 backup already exists in ${DIR} — not overwriting it.`);
  }
  fs.mkdirSync(DIR, { recursive: true });
  const db = mongoose.connection.db;
  const manifest = { createdAt: new Date().toISOString(), collections: {} };
  for (const name of COLLECTIONS) {
    const docs = await db.collection(name).find({}).toArray();
    fs.writeFileSync(path.join(DIR, `${name}.json`), EJSON.stringify(docs, { relaxed: false }));
    manifest.collections[name] = docs.length;
  }
  fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(backup)
    .then((m) => console.log('Phase 4 backup written:', JSON.stringify(m.collections)))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { backup, COLLECTIONS, DIR };
