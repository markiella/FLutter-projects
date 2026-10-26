const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const StartingPoint = require('../models/StartingPoint');
const SeaLane = require('../models/SeaLane');
const Route = require('../models/Route');
const NetworkLeg = require('../models/NetworkLeg');
const NetworkSettings = require('../models/NetworkSettings');
const AlgorithmParameters = require('../models/AlgorithmParameters');
const { readKitFiles, importNetwork } = require('../services/networkImport.service');
const { resetGraphCache, legsForSwitch } = require('../services/networkGraph.service');
const { composeRoutes, preferComposed } = require('../services/routeComposer.service');
const { buildNetworkPayload } = require('../services/networkExport.service');
const { run: migrateSeaLegs } = require('../scripts/phase4SeaLegs');
const { retire, undo } = require('../scripts/retireStoredSeaRoutes');

const app = buildApp();
const kit = readKitFiles();
const TRAVEL = { weekday: 'Tuesday', month: 6, time: null };

const PORTS = {
  'Maripipi Port': [124.349695, 11.777354],
  'Maripipi Port 2 (Sambawan)': [124.32799694183971, 11.762252036788437],
  'Kawayan Port': [124.359178, 11.681867],
};
const LANE = [[124.349958, 11.777244], [124.352, 11.75], [124.356, 11.72], [124.359523, 11.684335]];

async function setSwitch(on) {
  await AlgorithmParameters.updateOne({ key: 'default' }, { $set: { composeSeaTrips: on } }, { upsert: true });
  resetGraphCache();
}

async function storedBoatRoute(destination) {
  return Route.create({
    routeId: `stored-${destination.name}`,
    label: 'Recommended',
    originName: 'Maripipi Port',
    destinationId: destination._id,
    destinationName: destination.name,
    totalFarePHP: 50,
    totalDurationMinutes: 34,
    numberOfTransfers: 1,
    routeType: 'Land + Sea',
    hasSeaTravel: true,
    steps: [
      { sequence: 1, fromName: 'Maripipi Port', toName: 'Kawayan Port', transportMode: 'Boat', farePHP: 50, durationMinutes: 20, fareIsNegotiable: true },
      { sequence: 2, fromName: 'Kawayan Port', toName: destination.name, transportMode: 'Multicab', farePHP: 0, durationMinutes: 14 },
    ],
  });
}

const compose = async (destination) => {
  const origin = await StartingPoint.findOne({ name: 'Maripipi Port' }).lean();
  return composeRoutes({ origin, destination: destination.toObject ? destination.toObject() : destination, travel: TRAVEL });
};

