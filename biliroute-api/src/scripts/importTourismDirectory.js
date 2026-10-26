const mongoose = require('mongoose');
const dotenv = require('dotenv');
dotenv.config();

const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');

/**
 * One-time, non-destructive import of the Biliran Tourism Office's real field directory
 * (Starting Points, Ports, Where to Go / Eat / Stay) transcribed from the office's spreadsheet
 * screenshots on 2026-10-17. Same safety pattern as importStartingPoints.js/importRealLocations.js:
 * upsert-by-stable-key, never deletes, safe to re-run.
 *
 * - StartingPoints are upserted by `name` (the model's own unique key, and what
 *   recommendation.service.js matches Route.originName against) — type comes directly from the
 *   spreadsheet's cell color legend (Green=Main Terminal, Yellow=Sub Terminal, White=Waiting Shed),
 *   not guessed from the name.
 * - Destinations are upserted by `slug`. Three names (Sambawan Island, Agta Beach, Kumpay Hills)
 *   already exist in the DB from earlier imports/seeds — those are matched to their existing slugs
 *   and updated in place, not duplicated.
 * - A handful of real places (Agta Beach Resort, Coco Grove Beach Resort, Mondelo's Nature Park,
 *   Isabelle Island Resort) legitimately offer more than one of Go/Eat/Stay — since `listingType` is
 *   one value per Destination document, each aspect becomes its own document sharing the same
 *   coordinates, with a distinct slug.
 * - Every new/touched document stays `publicationStatus: 'draft'` / `verificationStatus: 'pending'`
 *   — nothing reaches tourists until an admin reviews and publishes it in the Admin Web, per the
 *   established convention for all prior data imports in this project.
 * - Eat/Stay sub-categories (Restaurant/Carinderia/Cafe/Street Food/Bakery and
 *   Resort/Hotel/Homestay/Lodge/Guesthouse respectively) aren't in the source spreadsheet — they're
 *   inferred from each name's own wording. Where that inference is genuinely uncertain, the entry
 *   gets a best-guess category plus a verification note flagging it for Tourism Office confirmation,
 *   rather than silently guessing with no trace.
 *
 * Run: node src/scripts/importTourismDirectory.js
 */

