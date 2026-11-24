const os = require('os');
const path = require('path');
const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const Route = require('../models/Route');

process.env.LISTINGS_BACKUP = path.join(os.tmpdir(), `listings-before-${process.pid}.json`);
const { baseName, plan, apply, undo } = require('../scripts/linkListings');

const at = (lng, lat) => ({ type: 'Point', coordinates: [lng, lat] });

describe('linkListings: one place under several types gets one name and links; routes follow; undo restores', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('type suffixes come off the name', () => {
    expect(baseName('Agta Beach Resort (Stay)')).toBe('Agta Beach Resort');
    expect(baseName("Mondelo's Nature Park Eatery")).toBe("Mondelo's Nature Park");
    expect(baseName("Mondelo's Nature Park Stay")).toBe("Mondelo's Nature Park");
    expect(baseName('Stay Inn')).toBe('Stay Inn'); // only a trailing suffix
  });

  test('groups only the same place (same spot, same base name, different types)', async () => {
    const go = await createDestination({ name: "Mondelo's Nature Park", listingType: 'Go', category: 'Highland Views', geoJson: at(124.4, 11.6) });
    const eat = await createDestination({ name: "Mondelo's Nature Park Eatery", listingType: 'Eat', category: 'Restaurant', geoJson: at(124.4, 11.6) });
    const stay = await createDestination({ name: "Mondelo's Nature Park Stay", listingType: 'Stay', category: 'Lodge', geoJson: at(124.40001, 11.60001) });
    await createDestination({ name: 'Naval Cafe', listingType: 'Eat', category: 'Cafe', geoJson: at(124.4, 11.6) }); // same spot, other name
    await createDestination({ name: "Mondelo's Nature Park Stay", listingType: 'Stay', category: 'Lodge', geoJson: at(124.5, 11.7) }); // far away
    await Route.create({
      routeId: 'R-eat', label: 'Recommended', originName: 'Naval', destinationId: eat._id, destinationName: eat.name,
      totalFarePHP: 0, totalDurationMinutes: 30, numberOfTransfers: 0, routeType: 'Land', isActive: true,
      steps: [
        { sequence: 1, fromName: 'Naval', toName: 'Kawayan', transportMode: 'Multicab', farePHP: 0, durationMinutes: 20 },
        { sequence: 2, fromName: 'Kawayan', toName: eat.name, transportMode: 'Habal-habal', farePHP: 0, durationMinutes: 10 },
      ],
    });

    const p = await plan();
    expect(p.groups).toHaveLength(1);
    expect(p.groups[0].name).toBe("Mondelo's Nature Park");
    expect(p.changes.map((c) => c.listingType)).toEqual(['Go', 'Eat', 'Stay']);

    await apply(p);
    const [g, e, s] = await Promise.all([go, eat, stay].map((d) => Destination.findById(d._id).lean()));
    expect([g.name, e.name, s.name]).toEqual(Array(3).fill("Mondelo's Nature Park"));
    expect(e.slug).toBe(eat.slug); // slugs are ids in links: unchanged
    expect(g.relatedListingIds.map(String).sort()).toEqual([String(eat._id), String(stay._id)].sort());
    expect(s.relatedListingIds.map(String).sort()).toEqual([String(go._id), String(eat._id)].sort());
    const route = await Route.findOne({ routeId: 'R-eat' }).lean();
    expect(route.destinationName).toBe("Mondelo's Nature Park");
    expect(route.steps.map((x) => x.toName)).toEqual(['Kawayan', "Mondelo's Nature Park"]);

    // Run again: nothing left to rename, links already there.
    const again = await plan();
    expect(again.changes.every((c) => c.oldName === c.newName && c.alreadyLinked)).toBe(true);

    await undo();
    const back = await Destination.findById(eat._id).lean();
    expect(back.name).toBe("Mondelo's Nature Park Eatery");
    expect(back.relatedListingIds).toEqual([]);
    const routeBack = await Route.findOne({ routeId: 'R-eat' }).lean();
    expect(routeBack.destinationName).toBe("Mondelo's Nature Park Eatery");
    expect(routeBack.steps[1].toName).toBe("Mondelo's Nature Park Eatery");
  });
});
