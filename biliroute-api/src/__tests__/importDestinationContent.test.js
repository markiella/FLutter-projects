const fs = require('fs');
const os = require('os');
const path = require('path');
const db = require('./helpers/db');
const { createDestination } = require('./helpers/factories');
const Destination = require('../models/Destination');

process.env.CONTENT_BACKUP = path.join(os.tmpdir(), `content-before-${process.pid}.json`);
const { plan, apply, undo, splitItems } = require('../scripts/importDestinationContent');

const csvFile = (rows) => {
  const file = path.join(os.tmpdir(), `content-${process.pid}-${Date.now()}.csv`);
  const head = '_id,slug,name,listingType,description,content.thingsToDo,content.whatToBring,content.safetyReminders,confidence,sources,notes';
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  fs.writeFileSync(file, [head, ...rows.map((r) => r.map(q).join(','))].join('\r\n'));
  return file;
};

describe('importDestinationContent: fills only empty fields, matches _id AND slug, undo restores', () => {
  beforeAll(async () => { await db.startStandalone(); });
  afterAll(async () => { await db.stop(); });
  afterEach(async () => { await db.clear(); });

  test('a row whose notes say CONFIRM NAME is skipped and listed for a check', async () => {
    const d = await createDestination({ name: 'Paradiso', slug: 'paradiso-stay' });
    const file = csvFile([[d._id, 'paradiso-stay', 'Paradiso', 'Stay', 'Text about another name', 'Pool', 'ID', 'Kids', 'limited', '', 'CONFIRM NAME: assumes X']]);
    const [row] = await plan(file);
    expect(row.skip).toMatch(/confirm name/);
    expect(row.fieldCheck).toBe(true);
    expect(row.set).toEqual({});
  });

  test('items split on " | "; blanks dropped', () => {
    expect(splitItems('Swimming | Snorkel, mask and fins |  | Photos ')).toEqual(['Swimming', 'Snorkel, mask and fins', 'Photos']);
  });

  test('sets empty fields only, skips a row whose _id and slug disagree, ignores extra columns; undo empties them again', async () => {
    const empty = await createDestination({ name: 'Bagongbong Falls', slug: 'bagongbong-falls' });
    const filled = await createDestination({
      name: 'Agta Beach Resort', slug: 'agta', description: 'Kept text',
      content: { thingsToDo: ['Swimming'], whatToBring: [], safetyReminders: [] },
    });
    const other = await createDestination({ name: 'Tinago Falls', slug: 'tinago-falls' });
    const file = csvFile([
      [empty._id, 'bagongbong-falls', 'x', 'Go', 'A forest waterfall.', 'Swimming | Trek', 'Water', 'Slippery rocks', 'online', 'http://a', ''],
      [filled._id, 'agta', 'x', 'Go', 'NEW TEXT', 'NEW', 'Sunscreen | Cash', 'Life vest', 'online', '', ''],
      [other._id, 'not-tinago', 'x', 'Go', 'Should not be used', 'X', 'X', 'X', 'none', '', 'NEEDS FIELD CHECK. test'],
    ]);

    const rows = await plan(file);
    expect(rows[0].set).toEqual({
      description: 'A forest waterfall.', 'content.thingsToDo': ['Swimming', 'Trek'],
      'content.whatToBring': ['Water'], 'content.safetyReminders': ['Slippery rocks'],
    });
    expect(rows[1].set).toEqual({ 'content.whatToBring': ['Sunscreen', 'Cash'], 'content.safetyReminders': ['Life vest'] });
    expect(rows[1].kept).toEqual(['description', 'thingsToDo']);
    expect(rows[2].skip).toMatch(/disagree/);
    expect(rows[2].fieldCheck).toBe(true);

    await apply(rows, file);
    const e = await Destination.findById(empty._id).lean();
    expect(e.description).toBe('A forest waterfall.');
    expect(e.content.thingsToDo).toEqual(['Swimming', 'Trek']);
    const f = await Destination.findById(filled._id).lean();
    expect(f.description).toBe('Kept text'); // never overwritten
    expect(f.content.thingsToDo).toEqual(['Swimming']);
    expect(f.content.whatToBring).toEqual(['Sunscreen', 'Cash']);
    const o = await Destination.findById(other._id).lean();
    expect(o.description || '').toBe(''); // skipped row: untouched
    expect(Object.keys(e)).not.toContain('confidence');

    await undo(file);
    const e2 = await Destination.findById(empty._id).lean();
    expect(e2.description).toBe('');
    expect(e2.content.thingsToDo).toEqual([]);
    const f2 = await Destination.findById(filled._id).lean();
    expect(f2.description).toBe('Kept text');
    expect(f2.content.thingsToDo).toEqual(['Swimming']);
    expect(f2.content.whatToBring).toEqual([]);
  });
});
