const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

const StartingPoint = require('../models/StartingPoint');

/**
 * Non-destructive importer for the real municipal starting points the user provided (one per
 * municipality, used as the Commute GPS-snap target). Same safety pattern as
 * src/scripts/importRealLocations.js: upsert-by-unique-key, no deletes, safe to re-run.
 *
 * COORDINATES: preserved exactly as the user gave them. Input format is (latitude, longitude);
 * MongoDB GeoJSON requires [longitude, latitude] — only the ordering is converted, never the values.
 *
 * Maripipi's coordinate was NOT provided and is intentionally left unset (geoJson: null) rather than
 * invented — findNearestStartingPoint() simply never matches a point with no coordinates. An admin can
 * fill it in later via the Admin Web Starting Points page.
 *
 * `name` matches the exact Route.originName strings these points are meant to resolve to, for
 * municipalities that already appear in real Route data ("Naval"); the others use the municipality name
 * itself, since no Route currently originates from them.
 *
 * Run: node src/scripts/importStartingPoints.js
 */

const POINTS = [
  { name: 'Naval', municipality: 'Naval', latitude: 11.56055687, longitude: 124.391533768505 },
  { name: 'Almeria', municipality: 'Almeria', latitude: 11.618750348245356, longitude: 124.379624977757 },
  { name: 'Biliran', municipality: 'Biliran', latitude: 11.47043442, longitude: 124.473744610379 },
  { name: 'Cabucgayan', municipality: 'Cabucgayan', latitude: 11.473813, longitude: 124.57576 },
  { name: 'Culaba', municipality: 'Culaba', latitude: 11.656116632257616, longitude: 124.537780575535 },
  { name: 'Caibiran', municipality: 'Caibiran', latitude: 11.572278994110725, longitude: 124.580984913495 },
  { name: 'Kawayan', municipality: 'Kawayan', latitude: 11.678095922520775, longitude: 124.356435413567 },
  // Maripipi: no coordinate provided — left unset on purpose, see header comment.
  { name: 'Maripipi', municipality: 'Maripipi', latitude: null, longitude: null },
];

function toStartingPointDoc(entry) {
  const hasCoords = entry.latitude !== null && entry.longitude !== null;
  return {
    name: entry.name,
    municipality: entry.municipality,
    geoJson: hasCoords ? { type: 'Point', coordinates: [entry.longitude, entry.latitude] } : null,
    status: 'active',
  };
}

async function importStartingPoints({ connect = true } = {}) {
  if (connect) {
    await mongoose.connect(process.env.MONGO_URI);
  }

  const results = { created: 0, updated: 0, unchanged: 0, names: [] };

  for (const entry of POINTS) {
    const before = await StartingPoint.findOne({ municipality: entry.municipality }).lean();
    const doc = toStartingPointDoc(entry);

    const after = await StartingPoint.findOneAndUpdate(
      { municipality: entry.municipality },
      doc,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    results.names.push(entry.name);
    if (!before) results.created += 1;
    else if (JSON.stringify(before.geoJson) !== JSON.stringify(after.geoJson) || before.name !== after.name) {
      results.updated += 1;
    } else {
      results.unchanged += 1;
    }
  }

  return results;
}

if (require.main === module) {
  (async () => {
    try {
      console.log('🔄 Connecting to MongoDB for the starting-point import...');
      const results = await importStartingPoints();
      console.log(`✅ Import complete: ${results.created} created, ${results.updated} updated, ${results.unchanged} unchanged.`);
      console.log(`   Municipalities: ${results.names.join(', ')}`);
      await mongoose.disconnect();
      process.exit(0);
    } catch (error) {
      console.error('❌ Import failed:', error.message);
      process.exit(1);
    }
  })();
}

module.exports = { importStartingPoints, POINTS, toStartingPointDoc };