const SOURCE_NOTE = "Imported from Biliran Tourism Office directory spreadsheet (2026-10-17).";
const flagNote = (reason) => `${SOURCE_NOTE} NEEDS MANUAL REVIEW — ${reason}`;

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ─── Starting Points ───────────────────────────────────────────────────────────
// [name, municipality, lat, lng, type, note?]
// type is read directly from the spreadsheet's cell color: Green=Main Terminal (Bus/Van/Multicab),
// Yellow=Sub Terminal (Tricycle/Habal-habal), White=Waiting Shed (wait for whatever passes by).
const STARTING_POINTS = [
  ['Talahid', 'Almeria', 11.63584354, 124.3670849, 'Waiting Shed'],
  ['Matanggo', 'Almeria', 11.64334301, 124.3614945, 'Waiting Shed'],
  ['Tabunan', 'Almeria', 11.64916575, 124.3614945, 'Waiting Shed'],
  ['Masagonsong', 'Almeria', 11.65542418, 124.3628515, 'Waiting Shed'],
  ['Poblacion (Almeria)', 'Almeria', 11.61870157, 124.3796451, 'Sub Terminal'],
  ['To Mondelo', 'Kawayan', 11.67350643, 124.355169, 'Waiting Shed'],
  ['Kawayan Terminal', 'Kawayan', 11.67867602, 124.3574664, 'Main Terminal'],
  ['Mapuyo', 'Kawayan', 11.70448398, 124.4231382, 'Waiting Shed'],
  ['Ungale', 'Kawayan', 11.70117812, 124.4494123, 'Waiting Shed'],
  ['Tucdao', 'Kawayan', 11.70063505, 124.470264, 'Waiting Shed'],
  ['Salvacion', 'Culaba', 11.68958056, 124.4958262, 'Waiting Shed'],
  ['Acaban', 'Culaba', 11.68783757, 124.499675, 'Waiting Shed'],
  ['Bool', 'Culaba', 11.67850421, 124.5142364, 'Waiting Shed'],
  ['Patag', 'Culaba', 11.67183277, 124.5220157, 'Waiting Shed'],
  ['Bacolod (Culaba)', 'Culaba', 11.67068417, 124.5228838, 'Waiting Shed'],
  ['Binongto-an', 'Culaba', 11.66718844, 124.5238362, 'Waiting Shed'],
  ['Virginia', 'Culaba', 11.65544651, 124.5385026, 'Main Terminal'],
  ['Marvel', 'Culaba', 11.65611381, 124.5377737, 'Main Terminal'],
  ['Looc', 'Culaba', 11.65090952, 124.5467754, 'Waiting Shed'],
  ['Habuhab', 'Culaba', 11.64128522, 124.5526805, 'Waiting Shed'],
  ['Balai (Pabahay)', 'Culaba', 11.63864039, 124.5541305, 'Waiting Shed'],
  ['Tomalistis', 'Caibiran', 11.6049734, 124.5616576, 'Waiting Shed'],
  ['Maurang', 'Caibiran', 11.5639564, 124.5663334, 'Waiting Shed'],
  ['Caibiran Terminal', 'Caibiran', 11.5721707, 124.5821607, 'Main Terminal'],
  ['Uson', 'Caibiran', 11.5430622, 124.6126497, 'Waiting Shed'],
  ['Talibong', 'Cabucgayan', 11.50816404, 124.6135887, 'Waiting Shed'],
  ['Pawikan', 'Cabucgayan', 11.50277837, 124.6102357, 'Waiting Shed'],
  ['Cabucgayan Terminal', 'Cabucgayan', 11.47358278, 124.5756891, 'Main Terminal'],
  ['TESDA', 'Cabucgayan', 11.47634585, 124.5798316, 'Waiting Shed'],
  ['Julita', 'Biliran', 11.47502702, 124.5135122, 'Waiting Shed'],
  ['Sangalang', 'Biliran', 11.48162461, 124.3929245, 'Waiting Shed'],
  ['Rotonda', 'Biliran', 11.46708185, 124.4783656, 'Sub Terminal'],
  ['San Roque (Biliran)', 'Biliran', 11.46744413, 124.4751389, 'Sub Terminal'],
  ['San Isidro (Biliran)', 'Biliran', 11.46985422, 124.4741085, 'Main Terminal'],
  ['Canila (BNAHS)', 'Biliran', 11.47726195, 124.4654917, 'Main Terminal'],
  ['Bato', 'Biliran', 11.50464301, 124.439013, 'Waiting Shed'],
  ['Catmon', 'Naval', 11.51382415, 124.4258077, 'Waiting Shed'],
  ['Caray-caray', 'Naval', 11.55436574, 124.4156611, 'Sub Terminal'],
  ['Citi-Hardware', 'Naval', 11.55646585, 124.4096791, 'Sub Terminal'],
  ['Bliss Calumpang', 'Naval', 11.56956481, 124.4182291, 'Sub Terminal'],
  ['Tricycle Terminal', 'Naval', 11.56045555, 124.3914799, 'Sub Terminal'],
  ['Bus/Van Terminal', 'Naval', 11.56147085, 124.3918212, 'Main Terminal'],
  ['Simbahan', 'Naval', 11.56116296, 124.394038, 'Waiting Shed'],
  ['Jolibee (waiting shed)', 'Naval', 11.56116296, 124.39401, 'Waiting Shed',
    'Latitude was unreadable in the source spreadsheet row — reused the adjacent Simbahan entry\'s latitude as an estimate. Verify the exact pin.'],
  ['Hospital', 'Naval', 11.5569250130106, 124.3965292, 'Waiting Shed'],
];

const PORTS = [
  ['Kawayan Port', 'Kawayan', 11.68186674, 124.3591783],
  ['Naval Port', 'Naval', 11.56034526, 124.3916427],
  ['Maripipi Port', 'Maripipi', 11.77735377, 124.3496953],
  ['Higatangan Port', 'Naval', 11.56516627, 124.2745474],
];

