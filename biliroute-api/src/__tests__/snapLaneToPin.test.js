const fs = require('fs');
const db = require('./helpers/db');
const SeaLane = require('../models/SeaLane');
const StartingPoint = require('../models/StartingPoint');
const Route = require('../models/Route');
const { createDestination } = require('./helpers/factories');
const { snap, undo, BACKUP } = require('../scripts/snapLaneToPin');

const PIN = [124.30197, 11.774055]; // Ol-og, the Maripipi Port 2 (Sambawan) pin
const FAR_END = [124.26495, 11.76702]; // Sambawan Island
const LINE = [[124.30179, 11.77496], [124.29, 11.772], FAR_END]; // starts about 100 m off the pin

describe('Snapping a sea lane onto its port pin', () => {
  let savedBackup = null;
  beforeAll(async () => {
    await db.startStandalone();
    if (fs.existsSync(BACKUP)) savedBackup = fs.readFileSync(BACKUP); // the real backup must survive this test
  });
  afterAll(async () => {
    if (savedBackup) fs.writeFileSync(BACKUP, savedBackup); else if (fs.existsSync(BACKUP)) fs.unlinkSync(BACKUP);
    await db.stop();
  });
  beforeEach(async () => {
    if (fs.existsSync(BACKUP)) fs.unlinkSync(BACKUP);
    await StartingPoint.create({ name: 'Maripipi Port 2 (Sambawan)', municipality: 'Maripipi', type: 'Port', geoJson: { type: 'Point', coordinates: PIN } });
    await SeaLane.create({ fromName: 'Maripipi Port 2 (Sambawan)', toName: 'Sambawan Island', coordinates: LINE });
    await SeaLane.create({ fromName: 'Kawayan Port', toName: 'Sambawan Island', coordinates: [[124.359, 11.684], FAR_END] });
    const dest = await createDestination({ name: 'Sambawan Island' });
    await Route.create({
      routeId: 'r', label: 'Recommended', originName: 'Maripipi Port 2 (Sambawan)', destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 50, totalDurationMinutes: 30, numberOfTransfers: 1, routeType: 'Land + Sea', hasSeaTravel: true,
      steps: [{ sequence: 1, fromName: 'Maripipi Port 2 (Sambawan)', toName: 'Sambawan Island', transportMode: 'Boat', farePHP: 50, durationMinutes: 20 }],
    });
  });
  afterEach(async () => { await db.clear(); });

  test('dry run reports the gap and changes nothing', async () => {
    const r = await snap({ apply: false });
    expect(r.applied).toBe(false);
    expect(r.gapMetres).toBeGreaterThan(50);
    expect((await SeaLane.findOne({ fromName: 'Maripipi Port 2 (Sambawan)' }).lean()).coordinates[0]).toEqual(LINE[0]);
  });

  test('--apply puts the first point exactly on the pin, keeps the rest, and updates the route steps', async () => {
    const r = await snap({ apply: true });
    expect(r).toMatchObject({ applied: true, routeStepsUpdated: 1 });
    const lane = await SeaLane.findOne({ fromName: 'Maripipi Port 2 (Sambawan)' }).lean();
    expect(lane.coordinates[0]).toEqual(PIN);
    expect(lane.coordinates.slice(1)).toEqual(LINE.slice(1));
    expect((await Route.findOne({}).lean()).steps[0].customPolyline.coordinates[0]).toEqual(PIN);
  });

  test('other lanes are not touched, and running it twice does nothing more', async () => {
    await snap({ apply: true });
    expect((await SeaLane.findOne({ fromName: 'Kawayan Port' }).lean()).coordinates[0]).toEqual([124.359, 11.684]);
    expect((await snap({ apply: true })).applied).toBe(false); // already on the pin
  });

  test('--undo puts the saved line back', async () => {
    await snap({ apply: true });
    expect((await undo()).restored).toBe(true);
    expect((await SeaLane.findOne({ fromName: 'Maripipi Port 2 (Sambawan)' }).lean()).coordinates).toEqual(LINE);
  });
});
