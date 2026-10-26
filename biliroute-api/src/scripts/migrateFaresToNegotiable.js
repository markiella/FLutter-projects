// One-time, idempotent migration: fuel prices move often enough that a fixed printed fare goes
// stale fast. Flips every existing Route step's fareIsNegotiable to true, keeping farePHP as a
// typical/reference amount (never deleted) — the tourist-facing display already knows to show
// "Fare varies" instead of a number whenever this flag is set (see TransportRoute.fareLabel in
// the Flutter app). Safe to re-run: steps already negotiable are simply left as true.
const mongoose = require('mongoose');
require('dotenv').config();
const Route = require('../models/Route.js');

async function migrateFaresToNegotiable() {
  await mongoose.connect(process.env.MONGO_URI);

  const routes = await Route.find({ 'steps.fareIsNegotiable': { $ne: true } });
  let routesTouched = 0;
  let stepsFlipped = 0;

  for (const route of routes) {
    let changed = false;
    route.steps.forEach((step) => {
      if (!step.fareIsNegotiable) {
        step.fareIsNegotiable = true;
        stepsFlipped += 1;
        changed = true;
      }
    });
    if (changed) {
      await route.save();
      routesTouched += 1;
    }
  }

  console.log(`Routes touched: ${routesTouched}`);
  console.log(`Steps flipped to negotiable: ${stepsFlipped}`);

  await mongoose.disconnect();
  return { routesTouched, stepsFlipped };
}

if (require.main === module) {
  migrateFaresToNegotiable().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = migrateFaresToNegotiable;
