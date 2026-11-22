/**
 * Regression check for the sea-crossing rule: from one starting point (default Naval's Bus/Van Terminal), a destination
 * on the same island must not need a boat and one on another island must. Islands are judged from the map positions,
 * independently of the stored island fields. Reads only; exits with code 1 when anything is wrong.
 *
 *   node src/scripts/checkSeaCrossing.js
 *   node src/scripts/checkSeaCrossing.js "Maripipi Port"     another starting point
 */
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const { seaCrossingFor } = require('../services/seaCrossing.service');
const { islandAt } = require('../constants/islands');

async function check(originName = 'Bus/Van Terminal') {
  const origin = await StartingPoint.findOne({ name: originName, status: 'active' }).lean();
  if (!origin) throw new Error(`No active starting point named "${originName}".`);
  const originPosIsland = islandAt(origin.geoJson && origin.geoJson.coordinates);
  const destinations = await Destination.find({ publicationStatus: 'published' }).select('name geoJson').sort({ name: 1 }).lean();
  const wrong = [];
  const needBoat = [];
  for (const d of destinations) {
    const r = await seaCrossingFor(d._id, { startingPointId: origin._id });
    const sameIsland = islandAt(d.geoJson && d.geoJson.coordinates) === originPosIsland;
    if (sameIsland === r.needsBoat) wrong.push({ name: d.name, island: r.destinationIsland, sameIsland, needsBoat: r.needsBoat });
    if (r.needsBoat) needBoat.push(`${d.name} (${r.destinationIsland}, boat from ${r.portName || 'no stored boat route'})`);
  }
  return { origin: originName, originIsland: origin.island, checked: destinations.length, needBoat, wrong };
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(() => check(process.argv[2]))
    .then((r) => {
      console.log(`Origin: ${r.origin} (${r.originIsland}); published destinations checked: ${r.checked}`);
      console.log(`Need a boat (${r.needBoat.length}): ${r.needBoat.join('; ') || 'none'}`);
      console.log(`Wrong answers (a boat on the same island, or none between two islands): ${r.wrong.length}`);
      r.wrong.forEach((w) => console.log(`  x ${w.name}: stored island ${w.island}, same island as the origin by position ${w.sameIsland}, needsBoat ${w.needsBoat}`));
      if (r.wrong.length) process.exitCode = 1;
    })
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { check };
