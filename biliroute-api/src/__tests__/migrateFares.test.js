const fs = require('fs');
const os = require('os');
const path = require('path');

// The backup this test makes is a temporary file, never the real one in backups/.
process.env.FARES_BACKUP = path.join(os.tmpdir(), `fares-before.test-${process.pid}.json`);

const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const FareRule = require('../models/FareRule');
const StartingPoint = require('../models/StartingPoint');
const { loadPlaces, resolve, ruleCovers } = require('../services/farePlaces.service');
const { plan, apply, undo, FILE } = require('../scripts/migrateFares');

const point = (coordinates) => ({ type: 'Point', coordinates });
const step = (sequence, fromName, toName, transportMode, farePHP, fareSource = 'Biliran Tourism Office', fareType = 'per_person') =>
  ({ sequence, fromName, toName, transportMode, farePHP, fareSource, fareType, durationMinutes: 10 });
let n = 0;
const route = (dest, steps) => Route.create({
  routeId: `r-${++n}`, label: 'Recommended', originName: steps[0].fromName, destinationId: dest._id, destinationName: dest.name,
  totalFarePHP: steps.reduce((s, x) => s + x.farePHP, 0), totalDurationMinutes: 10 * steps.length,
  numberOfTransfers: steps.length - 1, routeType: 'Land', steps,
});

describe('fare places', () => {
  let places;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    await StartingPoint.create({ name: 'Bus/Van Terminal', municipality: 'Naval', type: 'Main Terminal', geoJson: point([124.39, 11.56]) });
    await StartingPoint.create({ name: 'Kawayan Terminal', municipality: 'Kawayan', type: 'Main Terminal', geoJson: point([124.35, 11.67]) });
    await StartingPoint.create({ name: 'Naval', municipality: 'Naval', status: 'inactive' }); // old town anchor
    await StartingPoint.create({ name: 'Kawayan Port', municipality: 'Kawayan', type: 'Port', geoJson: point([124.35, 11.68]) });
    places = await loadPlaces();
  });
  afterEach(async () => { await db.clear(); });

  test('a town name is the town, even where an old anchor starting point has that name', () => {
    expect(resolve(places, 'Naval')).toMatchObject({ kind: 'town', key: 'town:naval' });
  });

  test('a main terminal is its town, also with the network\'s "(Town)" suffix', () => {
    expect(resolve(places, 'Bus/Van Terminal').key).toBe('town:naval');
    expect(resolve(places, 'Bus/Van Terminal (Naval)').key).toBe('town:naval');
    expect(resolve(places, 'Kawayan Port').key).toMatch(/^sp:/); // a port is not the town
  });

  test('a rule covers its ride by town or terminal, any mode of a "Bus / Van / Multicab" ride, and reverse only when allowed', () => {
    const rule = { from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', appliesReverse: false };
    expect(ruleCovers(places, rule, 'Naval', 'Kawayan', 'Multicab')).toBe('forward');
    expect(ruleCovers(places, rule, 'Bus/Van Terminal (Naval)', 'Kawayan Terminal', 'Bus / Van / Multicab')).toBe('forward');
    expect(ruleCovers(places, rule, 'Naval', 'Kawayan', 'Van')).toBe(false);
    expect(ruleCovers(places, rule, 'Kawayan', 'Naval', 'Multicab')).toBe(false);
    expect(ruleCovers(places, { ...rule, appliesReverse: true }, 'Kawayan', 'Naval', 'Multicab')).toBe('reverse');
    expect(ruleCovers(places, rule, 'Naval', 'Kawayan Port', 'Multicab')).toBe(false);
  });
});

describe('migrateFares', () => {
  let dest;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
    await StartingPoint.create({ name: 'Kawayan Port', municipality: 'Kawayan', type: 'Port', geoJson: point([124.35, 11.68]) });
    await StartingPoint.create({ name: 'Maripipi Port', municipality: 'Maripipi', type: 'Port', geoJson: point([124.34, 11.77]) });
    dest = await createDestination({ name: 'Agta Beach Resort' });
    await route(dest, [step(1, 'Maripipi Port', 'Kawayan Port', 'Boat', 50), step(2, 'Kawayan Port', 'Agta Beach Resort', 'Habal-habal', 0, 'PLACEHOLDER — fare to be confirmed by admin')]);
    await route(dest, [step(1, 'Maripipi Port', 'Kawayan Port', 'Boat', 55)]);
    await route(dest, [step(1, 'Maripipi Port', 'Kawayan Port', 'Boat', 50)]);
    await route(dest, [step(1, 'Kawayan Port', 'Agta Beach Resort', 'Boat Charter', 2000, 'Estimated — not yet confirmed', 'per_charter')]);
    await route(dest, [step(1, 'Kawayan Port', 'Old Name Falls', 'Habal-habal', 50)]);
  });
  afterEach(async () => {
    await db.clear();
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
  });

  test('the dry run proposes one rule per from → to · mode from real stored fares only, and changes nothing', async () => {
    const { candidates } = await plan({ withComposed: false });
    const boat = candidates.find((c) => c.rule.mode === 'Boat');
    expect(boat.rule).toMatchObject({ farePerHead: 50, kind: 'official' });
    expect(boat.conflict).toBe(true); // ₱50 × 2, ₱55 × 1 → the most common
    expect(boat.storedSteps).toBe(3);
    const charter = candidates.find((c) => c.rule.mode === 'Boat Charter');
    expect(charter.rule).toMatchObject({ farePerHead: null, farePerTrip: 2000, kind: 'estimate', negotiable: true });
    expect(candidates.find((c) => c.rule.to.name === 'Old Name Falls').unresolved).toEqual(['Old Name Falls']);
    expect(candidates.some((c) => c.rule.mode === 'Habal-habal' && c.rule.to.name === 'Agta Beach Resort')).toBe(false); // placeholder
    expect(await FareRule.countDocuments()).toBe(0);
  });

  test('--apply creates the rules (not unknown places), leaves the steps alone; --undo removes only unedited rules', async () => {
    const before = await Route.find().lean();
    const r = await apply();
    expect(r.created).toBe(2);
    expect(await FareRule.countDocuments()).toBe(2);
    expect(JSON.stringify(await Route.find().lean())).toBe(JSON.stringify(before));
    await expect(apply()).rejects.toThrow(/already exists/);

    const edited = await FareRule.findOne({ mode: 'Boat' });
    edited.farePerHead = 60;
    await new Promise((res) => setTimeout(res, 5));
    await edited.save();
    const u = await undo();
    expect(u.removed).toBe(1);
    expect(u.keptBecauseEdited).toHaveLength(1);
    expect(await FareRule.countDocuments()).toBe(1);
  });
});
