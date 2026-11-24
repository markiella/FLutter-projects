const request = require('supertest');
const db = require('./helpers/db');
const { buildApp } = require('./helpers/app');
const { createUser, tokenFor, createDestination } = require('./helpers/factories');
const FareRule = require('../models/FareRule');
const FareImport = require('../models/FareImport');
const AuditLog = require('../models/AuditLog');
const StartingPoint = require('../models/StartingPoint');
const { parseCsv } = require('../services/fareImport.service');

const app = buildApp();
const point = (coordinates) => ({ type: 'Point', coordinates });

describe('Fares CSV upload: dry run, confirm, undo', () => {
  let auth;
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  beforeEach(async () => {
    const admin = await createUser({ role: 'admin', fullName: 'Fare Admin' });
    auth = { Authorization: `Bearer ${tokenFor(admin)}` };
    await StartingPoint.create({ name: 'Bus/Van Terminal', municipality: 'Naval', type: 'Main Terminal', geoJson: point([124.39, 11.56]) });
    await StartingPoint.create({ name: 'Kawayan Terminal', municipality: 'Kawayan', type: 'Main Terminal', geoJson: point([124.39, 11.677]) });
    await StartingPoint.create({ name: 'Kawayan Port', municipality: 'Kawayan', type: 'Port', geoJson: point([124.36, 11.68]) });
    await createDestination({ name: 'Sambawan Island', location: { municipality: 'Maripipi' } });
    // An existing rule the file changes, and one it leaves as it is.
    await FareRule.create({ from: { kind: 'town', name: 'Naval' }, to: { kind: 'town', name: 'Kawayan' }, mode: 'Multicab', farePerHead: 55, source: 'migration' });
    // An estimate: the file's row for it leaves Kind empty, which must keep it an estimate.
    await FareRule.create({ from: { kind: 'town', name: 'Kawayan' }, to: { kind: 'town', name: 'Naval' }, mode: 'Van', farePerHead: 60, source: 'office', kind: 'estimate', maxPassengers: 14 });
  });
  afterEach(async () => { await db.clear(); });

  const csv = [
    'From,To,Mode,Per head,Per trip,Max passengers,Negotiable,Reverse,Kind,Source',
    'Bus/Van Terminal,Kawayan Terminal,Multicab,60,,,,,,LGU 2026', // same ride as Naval → Kawayan: updated 55 → 60
    'Kawayan,Naval,van,60,,,,,,', // unchanged (mode in any case)
    'Kawayan Port,Sambawan Island,Boat Charter,,"2,000",10,yes,,estimate,"Boatmen, Kawayan"', // created (quoted comma)
    'Kawayan Port,Nowhere Beach,Boat,50,,,,,,', // unknown place
    'Kawayan Terminal,Bus/Van Terminal,Multicab,60,,,,yes,,', // skipped: reverse covers Naval → Kawayan, already priced
    'Kawayan Port,Sambawan Island,Boat Charter,,2100,,,,,', // repeated ride in the file
    'Kawayan Port,Kawayan Terminal,Habal-habal,,,,,,,', // created: no amount but negotiable by mode
  ].join('\r\n');

  test('the CSV reader keeps quoted commas and quotes', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\n1,2,3')).toEqual([['a', 'b, c', 'say "hi"'], ['1', '2', '3']]);
  });

  test('dry run: every row planned, nothing saved', async () => {
    const res = await request(app).post('/api/v1/admin/fare-rules/import').set(auth).send({ csv, fileName: 'fares.csv' });
    expect(res.status).toBe(200);
    expect(res.body.dryRun).toBe(true);
    const actions = res.body.data.rows.map((r) => [r.line, r.action]);
    expect(actions).toEqual([[2, 'update'], [3, 'unchanged'], [4, 'create'], [5, 'skip'], [6, 'skip'], [7, 'skip'], [8, 'create']]);
    const rows = res.body.data.rows;
    expect(rows[0].changes).toEqual(['farePerHead: 55 → 60', 'source: migration → LGU 2026']);
    expect(rows[3].error).toMatch(/Nowhere Beach/);
    expect(rows[4].error).toMatch(/Already priced by Naval → Kawayan · Multicab/);
    expect(rows[5].error).toMatch(/line 4/);
    expect(rows[2].fields).toMatchObject({ farePerTrip: 2000, maxPassengers: 10, negotiable: true, kind: 'estimate', source: 'Boatmen, Kawayan' });
    expect(res.body.data.summary).toEqual({ rows: 7, create: 2, update: 1, unchanged: 1, skip: 3 });
    expect(await FareRule.countDocuments()).toBe(2);
    expect(await FareImport.countDocuments()).toBe(0);
  });

  test('confirm applies the plan (skips left out), audit-logged; undo restores exactly the state before', async () => {
    const before = await FareRule.find({}).lean();
    const res = await request(app).post('/api/v1/admin/fare-rules/import').set(auth).send({ csv, fileName: 'fares.csv', dryRun: false });
    expect(res.status).toBe(201);
    expect(await FareRule.countDocuments()).toBe(4);
    expect((await FareRule.findOne({ 'from.name': 'Naval', mode: 'Multicab' })).farePerHead).toBe(60);
    const audit = await AuditLog.findOne({ action: 'imported_fare_rules' });
    expect(audit.entityLabel).toBe('CSV fares.csv: 2 created, 1 changed, 3 skipped');

    const list = await request(app).get('/api/v1/admin/fare-rules/imports').set(auth);
    expect(list.body.data[0]).toMatchObject({ fileName: 'fares.csv', created: 2, updated: 1, skipped: 3, undoneAt: null });

    const undo = await request(app).post(`/api/v1/admin/fare-rules/imports/${res.body.data.importId}/undo`).set(auth);
    expect(undo.status).toBe(200);
    expect(undo.body.data).toEqual({ removed: 2, restored: 1 });
    const after = await FareRule.find({}).lean();
    const strip = (rules) => rules.map(({ updatedAt, ...r }) => r).sort((a, b) => String(a._id).localeCompare(String(b._id)));
    expect(strip(after)).toEqual(strip(before));
    expect(await AuditLog.countDocuments({ action: 'undid_fare_import' })).toBe(1);

    const again = await request(app).post(`/api/v1/admin/fare-rules/imports/${res.body.data.importId}/undo`).set(auth);
    expect(again.status).toBe(409);
  });

  test('a file without the needed columns, or empty, is refused before anything is planned', async () => {
    const post = (c) => request(app).post('/api/v1/admin/fare-rules/import').set(auth).send({ csv: c });
    expect((await post('Origin,Destination\nA,B')).body.message).toMatch(/Missing column/);
    expect((await post('From,To,Mode')).status).toBe(400);
    expect((await post('')).status).toBe(400);
  });
});