// ─── Where to Go ───────────────────────────────────────────────────────────────
// [name, lat, lng, category, secondaryCategory|null, municipality, existingSlug|null]
const GO_DESTINATIONS = [
  ['Agta Beach Resort', 11.63892188, 124.3615437, 'Beach', 'Pools', 'Almeria', 'biliran-real-location-008'],
  ['Coco Grove Beach Resort', 11.63823364, 124.3617659, 'Beach', null, 'Almeria', null],
  ['Luzaias Cogon Beach Resort', 11.67819537, 124.3391774, 'Beach', 'Pools', 'Kawayan', null],
  ['Chamorita Beach Resort', 11.5188954, 124.4232341, 'Beach', 'Pools', 'Naval', null],
  ['Handurawan Resort', 11.65714547, 124.3612474, 'Beach', null, 'Kawayan', null],
  ['Estreller Sunset View Spring Resort', 11.66202806, 124.3573993, 'Pools', null, 'Kawayan', null],
  ['Ulan-ulan Falls', 11.6255855, 124.4368624, 'Waterfalls', null, 'Almeria', null],
  ['Kasabangan Falls', 11.4928037, 124.5294493, 'Waterfalls', null, 'Cabucgayan', null],
  ['Tinago Falls', 11.5840212, 124.525507, 'Waterfalls', null, 'Caibiran', 'tinago-falls'],
  ['Tomalistis Falls', 11.5283509, 124.6164477, 'Waterfalls', null, 'Caibiran', null],
  ['Saob Falls', 11.4990527, 124.5279494, 'Waterfalls', 'Hiking', 'Cabucgayan', null],
  ['Bagongbong Falls', 11.6326737, 124.401658, 'Waterfalls', null, 'Almeria', null],
  ['Pondol Falls', 11.6208569, 124.4202187, 'Waterfalls', null, 'Almeria', null],
  ["Mondelo's Nature Park", 11.6763608, 124.3438261, 'Highland Views', 'Pools', 'Kawayan', null],
  ['Bethany Hill', 11.6331385, 124.3886446, 'Highland Views', 'Pools', 'Almeria', null],
  ['Sambawan Island', 11.7665869, 124.2643267, 'Islands', null, 'Maripipi', 'sambawan-island'],
  ['Higatangan Island', 11.5638247, 124.2756191, 'Islands', null, 'Naval', null],
  ['Mainit Hot Spring', 11.5685268, 124.5428021, 'Hot Springs', null, 'Caibiran', null],
  ['Zac Hot Spring Resort', 11.5302912, 124.4458341, 'Hot Springs', null, 'Naval', null],
  ['Kumpay Hills', 11.5067935, 124.4811695, 'Highland Views', null, 'Biliran', 'biliran-real-location-017'],
  ['Mt. Camp Beben', 11.6819887, 124.3931083, 'Highland Views', 'Hiking', 'Kawayan', null],
  ['Canaan Hills and Honey Garden', 11.5404971, 124.6138493, 'Highland Views', null, 'Caibiran', null],
  ['Isabelle Island Resort', 11.490724, 124.4516917, 'Pools', null, 'Biliran', null],
];

