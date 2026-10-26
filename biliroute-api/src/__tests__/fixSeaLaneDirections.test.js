const db = require('./helpers/db');
const SeaLane = require('../models/SeaLane');
const StartingPoint = require('../models/StartingPoint');
const Route = require('../models/Route');
const { createDestination } = require('./helpers/factories');
const { findBackwards, fix } = require('../scripts/fixSeaLaneDirections');

const A = [124.35, 11.777]; // Maripipi Port
const B = [124.359, 11.684]; // Kawayan Port
const LINE_A_TO_B = [A, [124.353, 11.74], B];

describe('Sea lanes saved backwards are turned round, like the admin would', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    await StartingPoint.create({ name: 'Maripipi Port', municipality: 'Maripipi', type: 'Port', geoJson: { type: 'Point', coordinates: A } });
    await StartingPoint.create({ name: 'Kawayan Port', municipality: 'Kawayan', type: 'Port', geoJson: { type: 'Point', coordinates: B } });
    const dest = await createDestination({ name: 'Somewhere' });
    await Route.create({
      routeId: 'r', label: 'Recommended', originName: 'Maripipi Port', destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 50, totalDurationMinutes: 30, numberOfTransfers: 1, routeType: 'Land + Sea', hasSeaTravel: true,
      steps: [{ sequence: 1, fromName: 'Maripipi Port', toName: 'Kawayan Port', transportMode: 'Boat', farePHP: 50, durationMinutes: 20 }],
    });
  });
  afterEach(async () => { await db.clear(); });

  test('a lane that starts at the "to" port is found; a correct one is left alone', async () => {
    await SeaLane.create({ fromName: 'Maripipi Port', toName: 'Kawayan Port', coordinates: [...LINE_A_TO_B].reverse() }); // backwards
    await SeaLane.create({ fromName: 'Kawayan Port', toName: 'Maripipi Port', coordinates: [...LINE_A_TO_B].reverse() }); // right
    const found = await findBackwards();
    expect(found.map((f) => `${f.lane.fromName}>${f.lane.toName}`)).toEqual(['Maripipi Port>Kawayan Port']);
  });

  test('dry run changes nothing; --apply reverses the lane and the line on every route step', async () => {
    await SeaLane.create({ fromName: 'Maripipi Port', toName: 'Kawayan Port', coordinates: [...LINE_A_TO_B].reverse() });
    expect((await fix({ apply: false })).applied).toBe(false);
    expect((await SeaLane.findOne({}).lean()).coordinates[0]).toEqual(B);

    const done = await fix({ apply: true });
    expect(done).toMatchObject({ applied: true, routeStepsUpdated: 1 });
    expect((await SeaLane.findOne({ fromName: 'Maripipi Port' }).lean()).coordinates).toEqual(LINE_A_TO_B);
    const step = (await Route.findOne({}).lean()).steps[0];
    expect(step.customPolyline.coordinates[0]).toEqual(A);
    expect(await findBackwards()).toEqual([]);
    require('fs').unlinkSync(done.backup);
  });
});
