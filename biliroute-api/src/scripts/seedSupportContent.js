// Idempotent seed for the tourist app's Profile content (emergency numbers, FAQ, legal/about
// pages, contact details). The admin web is the single source of truth from here on — this only
// INSERTS what's missing and never overwrites anything an admin has edited, so it is safe to
// re-run at any time.
//
// Anything we cannot know for certain is a clearly-labelled placeholder (empty phone number,
// "not yet published" legal text, empty contact fields) rather than invented data — the Tourism
// Office fills those in from Admin Web → Support Content. The only real number seeded is the
// Philippine national emergency hotline (911).
const mongoose = require('mongoose');
require('dotenv').config();
const EmergencyContact = require('../models/EmergencyContact');
const FaqItem = require('../models/FaqItem');
const ContentPage = require('../models/ContentPage');

const PLACEHOLDER_NOTE = 'Placeholder - the Tourism Office has not entered this number yet.';

const EMERGENCY_CONTACTS = [
  { name: 'National Emergency Hotline', category: 'National Hotline', phone: '911',
    description: 'Philippine national emergency hotline.', sortOrder: 10 },
  { name: 'Provincial Disaster Risk Reduction and Management Office (PDRRMO)', category: 'Disaster Response',
    phone: '', description: PLACEHOLDER_NOTE, sortOrder: 20 },
  { name: 'Philippine Coast Guard - Biliran', category: 'Coast Guard',
    phone: '', description: PLACEHOLDER_NOTE, sortOrder: 30 },
  { name: 'Philippine National Police - Biliran', category: 'Police',
    phone: '', description: PLACEHOLDER_NOTE, sortOrder: 40 },
  { name: 'Bureau of Fire Protection - Biliran', category: 'Fire',
    phone: '', description: PLACEHOLDER_NOTE, sortOrder: 50 },
  { name: 'Biliran Provincial Hospital', category: 'Hospital',
    phone: '', description: PLACEHOLDER_NOTE, sortOrder: 60 },
  { name: 'Biliran Provincial Tourism Office', category: 'Tourism Office',
    phone: '', description: PLACEHOLDER_NOTE, sortOrder: 70 },
];

// Statements about how this app itself behaves — editable by the admin like everything else.
const FAQS = [
  {
    question: 'Why do fares say "Fare varies"?',
    answer: 'Jeepney, tricycle, habal-habal and boat fares change with fuel prices, the driver and the season, '
      + 'so they are negotiated on the spot. When an amount is shown elsewhere it is only a typical reference, not a fixed price.',
    category: 'Fares', sortOrder: 10,
  },
  {
    question: 'Where do the destinations and routes come from?',
    answer: 'They are entered and checked by the Biliran Provincial Tourism Office. A destination marked as not yet '
      + 'field-verified has been listed but not visited and confirmed by a survey team yet.',
    category: 'Data', sortOrder: 20,
  },
  {
    question: 'Why is the time to reach the starting point only an estimate?',
    answer: 'When live walking directions are not available, the app estimates distance and time from the straight-line '
      + 'distance. Treat it as a rough guide and ask locals if unsure.',
    category: 'Routes', sortOrder: 30,
  },
  {
    question: 'Do I need an account?',
    answer: 'You can browse destinations, the map and routes as a guest. An account is needed to save favourites, '
      + 'write or report reviews, report incorrect information, and edit your profile.',
    category: 'Account', sortOrder: 40,
  },
  {
    question: 'Why does the app ask for my location?',
    answer: 'To show where you are on the map and to suggest the nearest starting point. You can still use the app '
      + 'without it by choosing your starting point manually.',
    category: 'Privacy', sortOrder: 50,
  },
  {
    question: 'I found wrong or outdated information. What do I do?',
    answer: 'Open Profile > Report a problem, choose what it is about and describe it. The Tourism Office reviews every report.',
    category: 'Reporting', sortOrder: 60,
  },
];

const placeholderLegal = (name) => `${name} has not been published yet.\n\n`
  + '[Placeholder - to be provided by the Biliran Provincial Tourism Office. '
  + 'An administrator can replace this text in Admin Web > Support Content.]';

const PAGES = [
  { slug: 'privacy', title: 'Privacy Policy', body: placeholderLegal('The Privacy Policy'), meta: {} },
  { slug: 'terms', title: 'Terms of Service', body: placeholderLegal('The Terms of Service'), meta: {} },
  {
    slug: 'about',
    title: 'About BiliRoute',
    body: '# BiliRoute\n\n'
      + 'BiliRoute is a smart tourism mobility app for Biliran Province. It helps visitors discover '
      + 'destinations, see how to get there, and compare transport options and fares before they travel.\n\n'
      + 'Destination, route and advisory information is maintained by the Biliran Provincial Tourism Office.',
    // Share / rate buttons only appear in the app once these are filled in.
    meta: { shareText: '', appStoreUrl: '', playStoreUrl: '' },
  },
  {
    slug: 'credits',
    title: 'Credits & Attributions',
    body: '# Map data and services\n\n'
      + '- Map data (c) OpenStreetMap contributors, available under the Open Database License.\n'
      + '- Map styles and tiles served by OpenFreeMap.\n'
      + '- Map rendering by MapLibre.\n'
      + '- Road routing by the OSRM project.\n'
      + '- Satellite imagery (c) Esri, Maxar, Earthstar Geographics.\n'
      + '- Sea marks (c) OpenSeaMap contributors.',
    meta: {},
  },
  {
    slug: 'contact',
    title: 'Contact the Tourism Office',
    body: '',
    // All empty on purpose: the app shows "Not yet provided" instead of a made-up address.
    meta: { email: '', phone: '', address: '', officeHours: '', websiteUrl: '', facebookUrl: '' },
  },
];

async function seedSupportContent({ connect = true } = {}) {
  if (connect) await mongoose.connect(process.env.MONGO_URI);

  const result = { contacts: 0, faqs: 0, pages: 0 };

  for (const c of EMERGENCY_CONTACTS) {
    const exists = await EmergencyContact.exists({ name: c.name });
    if (!exists) { await EmergencyContact.create(c); result.contacts += 1; }
  }
  for (const f of FAQS) {
    const exists = await FaqItem.exists({ question: f.question });
    if (!exists) { await FaqItem.create(f); result.faqs += 1; }
  }
  for (const p of PAGES) {
    const exists = await ContentPage.exists({ slug: p.slug });
    if (!exists) { await ContentPage.create(p); result.pages += 1; }
  }

  if (connect) {
    console.log('Support content seeded (only missing items were inserted):', result);
    await mongoose.disconnect();
  }
  return result;
}

if (require.main === module) {
  seedSupportContent().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seedSupportContent };