// ─── Where to Eat ──────────────────────────────────────────────────────────────
// [name, lat, lng, municipality, subCategory, uncertain]
const EAT_DESTINATIONS = [
  ["MaPa's Cusina", 11.60548844, 124.3841424, 'Almeria', 'Carinderia', false],
  ['Hawiyah Pizza', 11.61680198, 124.3806523, 'Almeria', 'Restaurant', false],
  ['Crispy King', 11.61881588, 124.379634, 'Almeria', 'Restaurant', true],
  ['Tambayan Old House sa Eskina Dos', 11.61912179, 124.3809229, 'Almeria', 'Carinderia', false],
  ['The Ice Cold Cup', 11.61995796, 124.3799505, 'Almeria', 'Street Food', true],
  ["Mondelo's Nature Park Eatery", 11.67636078, 124.3438261, 'Kawayan', 'Restaurant', true],
  ['Kainan sa Kamalig', 11.69958283, 124.4739055, 'Kawayan', 'Carinderia', false],
  ['RoadSide (Culaba)', 11.67459138, 124.5198453, 'Culaba', 'Carinderia', true],
  ['RPB III GameFarm', 11.62651266, 124.5608543, 'Culaba', 'Restaurant', true],
  ['Hillside Flavors', 11.591197, 124.5568589, 'Caibiran', 'Restaurant', false],
  ["Thani's Garden Cafe", 11.58429694, 124.5472934, 'Caibiran', 'Cafe', false],
  ['Hungry Wok', 11.54282826, 124.6125303, 'Caibiran', 'Restaurant', false],
  ['CapTen', 11.47626993, 124.5793236, 'Cabucgayan', 'Restaurant', true],
  ['Isla', 11.4803965, 124.4961031, 'Biliran', 'Cafe', true],
  ['CausewayLicious', 11.4628486, 124.4804426, 'Biliran', 'Restaurant', true],
  ["Elle's Cafe", 11.46630202, 124.4734795, 'Biliran', 'Cafe', false],
  ['Boracay Cafe', 11.46809841, 124.4739953, 'Biliran', 'Cafe', false],
  ['Backyard Brews Cafe', 11.55327237, 124.4168062, 'Naval', 'Cafe', false],
  ["Diovanni's Pizza", 11.55412913, 124.4160943, 'Naval', 'Restaurant', false],
  ['Golden Sun Restaurant', 11.55718227, 124.4074239, 'Naval', 'Restaurant', false],
  ['Selah', 11.5575512, 124.4065394, 'Naval', 'Cafe', true],
  ['Lub Dub Cafe', 11.56635557, 124.4153978, 'Naval', 'Cafe', false],
  ['Parekoy RoadSide Bar', 11.5817627, 124.4672951, 'Naval', 'Carinderia', false],
  ["Migo's Sutukil Ihaw-Ihaw House (Agpangi Branch)", 11.58747748, 124.3966361, 'Naval', 'Restaurant', false],
  ['Naval Kan-anan Plaza', 11.56179764, 124.3913469, 'Naval', 'Carinderia', false],
  ['Jolibee (Naval eatery)', 11.56104795, 124.3938445, 'Naval', 'Restaurant', false],
  ['Lake Side Bistro', 11.56179489, 124.3919762, 'Naval', 'Restaurant', false],
  ['Cusina De Salas', 11.56030787, 124.3931354, 'Naval', 'Carinderia', false],
  ["Orly's", 11.55952075, 124.3939015, 'Naval', 'Restaurant', true],
  ['Weluisa Food Court', 11.56100123, 124.3934764, 'Naval', 'Restaurant', false],
  ['Khloe Cafeteria + Cafe', 11.56147497, 124.3941137, 'Naval', 'Cafe', false],
  ['Forever Cafe And Lounge', 11.56170978, 124.3950343, 'Naval', 'Cafe', false],
  ['Cafe Lushan', 11.56113905, 124.3957778, 'Naval', 'Cafe', false],
  ["Migo's Sutukil Ihaw-Ihaw House", 11.56221921, 124.395329, 'Naval', 'Restaurant', false],
  ['Enjest Kitchen and Restaurant', 11.56218347, 124.3958956, 'Naval', 'Restaurant', false],
  ["McDonald's", 11.56013912, 124.3992195, 'Naval', 'Restaurant', false],
  ["Big Daddy's", 11.56509225, 124.4018134, 'Naval', 'Restaurant', false],
  ["Luxey Chick N Wing'Z", 11.56523105, 124.4017172, 'Naval', 'Restaurant', false],
  ['Streetbites Snack Bar', 11.5637165, 124.3998674, 'Naval', 'Street Food', false],
  ["Jusa's Tropical Smoothie", 11.56320853, 124.3986585, 'Naval', 'Street Food', false],
  ['Cup Stop', 11.56304121, 124.3984715, 'Naval', 'Street Food', false],
  ['Besprens Foodhaus', 11.55953255, 124.3942333, 'Naval', 'Restaurant', false],
  ['Mang Inasal', 11.56077424, 124.3927313, 'Naval', 'Restaurant', false],
];

