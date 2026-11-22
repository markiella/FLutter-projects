const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const StartingPoint = require('../models/StartingPoint');

const app = buildApp();

// Real pins (GeoJSON [lng, lat]) and route shapes from the live data.
const PIN = {
  busVanTerminal: [124.39148, 11.560735], // Naval
  navalPort: [124.391643, 11.560345],
  kawayanPort: [124.359178, 11.681867],
  maripipiPort: [124.349695, 11.777354],
  maripipiPort2: [124.30197, 11.774055],
  higatanganMabini: [124.27454024315719, 11.565208949188584],
  agta: [124.3615437, 11.63892188],
  higatangan: [124.2756191, 11.5638247],
  sambawan: [124.2643267, 11.7665869],
};
const point = (coordinates) => ({ type: 'Point', coordinates });
const step = (sequence, fromName, toName, transportMode, durationMinutes, farePHP = 0) => ({ sequence, fromName, toName, transportMode, durationMinutes, farePHP });
let n = 0;
const route = (originName, dest, steps, minutes) => Route.create({
  routeId: `r-${++n}`, label: 'Recommended', originName, destinationId: dest._id, destinationName: dest.name,
  totalFarePHP: 0, totalDurationMinutes: minutes, numberOfTransfers: steps.length - 1,
  routeType: steps.some((s) => /boat/i.test(s.transportMode)) ? 'Land + Sea' : 'Land',
  hasSeaTravel: steps.some((s) => /boat/i.test(s.transportMode)), steps,
});
const ask = (dest, query = '') => request(app).get(`/api/v1/destinations/${dest._id}/sea-crossing${query}`);
const at = ([lng, lat]) => `?lat=${lat}&lng=${lng}`;

