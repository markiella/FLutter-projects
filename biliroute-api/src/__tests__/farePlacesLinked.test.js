const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const FareRule = require('../models/FareRule');
const { loadPlaces, pickRule, resolve, findDuplicates } = require('../services/farePlaces.service');

const at = (lng, lat) => ({ type: 'Point', coordinates: [lng, lat] });
const ruleTo = (dest, amount) => FareRule.create({
  from: { kind: 'town', name: 'Kawayan' },
  to: { kind: 'destination', refId: dest._id, name: dest.name },
  mode: 'Habal-habal', farePerHead: amount,
});

describe('destinations are one place for fares only when linked (relatedListingIds), never by name', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('two UNLINKED destinations with the same name do not share a fare rule', async () => {
    const north = await createDestination({ name: 'Blue Lagoon', listingType: 'Go', geoJson: at(124.40, 11.70) });
    const south = await createDestination({ name: 'Blue Lagoon', listingType: 'Go', geoJson: at(124.50, 11.40) });
    const rule = await ruleTo(north, 50);
    const places = await loadPlaces();
    const rules = await FareRule.find({}).lean();

    // The route to the north one is priced by its rule; the route to the south one is not.
    expect(pickRule(places, rules, 'Kawayan', 'Blue Lagoon', 'Habal-habal', { destinationId: north._id })?._id).toEqual(rule._id);
    expect(pickRule(places, rules, 'Kawayan', 'Blue Lagoon', 'Habal-habal', { destinationId: south._id })).toBeNull();
    // Without knowing which route, the shared name matches neither (no fare is borrowed).
    expect(pickRule(places, rules, 'Kawayan', 'Blue Lagoon', 'Habal-habal')).toBeNull();
    expect(resolve(places, 'Blue Lagoon').ambiguous).toBe(true);
    // A rule for the south one is not a duplicate of the north one.
    expect(findDuplicates(places, rules, { from: rule.from, to: { kind: 'destination', refId: south._id, name: south.name }, mode: 'Habal-habal' })).toEqual([]);
  });

  test('LINKED listings of one place (Go / Eat / Stay) share it', async () => {
    const go = await createDestination({ name: "Mondelo's Nature Park", listingType: 'Go', geoJson: at(124.4, 11.6) });
    const eat = await createDestination({ name: "Mondelo's Nature Park", listingType: 'Eat', category: 'Restaurant', geoJson: at(124.4, 11.6) });
    const stay = await createDestination({ name: "Mondelo's Nature Park", listingType: 'Stay', category: 'Lodge', geoJson: at(124.4, 11.6) });
    await Destination.updateOne({ _id: go._id }, { relatedListingIds: [eat._id, stay._id] });
    await Destination.updateOne({ _id: eat._id }, { relatedListingIds: [go._id, stay._id] });
    await Destination.updateOne({ _id: stay._id }, { relatedListingIds: [go._id, eat._id] });
    const rule = await ruleTo(eat, 50); // set on the Eat listing

    const places = await loadPlaces();
    const rules = await FareRule.find({}).lean();
    for (const d of [go, eat, stay]) {
      expect(pickRule(places, rules, 'Kawayan', "Mondelo's Nature Park", 'Habal-habal', { destinationId: d._id })?._id).toEqual(rule._id);
    }
    expect(resolve(places, "Mondelo's Nature Park").ambiguous).toBeUndefined(); // one place, not ambiguous
    // A second rule on the Stay listing duplicates it.
    expect(findDuplicates(places, rules, { from: rule.from, to: { kind: 'destination', refId: stay._id, name: stay.name }, mode: 'Habal-habal' })).toHaveLength(1);
  });
});