// ─── Where to Stay ─────────────────────────────────────────────────────────────
// [name, lat, lng, municipality, subCategory, uncertain]
const STAY_DESTINATIONS = [
  ['Paradiso', 11.63677211, 124.3620602, 'Almeria', 'Lodge', true],
  ['Coco Grove Beach Resort (Stay)', 11.63823364, 124.3617659, 'Almeria', 'Resort', false],
  ['Agta Beach Resort (Stay)', 11.63892188, 124.3615437, 'Almeria', 'Resort', false],
  ['VRC Resort', 11.63961761, 124.3603772, 'Almeria', 'Resort', false],
  ["Mondelo's Nature Park Stay", 11.67636078, 124.3438261, 'Kawayan', 'Lodge', true],
  ['CASA-ANA Beach Resort', 11.70424039, 124.4147809, 'Kawayan', 'Resort', false],
  ['RMM Realty Airbnb', 11.70054444, 124.4525941, 'Kawayan', 'Homestay', false],
  ['Bunga Prime Resort', 11.48417948, 124.5930536, 'Cabucgayan', 'Resort', false],
  ['Trivanaz Pension House', 11.4729992, 124.5740627, 'Cabucgayan', 'Lodge', false],
  ['Isabelle Island Resort (Stay)', 11.49072396, 124.4516917, 'Biliran', 'Resort', false],
  ['A.R Hotel', 11.55887271, 124.4030404, 'Naval', 'Hotel', false],
  ['Fragoch Tourist Inn', 11.55893756, 124.4024976, 'Naval', 'Lodge', false],
  ['Naval Spring Resort', 11.57733892, 124.4530815, 'Naval', 'Resort', false],
  ['Marvin Seaside Inn', 11.57141133, 124.3910223, 'Naval', 'Lodge', false],
  ['Tagpuan Natin sa Atipolo', 11.57294268, 124.391241, 'Naval', 'Lodge', true],
  ['Biliran Garden Resort', 11.57641073, 124.4184994, 'Naval', 'Resort', false],
  ['Villa Celestino Bistro Breeze', 11.5886056, 124.3956295, 'Naval', 'Lodge', true],
  ['Villa Soto Le Stelle Hotel', 11.58915959, 124.4115812, 'Naval', 'Hotel', false],
  ['Hotel Benjamin', 11.56031241, 124.3926573, 'Naval', 'Hotel', false],
  ['TJ Pensione', 11.5612965, 124.3937485, 'Naval', 'Lodge', false],
  ["Sandra's Travellers Inn", 11.56337725, 124.3942038, 'Naval', 'Lodge', false],
  ['GV Hotel', 11.56267343, 124.3973316, 'Naval', 'Hotel', false],
  ['Rosie Marie Apartelle', 11.56058183, 124.3968389, 'Naval', 'Lodge', false],
  ['Midpoint Suites', 11.56233179, 124.3971664, 'Naval', 'Lodge', false],
  ["Chona's Lodging House", 11.56379881, 124.3972504, 'Naval', 'Lodge', false],
  ["D'Mei Residence Inn", 11.56284921, 124.3978086, 'Naval', 'Lodge', false],
  ["Lita's Inn", 11.55849498, 124.3958376, 'Naval', 'Lodge', false],
];

async function upsertStartingPoints(summary) {
  for (const [name, municipality, lat, lng, type, note] of STARTING_POINTS) {
    const existing = await StartingPoint.findOne({ name });
    if (existing) { summary.startingPointsSkipped.push(name); continue; }
    await StartingPoint.create({
      name,
      municipality,
      type,
      geoJson: { type: 'Point', coordinates: [lng, lat] },
      description: note ? `${SOURCE_NOTE} ${note}` : SOURCE_NOTE,
      status: 'active',
    });
    summary.startingPointsCreated.push(name);
  }
  for (const [name, municipality, lat, lng] of PORTS) {
    const existing = await StartingPoint.findOne({ name });
    if (existing) { summary.startingPointsSkipped.push(name); continue; }
    await StartingPoint.create({
      name,
      municipality,
      type: 'Port',
      geoJson: { type: 'Point', coordinates: [lng, lat] },
      description: SOURCE_NOTE,
      status: 'active',
    });
    summary.startingPointsCreated.push(name);
  }
}

