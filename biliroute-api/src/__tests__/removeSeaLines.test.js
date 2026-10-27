const fs = require('fs');
const os = require('os');
const path = require('path');

// The backup this test creates and deletes is a temporary file, never backups/sea-lines-removed.json (defect D-01).
process.env.SEA_LINES_BACKUP = path.join(os.tmpdir(), `sea-lines-removed.test-${process.pid}.json`);
const mongoose = require('mongoose');
const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const SeaLane = require('../models/SeaLane');
const Route = require('../models/Route');
const NetworkLeg = require('../models/NetworkLeg');
const { readKitFiles, importNetwork } = require('../services/networkImport.service');
const { status, remove, undo, FILE } = require('../scripts/removeSeaLines');

const LINE = { type: 'LineString', coordinates: [[124.35, 11.77], [124.36, 11.68]] };

describe('Removing every sea line so the admin can redraw them', () => {
  let dest;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
    const kit = readKitFiles();
    await importNetwork({ points: kit.points, legs: kit.legs });
    dest = await createDestination({ name: 'Maripipi stay' });
    await SeaLane.create({ fromName: 'Maripipi Port', toName: 'Kawayan Port', coordinates: LINE.coordinates });
    await Route.create({
      routeId: 'r1', label: 'Recommended', originName: 'Maripipi Port', destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 50, totalDurationMinutes: 34, numberOfTransfers: 1, routeType: 'Land + Sea', hasSeaTravel: true,
      steps: [
        { sequence: 1, fromName: 'Maripipi Port', toName: 'Kawayan Port', transportMode: 'Boat', farePHP: 50, durationMinutes: 20, customPolyline: LINE },
        { sequence: 2, fromName: 'Kawayan Port', toName: dest.name, transportMode: 'Multicab', farePHP: 10, durationMinutes: 14, customPolyline: LINE },
      ],
    });
  });
  afterEach(async () => {
    await db.clear();
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
  });

  test('removes lanes, sea legs and boat-step lines only; roads, trips, fares and times stay', async () => {
    const legsBefore = await NetworkLeg.countDocuments({ kind: { $ne: 'sea' } });
    expect(await status(mongoose.connection.db)).toMatchObject({ seaLanes: 1, boatStepLines: 1 });

    await remove(mongoose.connection.db);

    expect(await SeaLane.countDocuments()).toBe(0);
    expect(await NetworkLeg.countDocuments({ kind: 'sea' })).toBe(0);
    expect(await NetworkLeg.countDocuments({ kind: { $ne: 'sea' } })).toBe(legsBefore); // roads untouched
    const route = await Route.findOne({}).lean();
    expect(route.steps[0].customPolyline).toBeUndefined();
    expect(route.steps[0]).toMatchObject({ transportMode: 'Boat', farePHP: 50, durationMinutes: 20 }); // trip kept
    expect(route.steps[1].customPolyline).toBeDefined(); // a land step's line is not a sea line
    expect(route.isActive).toBe(true);
  });

  test('--undo puts every line back, and a second removal will not overwrite the backup', async () => {
    await remove(mongoose.connection.db);
    await expect(remove(mongoose.connection.db)).rejects.toThrow(/already exists/);

    await undo(mongoose.connection.db);
    expect(await SeaLane.countDocuments()).toBe(1);
    expect(await NetworkLeg.countDocuments({ kind: 'sea' })).toBeGreaterThan(0);
    const route = await Route.findOne({}).lean();
    expect(route.steps[0].customPolyline.coordinates).toEqual(LINE.coordinates);
    fs.readdirSync(require('path').dirname(FILE)).filter((f) => f.startsWith('sea-lines-removed.restored-')).forEach((f) => fs.unlinkSync(require('path').join(require('path').dirname(FILE), f)));
  });
});
