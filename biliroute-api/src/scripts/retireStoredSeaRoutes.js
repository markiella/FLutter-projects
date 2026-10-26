/**
 * Phase 4, step 6 — run ONLY after the comparison report was reviewed and the switch `composeSeaTrips` is ON.
 * Switches off (never deletes) each stored boat route whose trip the network now composes, tagging it
 * retiredBy:'phase4'. Trips the network cannot compose (e.g. Naval → Higatangan, hotels without a spur) keep
 * their stored routes.
 *
 *   node src/scripts/retireStoredSeaRoutes.js           dry run: lists what would be switched off
 *   node src/scripts/retireStoredSeaRoutes.js --apply   switches them off
 *   node src/scripts/retireStoredSeaRoutes.js --undo    switches every Phase 4-retired route back on
 */
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Route = require('../models/Route');
const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const { getAlgorithmParameters } = require('../services/algorithmParameters.service');
const { composeRoutes, prepareComposer } = require('../services/routeComposer.service');
const { travelContext } = require('../services/startingPointSuggestion.service');

const TAG = 'phase4';

async function undo() {
  const res = await Route.updateMany({ retiredBy: TAG }, { $set: { isActive: true, retiredBy: null } });
  return { reactivated: res.modifiedCount };
}

async function retire({ apply }) {
  const params = await getAlgorithmParameters();
  if (!params.composeSeaTrips) {
    throw new Error('The admin switch "Compose boat trips from the road network" is OFF — switch it on first.');
  }
  const context = await prepareComposer();
  const travel = travelContext({ travelDate: '2026-11-02', travelTime: '08:00' }, new Date());
  const routes = await Route.find({ isActive: true, hasSeaTravel: true }).lean();
  const cache = new Map();
  const retire = [];
  const keep = [];
  for (const r of routes) {
    const key = `${r.originName}|${r.destinationId}`;
    if (!cache.has(key)) {
      const origin = await StartingPoint.findOne({ name: r.originName, geoJson: { $ne: null } }).lean();
      const destination = await Destination.findById(r.destinationId).lean();
      const composed = origin && destination ? await composeRoutes({ origin, destination, travel }, context) : [];
      cache.set(key, composed.length > 0);
    }
    (cache.get(key) ? retire : keep).push(`${r.originName} → ${r.destinationName} (${r.label})`);
    if (cache.get(key) && apply) await Route.updateOne({ _id: r._id }, { $set: { isActive: false, retiredBy: TAG } });
  }
  return { applied: Boolean(apply), switchedOff: retire.length, kept: keep.length, keptTrips: keep };
}

if (require.main === module) {
  dotenv.config();
  const args = process.argv.slice(2);
  mongoose.connect(process.env.MONGO_URI)
    .then(() => (args.includes('--undo') ? undo() : retire({ apply: args.includes('--apply') })))
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { retire, undo, TAG };
