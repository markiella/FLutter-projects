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
const { loadPlaces, resolve, pickRule, duplicates, norm } = require('./farePlaces.service');
const { isWalk } = require('./fare.service');
const { FARE_MODES } = require('../constants/fares');

/**
 * "Data health": the places where the system still holds a placeholder, a draft, or something incomplete that a tourist
 * would see. It reads the live records and lists what the Tourism Office has to fill in or correct, each with where to
 * fix it. Nothing here changes data.
 */

const SHOWN = 10; // how many examples each check lists
const LEGAL_PAGE_MIN_CHARACTERS = 400; // a published Privacy Policy or Terms shorter than this is a stub

/**
 * One check. An item is a line of text, or { text, action: { label, path } } for a line with its own button (e.g. "Add
 * fare" opening the Fares form prefilled).
 */
function check({ id, severity, title, why, fix, items, shown = SHOWN }) {
  return {
    id,
    severity,
    title,
    why,
    fix,
    status: items.length ? 'attention' : 'ok',
    count: items.length,
    items: items.slice(0, shown),
    more: Math.max(0, items.length - shown),
  };
}

/** Query string for the Fares form, prefilled with one end of a ride ("from"/"to"). */
function placeQuery(prefix, place) {
  if (!place || place.kind === 'name') return {};
  return { [`${prefix}Kind`]: place.kind, [`${prefix}Name`]: place.name, ...(place.refId ? { [`${prefix}Ref`]: String(place.refId) } : {}) };
}

async function dataHealth() {
  const checks = [];

  // 1. Rides on published routes that no FareRule prices: tourists see an estimate or "Fare not yet available"
  const [activeRoutes, fareRules, places] = await Promise.all([
    Route.find({ isActive: true }).select('routeId destinationId steps.fromName steps.toName steps.transportMode').lean(),
    FareRule.find({}).lean(),
    loadPlaces(),
  ]);
  const unpriced = new Map();
  for (const r of activeRoutes) {
    for (const st of r.steps || []) {
      const hint = { destinationId: r.destinationId };
      if (isWalk(st.transportMode) || pickRule(places, fareRules, st.fromName, st.toName, st.transportMode, hint)) continue;
      const from = resolve(places, st.fromName, hint);
      const to = resolve(places, st.toName, hint);
      const key = `${from.key}|${to.key}|${norm(st.transportMode)}`;
      const entry = unpriced.get(key) || { from, to, mode: st.transportMode, routes: new Set() };
      entry.routes.add(String(r.routeId || r._id));
      unpriced.set(key, entry);
    }
  }
  const unpricedRides = [...unpriced.values()].sort((x, y) => y.routes.size - x.routes.size || x.from.name.localeCompare(y.from.name));
  checks.push(check({
    id: 'rides-without-fare-rule',
    severity: 'high',
    title: 'Rides with no fare rule',
    why: 'No fare is set for these rides: tourists see an estimate (≈, from the road network) or "Fare not yet available", and the trip total is incomplete.',
    fix: { label: 'Fares', path: '/fares' },
    shown: 25,
    items: unpricedRides.map((e) => {
      // A combined network mode ("Bus / Van / Multicab") prefills its first mode that is on the Fares list.
      const mode = FARE_MODES.find((m) => String(e.mode).split('/').some((x) => norm(x) === norm(m))) || '';
      const query = new URLSearchParams({ add: '1', ...placeQuery('from', e.from), ...placeQuery('to', e.to), ...(mode ? { mode } : {}) });
      return {
        text: `${e.from.name} → ${e.to.name} · ${e.mode} · used by ${e.routes.size} route${e.routes.size === 1 ? '' : 's'}`,
        action: { label: 'Add fare', path: `/fares?${query}` },
      };
    }),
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
  const toVerify = await FareRule.find({ source: /verify/i }).select('_id from.name to.name mode farePerHead farePerTrip').lean();
  checks.push(check({
    id: 'fare-rules-to-verify',
    severity: 'medium',
    title: 'Fare rules to verify',
    why: 'The stored routes had different amounts for the same ride; the most common one was kept and tourists see it.',
    fix: { label: 'Fares', path: '/fares' },
    items: toVerify.map((r) => ({
      text: `${r.from.name} → ${r.to.name} · ${r.mode} · ₱${(r.farePerHead ?? r.farePerTrip ?? 0).toFixed(2)}`,
      action: { label: 'Edit', path: `/fares?edit=${r._id}` },
    })),
  }));

  // 15. Duplicate fare rules (B-47): two rules price the same ride in the same direction; the newer one is used
  const duplicatePairs = [];
  for (let i = 0; i < fareRules.length; i++) {
    for (let j = i + 1; j < fareRules.length; j++) {
      if (duplicates(places, fareRules[i], fareRules[j])) duplicatePairs.push([fareRules[i], fareRules[j]]);
    }
  }
  const newer = (x, y) => (new Date(x.updatedAt || 0) >= new Date(y.updatedAt || 0) ? [x, y] : [y, x]);
  checks.push(check({
    id: 'duplicate-fare-rules',
    severity: 'medium',
    title: 'Duplicate fare rules',
    why: 'Two rules set the fare of the same ride; tourists get the one edited last, so the other is misleading in the admin.',
    fix: { label: 'Fares', path: '/fares' },
    items: duplicatePairs.map(([x, y]) => {
      const [used, other] = newer(x, y);
      return {
        text: `${used.from.name} → ${used.to.name} · ${used.mode} (used) and ${other.from.name} → ${other.to.name} · ${other.mode}`,
        action: { label: 'Edit the unused one', path: `/fares?edit=${other._id}` },
      };
    }),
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
