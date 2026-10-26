const mongoose = require('mongoose');
const dotenv = require('dotenv');
dotenv.config();

const StartingPoint = require('../models/StartingPoint');
const Destination = require('../models/Destination');
const Route = require('../models/Route');

/**
 * One-time, non-destructive addition of real inter-island sea-crossing data, requested directly
 * by the Tourism Office (2026-10-21): Naval↔Higatangan Island (two landing points — Mabini and
 * Libertad), and Kawayan↔Sambawan Island (both a direct charter and the public-ferry path via
 * Maripipi, which is how tourists actually travel it in practice).
 *
 * Fare/duration figures are ESTIMATES (flagged in each route's `availabilityNote`) — no real
 * figures were supplied, only real coordinates for the two Higatangan landing points and the
 * real travel pattern (Kawayan → Maripipi → Sambawan). Review and correct in the Admin Web's
 * Routes page once the Tourism Office confirms actual fares/schedules.
 *
 * Upsert-by-stable-key (StartingPoint by `name`, Route by `routeId`), never deletes, safe to
 * re-run — same convention as every other import script in this project.
 *
 * Run: node src/scripts/addSeaRoutes.js
 */

const ESTIMATE_NOTE = 'ESTIMATED fare/duration — needs Biliran Tourism Office confirmation. Added for the Naval↔Higatangan and Kawayan↔Sambawan sea-route request (2026-10-21).';

const NEW_PORTS = [
  ['Higatangan Port (Mabini)', 'Naval', 11.565208949188584, 124.27454024315719],
  ['Higatangan Port (Libertad)', 'Naval', 11.57081358319007, 124.27249483988787],
];

async function upsertPorts(summary) {
  for (const [name, municipality, lat, lng] of NEW_PORTS) {
    const existing = await StartingPoint.findOne({ name });
    if (existing) { summary.portsSkipped.push(name); continue; }
    await StartingPoint.create({
      name,
      municipality,
      type: 'Port',
      geoJson: { type: 'Point', coordinates: [lng, lat] },
      description: 'Real landing point for the Naval↔Higatangan Island sea crossing.',
      status: 'active',
    });
    summary.portsCreated.push(name);
  }
}

function step(seq, fromName, toName, transportMode, farePHP, durationMinutes, fareType = 'per_person', fareIsNegotiable = false) {
  return {
    sequence: seq, fromName, toName, transportMode,
    farePHP, fareType, fareIsNegotiable, durationMinutes,
    fareSource: 'Estimated — not yet confirmed by Biliran Tourism Office',
  };
}

async function upsertRoute(def, summary) {
  const existing = await Route.findOne({ routeId: def.routeId });
  if (existing) { summary.routesSkipped.push(def.routeId); return; }
  const totalFarePHP = def.steps.reduce((sum, s) => sum + s.farePHP, 0);
  const totalDurationMinutes = def.steps.reduce((sum, s) => sum + s.durationMinutes, 0);
  await Route.create({
    routeId: def.routeId,
    label: def.label,
    badge: def.badge || '',
    originName: def.originName,
    destinationId: def.destinationId,
    destinationName: def.destinationName,
    totalFarePHP,
    totalDurationMinutes,
    numberOfTransfers: def.steps.length - 1,
    routeType: 'Sea',
    transportModes: [...new Set(def.steps.map((s) => s.transportMode))],
    hasSeaTravel: true,
    steps: def.steps,
    safetyStatus: 'safe',
    isActive: true,
    isAvailable: true,
    availabilityNote: ESTIMATE_NOTE,
    note: ESTIMATE_NOTE,
  });
  summary.routesCreated.push(def.routeId);
}

async function addSeaRoutes() {
  const summary = { portsCreated: [], portsSkipped: [], routesCreated: [], routesSkipped: [] };

  await upsertPorts(summary);

  const sambawan = await Destination.findOne({ slug: 'sambawan-island' }).select('_id name');
  const higatangan = await Destination.findOne({ slug: 'higatangan-island' }).select('_id name');
  if (!sambawan) throw new Error('sambawan-island destination not found — cannot create Kawayan→Sambawan routes.');
  if (!higatangan) throw new Error('higatangan-island destination not found — cannot create Naval→Higatangan routes.');

  await upsertRoute({
    routeId: 'naval-higatangan-mabini',
    label: 'Recommended',
    badge: '⭐ Recommended',
    originName: 'Naval',
    destinationId: higatangan._id,
    destinationName: higatangan.name,
    steps: [step(1, 'Naval Port', 'Higatangan Port (Mabini)', 'Boat', 200, 40)],
  }, summary);

  await upsertRoute({
    routeId: 'naval-higatangan-libertad',
    label: 'Alternative',
    originName: 'Naval',
    destinationId: higatangan._id,
    destinationName: higatangan.name,
    steps: [step(1, 'Naval Port', 'Higatangan Port (Libertad)', 'Boat', 220, 45)],
  }, summary);

  await upsertRoute({
    routeId: 'kawayan-sambawan-direct',
    label: 'Fastest',
    badge: '⚡ Fastest',
    originName: 'Kawayan',
    destinationId: sambawan._id,
    destinationName: sambawan.name,
    steps: [step(1, 'Kawayan Port', 'Sambawan Island', 'Boat Charter', 2000, 25, 'per_charter', true)],
  }, summary);

  await upsertRoute({
    routeId: 'kawayan-sambawan-via-maripipi',
    label: 'Budget-Friendly',
    badge: '💰 Budget-Friendly',
    originName: 'Kawayan',
    destinationId: sambawan._id,
    destinationName: sambawan.name,
    steps: [
      step(1, 'Kawayan Port', 'Maripipi Port', 'Boat', 100, 30),
      step(2, 'Maripipi Port', 'Sambawan Island', 'Boat', 150, 15),
    ],
  }, summary);

  console.log('\n=== Sea routes addition summary ===');
  console.log(`Ports created: ${summary.portsCreated.length}`, summary.portsCreated);
  console.log(`Ports skipped (already existed): ${summary.portsSkipped.length}`, summary.portsSkipped);
  console.log(`Routes created: ${summary.routesCreated.length}`, summary.routesCreated);
  console.log(`Routes skipped (already existed): ${summary.routesSkipped.length}`, summary.routesSkipped);
  console.log('All new routes have ESTIMATED fares/durations flagged in availabilityNote/note — confirm with the Tourism Office before fully trusting the numbers.');

  return summary;
}

async function connect() {
  await mongoose.connect(process.env.MONGO_URI);
}

if (require.main === module) {
  connect()
    .then(addSeaRoutes)
    .then(() => mongoose.disconnect())
    .then(() => process.exit(0))
    .catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { addSeaRoutes, connect };
