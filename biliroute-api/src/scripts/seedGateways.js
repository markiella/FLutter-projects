/**
 * Adds draft "Getting to Biliran" guides (Tacloban, Ormoc, Cebu, Manila) when none exist yet.
 * They are created INACTIVE: times and fares change, so the Tourism Office checks each one in the admin
 * (Support → Getting to Biliran) and switches it on. Run: node src/scripts/seedGateways.js
 */
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const TravelGateway = require('../models/TravelGateway');

const VERIFY = 'Draft — check times, fares and terminals with the Tourism Office before publishing.';

const DRAFTS = [
  {
    name: 'From Tacloban (Leyte)',
    summary: 'Fly or travel to Tacloban, then take a van north across the Biliran Bridge to Naval.',
    steps: [
      { mode: 'Plane', fromName: 'Manila / Cebu', toName: 'Tacloban Airport (DZR)', durationText: '~1 h 15 min', fareText: 'varies', note: '' },
      { mode: 'Jeepney', fromName: 'Tacloban Airport', toName: 'Tacloban terminal for Naval vans', durationText: '~20 min', fareText: '', note: 'Ask for the van terminal to Naval, Biliran.' },
      { mode: 'Van', fromName: 'Tacloban', toName: 'Naval Bus/Van Terminal', durationText: '~2.5–3 h', fareText: '', note: 'Crosses the Biliran Bridge.' },
    ],
    arrivalStartingPoint: 'Bus/Van Terminal',
    totalTimeText: '', fareRangeText: '',
    tips: [VERIFY],
    sortOrder: 10,
  },
  {
    name: 'From Ormoc (Leyte)',
    summary: 'From Ormoc (ferry from Cebu or road from Leyte), take a van to Naval.',
    steps: [
      { mode: 'Van', fromName: 'Ormoc terminal', toName: 'Naval Bus/Van Terminal', durationText: '~2–3 h', fareText: '', note: '' },
    ],
    arrivalStartingPoint: 'Bus/Van Terminal',
    totalTimeText: '', fareRangeText: '',
    tips: [VERIFY],
    sortOrder: 20,
  },
  {
    name: 'From Cebu',
    summary: 'Take a ferry from Cebu to Leyte (or to Naval when a direct trip runs), then continue by van.',
    steps: [
      { mode: 'Ferry', fromName: 'Cebu Port', toName: 'Ormoc Port / Naval Port', durationText: '', fareText: '', note: 'Check the current ferry schedule.' },
      { mode: 'Van', fromName: 'Ormoc', toName: 'Naval Bus/Van Terminal', durationText: '~2–3 h', fareText: '', note: 'Skip this step if the ferry arrives in Naval.' },
    ],
    arrivalStartingPoint: 'Bus/Van Terminal',
    totalTimeText: '', fareRangeText: '',
    tips: [VERIFY],
    sortOrder: 30,
  },
  {
    name: 'From Manila by bus',
    summary: 'Long-distance buses to Leyte/Biliran cross on the RoRo ferry; change in Tacloban if there is no direct trip.',
    steps: [
      { mode: 'Bus', fromName: 'Manila bus terminal', toName: 'Tacloban / Naval', durationText: '', fareText: '', note: 'Includes a RoRo crossing.' },
    ],
    arrivalStartingPoint: 'Bus/Van Terminal',
    totalTimeText: '', fareRangeText: '',
    tips: [VERIFY],
    sortOrder: 40,
  },
];

async function seedGateways() {
  if (await TravelGateway.countDocuments() > 0) return 0;
  const docs = await TravelGateway.insertMany(DRAFTS.map((d) => ({ ...d, isActive: false })));
  return docs.length;
}

if (require.main === module) {
  dotenv.config();
  mongoose.connect(process.env.MONGO_URI)
    .then(seedGateways)
    .then((n) => { console.log(n ? `Added ${n} draft guides (inactive).` : 'Guides already exist — nothing added.'); })
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { seedGateways, DRAFTS };