describe('Phase 4: boat trips composed from the network, behind a switch that is off by default', () => {
  let agta;
  let adminToken;

  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    resetGraphCache();
    adminToken = tokenFor(await createUser({ role: 'admin' }));
    await importNetwork({ points: kit.points, legs: kit.legs });
    for (const [name, coordinates] of Object.entries(PORTS)) {
      await StartingPoint.create({ name, municipality: name.startsWith('Kawayan') ? 'Kawayan' : 'Maripipi', type: 'Port', geoJson: { type: 'Point', coordinates } });
    }
    const agtaPin = kit.points.features.find((f) => f.properties.name === 'Agta Beach Resort' && f.properties.kind === 'destination');
    agta = await createDestination({ name: 'Agta Beach Resort', geoJson: { type: 'Point', coordinates: agtaPin.geometry.coordinates } });
    await SeaLane.create({ fromName: 'Maripipi Port', toName: 'Kawayan Port', coordinates: LANE });
    await storedBoatRoute(agta);
  });
  afterEach(async () => { await db.clear(); });

  test('the migration adds the current crossings tagged "add", retires the kit ones, and is safe to run again', async () => {
    const first = await migrateSeaLegs();
    expect(first.added.some((a) => a.startsWith('B05 Maripipi Port → Kawayan Port'))).toBe(true);
    expect(first.added.some((a) => a.startsWith('S23 Maripipi Port → Maripipi Port 2'))).toBe(true);
    const b05 = await NetworkLeg.findOne({ legId: 'B05' }).lean();
    expect(b05).toMatchObject({ kind: 'sea', phase4: 'add', bidirectional: false, fare: { amount: 50, negotiable: true }, travelTime: { minMin: 20, maxMin: 20 } });
    expect(b05.geometry.coordinates).toEqual(LANE);
    expect((await NetworkLeg.find({ phase4: 'retire' }).lean()).map((l) => l.legId).sort()).toEqual(['B01', 'B03', 'B04']);

    const count = await NetworkLeg.countDocuments();
    const second = await migrateSeaLegs();
    expect(second.added).toEqual([]);
    expect(await NetworkLeg.countDocuments()).toBe(count);
  });

  test('switch OFF: the network is exactly the pre-Phase 4 one and stored boat routes keep answering', async () => {
    const before = await compose(agta);
    await migrateSeaLegs();
    resetGraphCache();
    const after = await compose(agta);
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    expect(preferComposed(after, 1)).toBe(false); // a boat trip with a stored route: the stored route answers
  });

  test('switch ON: the trip uses the traced crossing at the current fare, and is preferred over the stored route', async () => {
    await migrateSeaLegs();
    await setSwitch(true);
    const routes = await compose(agta);
    expect(routes.length).toBeGreaterThan(0);
    const boat = routes[0].steps.find((s) => s.transportMode === 'Boat');
    expect(boat).toMatchObject({ fromName: 'Maripipi Port', toName: 'Kawayan Port', farePHP: 50, fareIsNegotiable: true, durationMinutes: 20, legIds: ['B05'] });
    expect(boat.customPolyline.coordinates[1]).toEqual(LANE[1]); // the admin's traced lane, not the kit's
    expect(preferComposed(routes, 1)).toBe(true);
    expect(JSON.stringify(routes[0])).not.toContain('composeSeaTrips'); // the switch marker is never sent

    await setSwitch(false);
    expect(preferComposed(await compose(agta), 1)).toBe(false); // switching off restores the old behaviour
  });

  test('legsForSwitch and the app download follow the switch', async () => {
    const legs = [{ legId: 'A', phase4: 'add' }, { legId: 'R', phase4: 'retire' }, { legId: 'N', phase4: null }];
    expect(legsForSwitch(legs, false).map((l) => l.legId)).toEqual(['R', 'N']);
    expect(legsForSwitch(legs, true).map((l) => l.legId)).toEqual(['A', 'N']);

    await migrateSeaLegs();
    const ids = async () => (await buildNetworkPayload()).legs.features.map((f) => f.properties.legId ?? f.properties.id);
    const off = await ids();
    expect(off).toEqual(expect.arrayContaining(['B03']));
    expect(off).not.toEqual(expect.arrayContaining(['B05']));
    await setSwitch(true);
    const on = await ids();
    expect(on).toEqual(expect.arrayContaining(['B05', 'S23']));
    expect(on).not.toContain('B03');
  });

  test('the admin switch: only true/false, and changing it makes phones download the network again', async () => {
    const patch = (body) => request(app).patch('/api/v1/admin/algorithm-parameters').set('Authorization', `Bearer ${adminToken}`).send(body);
    expect((await patch({ composeSeaTrips: 'yes' })).status).toBe(400);
    const v1 = await NetworkSettings.current();
    const on = await patch({ composeSeaTrips: true });
    expect(on.status).toBe(200);
    expect(on.body.data.composeSeaTrips).toBe(true);
    expect(await NetworkSettings.current()).toBe(v1 + 1);
    await patch({ composeSeaTrips: true }); // no change, no new version
    expect(await NetworkSettings.current()).toBe(v1 + 1);
  });

  test('retiring stored boat routes needs the switch on, only tags them, and --undo brings them back', async () => {
    await migrateSeaLegs();
    await expect(retire({ apply: true })).rejects.toThrow(/OFF/);

    await setSwitch(true);
    const dry = await retire({ apply: false });
    expect(dry.switchedOff).toBe(1);
    expect(await Route.countDocuments({ isActive: true })).toBe(1); // dry run changes nothing

    await retire({ apply: true });
    const r = await Route.findOne({}).lean();
    expect(r).toMatchObject({ isActive: false, retiredBy: 'phase4' });
    expect(await Route.countDocuments()).toBe(1); // never deleted

    expect(await undo()).toEqual({ reactivated: 1 });
    expect(await Route.findOne({}).lean()).toMatchObject({ isActive: true, retiredBy: null });
  });
});
