const Route = require('../models/Route');
const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const NetworkLeg = require('../models/NetworkLeg');
const LegSchedule = require('../models/LegSchedule');
const TransportProvider = require('../models/TransportProvider');
const EmergencyContact = require('../models/EmergencyContact');
const TravelGateway = require('../models/TravelGateway');
const ContentPage = require('../models/ContentPage');
const FareRule = require('../models/FareRule');
const { validateNetwork } = require('./networkValidation.service');

/**
 * "Data health": the places where the system still holds a placeholder, a draft, or something incomplete that a tourist
 * would see. It reads the live records and lists what the Tourism Office has to fill in or correct, each with where to
 * fix it. Nothing here changes data.
 */

const SHOWN = 10; // how many examples each check lists
const FIXED_FARE_MODES = ['Bus', 'Van', 'Multicab', 'Jeepney', 'Boat', 'Ferry']; // a ₱0 fare on these is a placeholder
const LEGAL_PAGE_MIN_CHARACTERS = 400; // a published Privacy Policy or Terms shorter than this is a stub

function check({ id, severity, title, why, fix, items }) {
  return {
    id,
    severity,
    title,
    why,
    fix,
    status: items.length ? 'attention' : 'ok',
    count: items.length,
    items: items.slice(0, SHOWN),
    more: Math.max(0, items.length - SHOWN),
  };
}