describe('sea crossing: a boat only between two different islands', () => {
  let agta; let higatangan; let sambawan; let maripipiPort;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    await StartingPoint.create({ name: 'Bus/Van Terminal', municipality: 'Naval', type: 'Main Terminal', island: 'Biliran Mainland', geoJson: point(PIN.busVanTerminal) });
    await StartingPoint.create({ name: 'Naval Port', municipality: 'Naval', type: 'Port', island: 'Biliran Mainland', geoJson: point(PIN.navalPort) });
    await StartingPoint.create({ name: 'Kawayan Port', municipality: 'Kawayan', type: 'Port', island: 'Biliran Mainland', geoJson: point(PIN.kawayanPort) });
    maripipiPort = await StartingPoint.create({ name: 'Maripipi Port', municipality: 'Maripipi', type: 'Port', island: 'Maripipi', geoJson: point(PIN.maripipiPort) });
    await StartingPoint.create({ name: 'Maripipi Port 2 (Sambawan)', municipality: 'Maripipi', type: 'Port', island: 'Maripipi', geoJson: point(PIN.maripipiPort2) });
    // Higatangan's ports are inactive in the live data.
    await StartingPoint.create({ name: 'Higatangan Port (Mabini)', municipality: 'Naval', type: 'Port', island: 'Higatangan', status: 'inactive', geoJson: point(PIN.higatanganMabini) });

    agta = await createDestination({ name: 'Agta Beach Resort', category: 'Beach', location: { municipality: 'Almeria' }, island: 'Biliran Mainland', geoJson: point(PIN.agta) });
    higatangan = await createDestination({ name: 'Higatangan Island', location: { municipality: 'Naval' }, island: 'Higatangan', geoJson: point(PIN.higatangan) });
    sambawan = await createDestination({ name: 'Sambawan Island', location: { municipality: 'Maripipi' }, island: 'Sambawan', geoJson: point(PIN.sambawan) });

    // Agta: land routes from mainland towns, plus the boat routes that start on Maripipi (the cause of the old bug).
    await route('Naval', agta, [step(1, 'Naval', 'Almeria', 'Multicab', 9), step(2, 'Almeria', agta.name, 'Habal-habal', 4)], 13);
    await route('Maripipi Port', agta, [step(1, 'Maripipi Port', 'Kawayan Port', 'Boat', 20, 50), step(2, 'Kawayan Port', 'Almeria', 'Multicab', 10), step(3, 'Almeria', agta.name, 'Habal-habal', 4)], 34);
    await route('Naval', higatangan, [step(1, 'Naval Port', 'Higatangan Port (Mabini)', 'Boat', 40, 200)], 40);
    await route('Kawayan', sambawan, [step(1, 'Kawayan Port', sambawan.name, 'Boat Charter', 45, 2000)], 45);
    await route('Maripipi Port 2 (Sambawan)', sambawan, [step(1, 'Maripipi Port 2 (Sambawan)', sambawan.name, 'Boat Charter', 20, 1500)], 20);
  });
  afterEach(async () => { await db.clear(); });

  test('Agta Beach Resort from Naval: no boat, although some Agta routes start with a boat from Maripipi', async () => {
    const res = await ask(agta, at(PIN.busVanTerminal));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ needsBoat: false, requiresSeaCrossing: false, touristIsland: 'Biliran Mainland', destinationIsland: 'Biliran Mainland', legs: [] });
  });

  test('Agta Beach Resort from Maripipi Port: boat, with the leg from the route that starts on Maripipi', async () => {
    const res = await ask(agta, at(PIN.maripipiPort));
    expect(res.body.data).toMatchObject({ needsBoat: true, touristIsland: 'Maripipi', portName: 'Maripipi Port' });
    expect(res.body.data.legs.map((l) => `${l.fromName}>${l.toName}`)).toEqual(['Maripipi Port>Kawayan Port']);
  });

  test('the same answer when the origin is a starting point instead of a position', async () => {
    const res = await ask(agta, `?startingPointId=${maripipiPort._id}`);
    expect(res.body.data).toMatchObject({ needsBoat: true, touristIsland: 'Maripipi' });
  });

  test('Higatangan Island from Naval: boat from Naval Port; the town-name origin "Naval" counts as the mainland', async () => {
    const res = await ask(higatangan, at(PIN.busVanTerminal));
    expect(res.body.data).toMatchObject({ needsBoat: true, touristIsland: 'Biliran Mainland', destinationIsland: 'Higatangan', portName: 'Naval Port' });
    expect(res.body.data.legs.map((l) => `${l.fromName}>${l.toName}`)).toEqual(['Naval Port>Higatangan Port (Mabini)']);
  });

  test('Sambawan Island from Maripipi: boat from Port 2, not the Kawayan charter (that one starts on the mainland)', async () => {
    const res = await ask(sambawan, at(PIN.maripipiPort));
    expect(res.body.data).toMatchObject({ needsBoat: true, touristIsland: 'Maripipi', destinationIsland: 'Sambawan', portName: 'Maripipi Port 2 (Sambawan)' });
  });

  test('a tourist standing on Higatangan is on Higatangan, although its ports are inactive', async () => {
    const res = await ask(agta, at(PIN.higatangan));
    expect(res.body.data).toMatchObject({ needsBoat: true, touristIsland: 'Higatangan' });
  });

  test('no GPS (no position, no starting point): the island is never guessed; only the destination decides', async () => {
    expect((await ask(agta)).body.data).toMatchObject({ needsBoat: false, touristIsland: null });
    const toIsland = (await ask(higatangan)).body.data;
    expect(toIsland).toMatchObject({ needsBoat: true, touristIsland: null, portName: 'Naval Port' });
    expect((await ask(agta, '?lat=&lng=')).body.data.touristIsland).toBeNull();
  });

  test('a destination with no island set falls back to its coordinates', async () => {
    const unset = await createDestination({ name: 'Unset', location: { municipality: 'Naval' }, geoJson: point(PIN.higatangan) });
    const res = await ask(unset, at(PIN.busVanTerminal));
    expect(res.body.data).toMatchObject({ destinationIsland: 'Higatangan', needsBoat: true });
  });

  test('an unknown destination is a 404', async () => {
    const res = await request(app).get('/api/v1/destinations/64b000000000000000000000/sea-crossing');
    expect(res.status).toBe(404);
  });
});