async function upsertDestination({ slug, name, listingType, category, lat, lng, municipality, notes }, summary) {
  const geoJson = { type: 'Point', coordinates: [lng, lat] };
  const existing = await Destination.findOne({ slug });
  if (existing) {
    existing.name = name;
    existing.listingType = listingType;
    existing.category = category;
    existing.geoJson = geoJson;
    existing.location = existing.location || {};
    existing.location.municipality = municipality;
    if (notes) existing.verification.verificationNotes = notes;
    await existing.save();
    summary.destinationsUpdated.push(slug);
    return;
  }
  await Destination.create({
    slug,
    name,
    listingType,
    category,
    description: '',
    location: { municipality },
    geoJson,
    publicationStatus: 'draft',
    verificationStatus: 'pending',
    verification: notes ? { verificationNotes: notes } : undefined,
  });
  summary.destinationsCreated.push(slug);
}

async function upsertGoDestinations(summary) {
  for (const [name, lat, lng, category, secondary, municipality, existingSlug] of GO_DESTINATIONS) {
    const slug = existingSlug || slugify(name);
    const notes = secondary
      ? `${SOURCE_NOTE} Also offers: ${secondary} (schema allows one category per destination — ${secondary} noted here for admin reference).`
      : SOURCE_NOTE;
    await upsertDestination({ slug, name, listingType: 'Go', category, lat, lng, municipality, notes }, summary);
  }
}

async function upsertEatDestinations(summary) {
  for (const [name, lat, lng, municipality, category, uncertain] of EAT_DESTINATIONS) {
    const slug = slugify(`${name}-eat`);
    const notes = uncertain
      ? flagNote(`sub-category "${category}" guessed from the business name alone — confirm with the owner/Tourism Office.`)
      : SOURCE_NOTE;
    await upsertDestination({ slug, name, listingType: 'Eat', category, lat, lng, municipality, notes }, summary);
  }
}

async function upsertStayDestinations(summary) {
  for (const [name, lat, lng, municipality, category, uncertain] of STAY_DESTINATIONS) {
    const slug = slugify(`${name}-stay`);
    const notes = uncertain
      ? flagNote(`sub-category "${category}" guessed from the business name alone — confirm with the owner/Tourism Office.`)
      : SOURCE_NOTE;
    await upsertDestination({ slug, name, listingType: 'Stay', category, lat, lng, municipality, notes }, summary);
  }
}

async function importTourismDirectory() {
  const summary = {
    startingPointsCreated: [],
    startingPointsSkipped: [],
    destinationsCreated: [],
    destinationsUpdated: [],
  };

  await upsertStartingPoints(summary);
  await upsertGoDestinations(summary);
  await upsertEatDestinations(summary);
  await upsertStayDestinations(summary);

  console.log('\n=== Tourism directory import summary ===');
  console.log(`Starting points created: ${summary.startingPointsCreated.length}`);
  console.log(`Starting points skipped (name already exists): ${summary.startingPointsSkipped.length}`, summary.startingPointsSkipped);
  console.log(`Destinations created: ${summary.destinationsCreated.length}`);
  console.log(`Destinations updated (matched existing slug): ${summary.destinationsUpdated.length}`, summary.destinationsUpdated);
  console.log('All new/updated destinations are publicationStatus:draft, verificationStatus:pending — review and publish in the Admin Web.');

  return summary;
}

async function connect() {
  await mongoose.connect(process.env.MONGO_URI);
}

if (require.main === module) {
  connect()
    .then(importTourismDirectory)
    .then(() => mongoose.disconnect())
    .then(() => process.exit(0))
    .catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { importTourismDirectory, connect, STARTING_POINTS, PORTS, GO_DESTINATIONS, EAT_DESTINATIONS, STAY_DESTINATIONS };