async function dataHealth() {
  const checks = [];

  // 1. ₱0 fares on modes that have a fixed fare
  const zeroFares = await Route.aggregate([
    { $match: { isActive: true } },
    { $unwind: '$steps' },
    { $match: { 'steps.farePHP': 0, 'steps.transportMode': { $in: FIXED_FARE_MODES } } },
    { $group: { _id: { from: '$steps.fromName', to: '$steps.toName', mode: '$steps.transportMode' }, routes: { $sum: 1 } } },
    { $sort: { routes: -1 } },
  ]);
  checks.push(check({
    id: 'placeholder-fares',
    severity: 'high',
    title: 'Hops with a ₱0 fare on a fixed-fare mode',
    why: 'Tourists see "Fare varies" or "Free" for a bus, van, multicab, jeepney, boat or ferry hop, and the trip total is too low.',
    fix: { label: 'Routes', path: '/routes' },
    items: zeroFares.map((r) => `${r._id.from} → ${r._id.to} (${r._id.mode}) · ${r.routes} route${r.routes === 1 ? '' : 's'}`),
  }));

  // 2. Getting to Biliran guides still carrying the draft notice
  const guides = await TravelGateway.find({ isActive: true }).select('name tips summary').lean();
  checks.push(check({
    id: 'draft-guides',
    severity: 'high',
    title: 'Published Getting to Biliran guides marked as draft',
    why: 'Tourists read "Draft — check times, fares and terminals with the Tourism Office before publishing."',
    fix: { label: 'Support content → Getting to Biliran', path: '/support-content' },
    items: guides.filter((g) => (g.tips || []).some((t) => /^\s*draft/i.test(t)) || /^\s*draft/i.test(g.summary || '')).map((g) => g.name),
  }));

  // 3. Emergency numbers
  const noNumber = await EmergencyContact.find({ isActive: true, phone: '' }).select('name category').lean();
  checks.push(check({
    id: 'emergency-numbers',
    severity: 'high',
    title: 'Emergency contacts without a phone number',
    why: 'The Safety section shows "Number not yet provided" and no call button.',
    fix: { label: 'Support content → Emergency contacts', path: '/support-content' },
    items: noNumber.map((c) => `${c.name} (${c.category})`),
  }));

  // 4. Legal and contact pages
  const pages = await ContentPage.find({ isPublished: true }).select('slug title body meta').lean();
  const stubs = [];
  for (const p of pages) {
    if (['privacy', 'terms'].includes(p.slug) && (p.body || '').trim().length < LEGAL_PAGE_MIN_CHARACTERS) {
      stubs.push(`${p.title}: ${(p.body || '').trim().length} characters (a stub)`);
    }
    if (p.slug === 'contact' && !(p.meta && (p.meta.email || p.meta.phone))) stubs.push(`${p.title}: no email or phone`);
  }
  checks.push(check({
    id: 'legal-pages',
    severity: 'high',
    title: 'Privacy, Terms and Contact pages that are not filled in',
    why: 'The app collects accounts; its Privacy Policy and Terms must say what is done with the data.',
    fix: { label: 'Support content → Pages', path: '/support-content' },
    items: stubs,
  }));

  // 5. Test records among the providers
  const providers = await TransportProvider.find({ $or: [{ name: /\btest\b/i }, { notes: /\btest\b/i }] }).select('name type verificationStatus').lean();
  checks.push(check({
    id: 'test-records',
    severity: 'high',
    title: 'Transport providers that look like test records',
    why: 'A test provider listed as verified is shown to tourists as a real, verified operator.',
    fix: { label: 'Transport providers', path: '/providers' },
    items: providers.map((p) => `${p.name} (${p.type}, ${p.verificationStatus})`),
  }));

  // 6. Boat schedules not yet confirmed
  const schedules = await LegSchedule.find({ isActive: true, isProvisional: true }).select('fromName toName').lean();
  checks.push(check({
    id: 'provisional-schedules',
    severity: 'medium',
    title: 'Boat schedules not confirmed by the Tourism Office',
    why: 'Provisional departure times decide whether a sea leg is shown as open or closed.',
    fix: { label: 'Schedules', path: '/schedules' },
    items: schedules.map((s) => `${s.fromName} → ${s.toName}`),
  }));

  // 7. Legs of the road network drafted but not verified on the ground
  const review = await NetworkLeg.find({ isActive: true, needsReview: true }).select('legId fromName toName').lean();
  checks.push(check({
    id: 'legs-needing-review',
    severity: 'medium',
    title: 'Road-network legs waiting for field verification',
    why: 'The app shows "Path not yet verified" on these legs.',
    fix: { label: 'Road network', path: '/road-network' },
    items: review.map((l) => `${l.legId}: ${l.fromName} → ${l.toName}`),
  }));

  // 8 and 9. What the road-network validator finds
  try {
    const net = await validateNetwork();
    checks.push(check({
      id: 'network-warnings',
      severity: 'medium',
      title: 'Road-network warnings',
      why: 'Spurs that end short of their destination pin, or lead to a name that is not a published destination.',
      fix: { label: 'Road network', path: '/road-network' },
      items: [...net.errors, ...net.warnings].map((w) => `${w.legId ? `${w.legId}: ` : ''}${w.message}`),
    }));
    checks.push(check({
      id: 'unreachable-destinations',
      severity: 'medium',
      title: 'Published destinations the road logic cannot reach',
      why: 'No route can be drawn to these on the Map tab or offline; they need a spur (or a sea leg for islands).',
      fix: { label: 'Road network', path: '/road-network' },
      items: (net.uncoveredDestinations || []).map((d) => `${d.name} (${Math.round(d.distanceToRoadM)} m from the road)`),
    }));
  } catch (err) {
    checks.push(check({
      id: 'network-warnings',
      severity: 'medium',
      title: 'Road-network check could not run',
      why: String(err && err.message),
      fix: { label: 'Road network', path: '/road-network' },
      items: ['The check failed'],
    }));
  }

  // 10. Published destinations with no photo
  const noPhoto = await Destination.find({ publicationStatus: 'published', $or: [{ gallery: { $size: 0 } }, { gallery: { $exists: false } }] }).select('name listingType').lean();
  checks.push(check({
    id: 'no-photos',
    severity: 'medium',
    title: 'Published destinations without a photo',
    why: 'The app shows its logo instead of a picture.',
    fix: { label: 'Destinations', path: '/destinations' },
    items: noPhoto.map((d) => `${d.name} (${d.listingType})`),
  }));

  // 11. Destinations still waiting to be published
  const unpublished = await Destination.find({ publicationStatus: { $ne: 'published' } }).select('name publicationStatus').lean();
  checks.push(check({
    id: 'unpublished-destinations',
    severity: 'low',
    title: 'Destinations not published yet',
    why: 'Tourists do not see these.',
    fix: { label: 'Destinations', path: '/destinations' },
    items: unpublished.map((d) => `${d.name} (${d.publicationStatus})`),
  }));

  // 12. Active starting points that cannot be matched
  const gaps = await StartingPoint.find({ status: 'active', $or: [{ geoJson: null }, { type: { $exists: false } }, { type: null }] }).select('name').lean();
  checks.push(check({
    id: 'starting-point-gaps',
    severity: 'low',
    title: 'Active starting points without a position or a type',
    why: 'Without a position they can never be suggested; without a type the app cannot show the right icon.',
    fix: { label: 'Starting points', path: '/starting-points' },
    items: gaps.map((s) => s.name),
  }));

  // 13. Records with no island: the app works it out from the coordinates, but the admin should confirm it
  const noIsland = { $or: [{ island: { $exists: false } }, { island: null }, { island: '' }] };
  const [islandlessDestinations, islandlessPoints] = await Promise.all([
    Destination.find({ publicationStatus: 'published', ...noIsland }).select('name').lean(),
    StartingPoint.find({ status: 'active', ...noIsland }).select('name').lean(),
  ]);
  checks.push(check({
    id: 'no-island',
    severity: 'medium',
    title: 'Destinations and starting points with no island',
    why: 'A boat is suggested only between two islands; without one the island is guessed from the map position.',
    fix: { label: 'Destinations', path: '/destinations' },
    items: [
      ...islandlessDestinations.map((d) => `${d.name} (destination)`),
      ...islandlessPoints.map((s) => `${s.name} (starting point)`),
    ],
  }));

  // 14. Fare rules imported with conflicting stored amounts: the proposed amount must be checked
  const toVerify = await FareRule.find({ source: /verify/i }).select('from.name to.name mode farePerHead farePerTrip').lean();
  checks.push(check({
    id: 'fare-rules-to-verify',
    severity: 'medium',
    title: 'Fare rules to verify',
    why: 'The stored routes had different amounts for the same ride; the most common one was kept and tourists see it.',
    fix: { label: 'Fares', path: '/fares' },
    items: toVerify.map((r) => `${r.from.name} → ${r.to.name} · ${r.mode} · ₱${(r.farePerHead ?? r.farePerTrip ?? 0).toFixed(2)}`),
  }));

  const attention = checks.filter((c) => c.status === 'attention');
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      checks: checks.length,
      needAttention: attention.length,
      ok: checks.length - attention.length,
      high: attention.filter((c) => c.severity === 'high').length,
      medium: attention.filter((c) => c.severity === 'medium').length,
      low: attention.filter((c) => c.severity === 'low').length,
    },
    checks,
  };
}

module.exports = { dataHealth };
