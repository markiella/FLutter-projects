const fs = require('fs');
const os = require('os');
const path = require('path');

// The backup this test makes is a temporary file, never the real one in backups/.
process.env.PORT2_STEP_BACKUP = path.join(os.tmpdir(), `port2-step-times.test-${process.pid}.json`);

const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const Route = require('../models/Route');
const NetworkLeg = require('../models/NetworkLeg');
const { plan, apply, undo, FILE, FROM, TO } = require('../scripts/fixPort2StepTimes');

const step = (sequence, fromName, toName, transportMode, durationMinutes, farePHP = 0) => ({ sequence, fromName, toName, transportMode, farePHP, durationMinutes });

describe('Stored Port 2 → Maripipi Port habal-habal time follows the road leg S23', () => {
  let dest;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
    dest = await createDestination({ name: 'Sambawan test' });
    await NetworkLeg.create({
      legId: 'S23', kind: 'spur', fromName: TO, toName: FROM, travelTime: { minMin: 10, maxMin: 17 },
      geometry: { type: 'LineString', coordinates: [[124.3497, 11.7774], [124.302, 11.774]] },
    });
    await Route.create({
      routeId: 'back', label: 'Recommended', originName: 'Maripipi Port 2 (Sambawan)', destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 100, totalDurationMinutes: 4 + 20, numberOfTransfers: 1, routeType: 'Land + Sea', hasSeaTravel: true,
      steps: [step(1, FROM, TO, 'Habal-habal', 4), step(2, TO, 'Kawayan Port', 'Boat', 20, 100)],
    });
    await Route.create({
      routeId: 'forward', label: 'Recommended', originName: 'Maripipi Port', destinationId: dest._id, destinationName: dest.name,
      totalFarePHP: 50, totalDurationMinutes: 20, numberOfTransfers: 0, routeType: 'Land',
      steps: [step(1, TO, FROM, 'Habal-habal', 20, 50)],
    });
  });
  afterEach(async () => {
    await db.clear();
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
  });

  test('the dry run lists the short step and changes nothing', async () => {
    const p = await plan();
    expect(p.target).toBe(14); // the middle of 10–17
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0]).toMatchObject({ routeId: 'back', steps: [{ index: 0, from: 4, to: 14 }], totalFrom: 24, totalTo: 34 });
    expect((await Route.findOne({ routeId: 'back' }).lean()).steps[0].durationMinutes).toBe(4);
  });

  test('--apply changes only that step and its route total; fares, modes and other routes stay', async () => {
    await apply();
    const back = await Route.findOne({ routeId: 'back' }).lean();
    expect(back.steps.map((s) => s.durationMinutes)).toEqual([14, 20]);
    expect(back.totalDurationMinutes).toBe(34); // still the sum of its steps
    expect(back.steps[0]).toMatchObject({ transportMode: 'Habal-habal', farePHP: 0 });
    const forward = await Route.findOne({ routeId: 'forward' }).lean();
    expect(forward.steps[0].durationMinutes).toBe(20); // the other direction was already longer: untouched
    expect(forward.totalDurationMinutes).toBe(20);
  });

  test('running it again changes nothing, and --undo puts the old times back', async () => {
    await apply();
    await expect(apply()).rejects.toThrow(/already exists/);
    await undo();
    const back = await Route.findOne({ routeId: 'back' }).lean();
    expect(back.steps[0].durationMinutes).toBe(4);
    expect(back.totalDurationMinutes).toBe(24);
    expect((await plan()).changes).toHaveLength(1); // the short step is back, so a new run would find it again
  });

  test('without leg S23 there is nothing to base a time on', async () => {
    await NetworkLeg.deleteOne({ legId: 'S23' });
    expect((await plan()).problem).toMatch(/S23/);
    await expect(apply()).rejects.toThrow(/S23/);
  });
});
