const fs = require('fs');
const os = require('os');
const path = require('path');

// The backup this test makes is a temporary file, never the real one in backups/.
process.env.ISLANDS_BACKUP = path.join(os.tmpdir(), `islands-before.test-${process.pid}.json`);

const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');
const StartingPoint = require('../models/StartingPoint');
const { plan, apply, undo, FILE } = require('../scripts/backfillIslands');

const point = (coordinates) => ({ type: 'Point', coordinates });

describe('backfillIslands', () => {
  let agta; let higatangan; let adminSet;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
    agta = await createDestination({ name: 'Agta Beach Resort', geoJson: point([124.3615437, 11.63892188]) });
    higatangan = await createDestination({ name: 'Higatangan Island', geoJson: point([124.2756191, 11.5638247]) });
    adminSet = await createDestination({ name: 'Set by admin', geoJson: point([124.3615, 11.6389]), island: 'Maripipi' });
    await StartingPoint.create({ name: 'Naval Port', municipality: 'Naval', type: 'Port', geoJson: point([124.391643, 11.560345]) });
    await StartingPoint.create({ name: 'Maripipi', municipality: 'Maripipi', status: 'inactive' }); // no coordinates
  });
  afterEach(async () => {
    await db.clear();
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
  });

  test('the dry run changes nothing and lists every record with its distances', async () => {
    const { rows, changes } = await plan();
    expect(rows).toHaveLength(5);
    expect(changes.map((c) => [c.name, c.island]).sort()).toEqual([
      ['Agta Beach Resort', 'Biliran Mainland'],
      ['Higatangan Island', 'Higatangan'],
      ['Maripipi', 'Maripipi'],
      ['Naval Port', 'Biliran Mainland'],
    ]);
    expect(rows.find((r) => r.name === 'Maripipi').check).toMatch(/no coordinates/);
    expect(rows.find((r) => r.name === 'Higatangan Island').distances.Higatangan).toBeLessThan(1);
    expect((await Destination.findById(agta._id).lean()).island).toBeUndefined();
  });

  test('--apply sets the missing islands, keeps an admin value, and --undo removes only what it set', async () => {
    const result = await apply();
    expect(result.changed).toBe(4);
    expect(fs.existsSync(FILE)).toBe(true);
    expect((await Destination.findById(agta._id).lean()).island).toBe('Biliran Mainland');
    expect((await Destination.findById(higatangan._id).lean()).island).toBe('Higatangan');
    expect((await Destination.findById(adminSet._id).lean()).island).toBe('Maripipi');
    expect((await StartingPoint.findOne({ name: 'Maripipi' }).lean()).island).toBe('Maripipi');

    await expect(apply()).rejects.toThrow(/already exists/); // never overwrites the backup

    const undone = await undo();
    expect(undone.restored).toBe(4);
    expect((await Destination.findById(agta._id).lean()).island).toBeUndefined();
    expect((await Destination.findById(adminSet._id).lean()).island).toBe('Maripipi');
    expect(fs.existsSync(FILE)).toBe(false);
  });
});
