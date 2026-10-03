import test from 'node:test';
import assert from 'node:assert/strict';
import {
  destinationToForm, emptyFormValues, flattenProposal, getPath,
  overlayProposal, validateCreate, validateEdit, displayValue, parseNumber,
} from './proposal.ts';
import { DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES } from '../types/index.ts';
import type { Destination } from '../types/index.ts';

// Same shape as GET /stakeholder/my-destination (captured from the real API in the Phase 4B audit).
const dest = (): Destination => ({
  _id: 'd1', slug: 'portal-beach', name: 'Portal Beach', category: 'Beach', description: 'Nice beach',
  location: { municipality: 'Naval', barangay: 'Sabang', province: 'Biliran Province', region: 'Eastern Visayas (Region VIII)' },
  geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
  fees: { entrance: 50, environmental: 20, cottage: 100, other: [{ label: 'Guide', amount: 300 }] },
  travelInfo: {
    estimatedTravelTimeFromNaval: '1h', availableTransportModes: ['Multicab'], mobileSignal: 'Good',
    bestVisitingSeason: 'Summer', difficulty: 'Easy', estimatedFareFromNaval: 200,
  },
  content: { thingsToDo: ['Swim'], whatToBring: ['Water'], safetyReminders: ['Life vest'] },
  packages: [{ name: 'Day tour', pricePerPerson: 500, duration: '1 day', inclusions: ['Lunch'], isPopular: true }],
  gallery: [{ url: 'http://x/1.jpg', caption: 'One', isPrimary: true }],
  verificationStatus: 'pending', publicationStatus: 'draft', isFieldVerified: false, rating: null,
});

const edit = (mutate: (f: ReturnType<typeof destinationToForm>) => void, base = dest()) => {
  const original = destinationToForm(base);
  const current = structuredClone(original);
  mutate(current);
  return validateEdit(original, current, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES);
};

test('edit: an untouched form produces an EMPTY proposal (nothing is sent)', () => {
  const { built, errors } = edit(() => {});
  assert.deepEqual(built.proposal, {});
  assert.deepEqual(errors, {});
});

test('edit: whitespace-only differences are not changes', () => {
  const { built } = edit((f) => { f.description = '  Nice beach  '; f.name = 'Portal Beach '; });
  assert.deepEqual(built.proposal, {});
});

test('edit: a fees-only change sends ONLY that field (siblings preserved by the backend merge)', () => {
  const { built } = edit((f) => { f.entrance = '60'; });
  assert.deepEqual(built.proposal, { fees: { entrance: 60 } });
});

test('edit: barangay-only change sends only location.barangay; clearing it sends explicit null', () => {
  assert.deepEqual(edit((f) => { f.barangay = 'Poblacion'; }).built.proposal, { location: { barangay: 'Poblacion' } });
  assert.deepEqual(edit((f) => { f.barangay = ''; }).built.proposal, { location: { barangay: null } });
});

test('edit: clearing the nullable cottage fee sends explicit null and nothing else', () => {
  assert.deepEqual(edit((f) => { f.cottage = ''; }).built.proposal, { fees: { cottage: null } });
});

test('edit: coordinates are sent whole as [longitude, latitude] (latitude/longitude inputs are not swapped)', () => {
  const { built } = edit((f) => { f.latitude = '11.7'; });
  assert.deepEqual(built.proposal, { geoJson: { type: 'Point', coordinates: [124.4, 11.7] } });
});

test('edit: a changed list replaces the whole list; unchanged lists are absent', () => {
  const { built } = edit((f) => { f.transportModesText = 'Multicab\nBoat'; });
  assert.deepEqual(built.proposal, { travelInfo: { availableTransportModes: ['Multicab', 'Boat'] } });
});

test('edit: packages and gallery are sent whole (with backend field names) only when changed', () => {
  const { built } = edit((f) => { f.packages[0].price = '600'; f.gallery[0].caption = 'Changed'; });
  assert.deepEqual(built.proposal, {
    packages: [{ name: 'Day tour', pricePerPerson: 600, duration: '1 day', inclusions: ['Lunch'], isPopular: true }],
    gallery: [{ url: 'http://x/1.jpg', caption: 'Changed', isPrimary: true }],
  });
});

test('edit: other fees replaced only when changed', () => {
  const { built } = edit((f) => { f.otherFees.push({ label: 'Boat', amount: '10' }); });
  assert.deepEqual(built.proposal, { fees: { other: [{ label: 'Guide', amount: 300 }, { label: 'Boat', amount: 10 }] } });
});

test('edit: blanking a previously numeric required fee is an ERROR, not a silent no-op', () => {
  const { errors } = edit((f) => { f.entrance = ''; });
  assert.match(errors.entrance, /entrance fee/i);
  const { errors: e2 } = edit((f) => { f.environmental = 'abc'; });
  assert.match(e2.environmental, /number/i);
});

test('edit: required core fields cannot be blanked', () => {
  const { errors } = edit((f) => { f.name = ''; f.municipality = ''; });
  assert.ok(errors.name && errors.municipality);
});

test('edit: out-of-range coordinates are rejected client-side', () => {
  assert.match(edit((f) => { f.latitude = '95'; }).errors.geoJson, /Latitude/);
  assert.match(edit((f) => { f.longitude = '-181'; }).errors.geoJson, /Longitude/);
});

test('edit: errors only concern changed fields — untouched legacy-invalid data does not block', () => {
  const legacy = dest();
  legacy.packages = [{ name: '', pricePerPerson: 0, duration: '' }]; // invalid but never touched
  const { built, errors } = edit((f) => { f.description = 'Only this changed'; }, legacy);
  assert.deepEqual(built.proposal, { description: 'Only this changed' });
  assert.deepEqual(errors, {});
});

test('edit: touching the packages list validates it', () => {
  const { errors } = edit((f) => { f.packages[0].name = ''; });
  assert.ok(errors['packages.0.name']);
});

test('create: sends required fields plus ONLY the optional fields that were filled in', () => {
  const f = emptyFormValues();
  f.name = ' New Falls '; f.category = 'Falls'; f.municipality = 'Naval'; f.latitude = '11.6'; f.longitude = '124.4';
  const { built, errors } = validateCreate(f, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES);
  assert.deepEqual(errors, {});
  assert.deepEqual(built.proposal, {
    name: 'New Falls', category: 'Falls', location: { municipality: 'Naval' },
    geoJson: { type: 'Point', coordinates: [124.4, 11.6] },
  });
});

test('create: an explicitly entered 0 fee is kept, blanks are omitted, list fields become arrays', () => {
  const f = emptyFormValues();
  f.name = 'X Beach'; f.category = 'Beach'; f.municipality = 'Almeria'; f.latitude = '11'; f.longitude = '124';
  f.entrance = '0'; f.province = 'Biliran Province'; f.thingsToDoText = 'Swim\n\n Snorkel ';
  f.difficulty = 'Easy';
  const { built } = validateCreate(f, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES);
  assert.deepEqual(built.proposal.fees, { entrance: 0 });
  assert.deepEqual(built.proposal.location, { municipality: 'Almeria', province: 'Biliran Province' });
  assert.deepEqual(built.proposal.content, { thingsToDo: ['Swim', 'Snorkel'] });
  assert.deepEqual(built.proposal.travelInfo, { difficulty: 'Easy' });
  assert.equal('description' in built.proposal, false);
  assert.equal('packages' in built.proposal, false);
});

test('create: missing required fields, bad category and out-of-range values are reported', () => {
  const { errors } = validateCreate(emptyFormValues(), DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES);
  for (const k of ['name', 'category', 'municipality', 'geoJson']) assert.ok(errors[k], `expected error for ${k}`);
  const f = emptyFormValues();
  f.name = 'A'; f.category = 'Mountain'; f.municipality = 'B'; f.latitude = 'x'; f.longitude = '1'; f.entrance = '-5';
  const e2 = validateCreate(f, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES).errors;
  assert.ok(e2.category && e2.geoJson && e2.entrance);
});

test('create: package and gallery rows are validated', () => {
  const f = emptyFormValues();
  f.name = 'A'; f.category = 'Beach'; f.municipality = 'B'; f.latitude = '1'; f.longitude = '1';
  f.packages.push({ name: '', price: '', duration: '', inclusionsText: '', isPopular: false });
  f.gallery.push({ url: '', caption: '', isPrimary: false });
  const e = validateCreate(f, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES).errors;
  assert.ok(e['packages.0.name'] && e['packages.0.price'] && e['packages.0.duration'] && e['gallery.0.url']);
});

test('overlayProposal merges objects by field and replaces arrays/geoJson (mirrors the backend)', () => {
  const merged = overlayProposal(dest(), {
    fees: { entrance: 99 }, location: { barangay: 'B2' }, packages: [], geoJson: { type: 'Point', coordinates: [1, 2] },
  });
  assert.equal(merged.fees.entrance, 99);
  assert.equal(merged.fees.environmental, 20);
  assert.equal(merged.location.municipality, 'Naval');
  assert.equal(merged.location.barangay, 'B2');
  assert.deepEqual(merged.packages, []);
  assert.deepEqual(merged.geoJson.coordinates, [1, 2]);
  assert.equal(dest().packages.length, 1); // input untouched
});

test('resubmit of a rejected edit: pre-fill = current destination + old proposal, payload = diff vs current destination', () => {
  const current = dest();
  const oldProposal = { fees: { entrance: 70 }, description: 'Better description' };
  const original = destinationToForm(current);
  const prefilled = destinationToForm(overlayProposal(current, oldProposal));
  prefilled.entrance = '75'; // stakeholder corrects one value
  const { built } = validateEdit(original, prefilled, DESTINATION_CATEGORIES, TRAVEL_DIFFICULTIES);
  assert.deepEqual(built.proposal, { description: 'Better description', fees: { entrance: 75 } });
});

test('flattenProposal / getPath / displayValue', () => {
  const flat = flattenProposal({ fees: { entrance: 1, other: [{ label: 'a', amount: 2 }] }, geoJson: { type: 'Point', coordinates: [1, 2] }, location: { barangay: null } });
  assert.deepEqual(flat.map(([p]) => p), ['fees.entrance', 'fees.other', 'geoJson', 'location.barangay']);
  assert.equal(getPath({ a: { b: 3 } }, 'a.b'), 3);
  assert.equal(displayValue(null), '(cleared)');
  assert.equal(displayValue({ type: 'Point', coordinates: [124.4, 11.6] }), '124.4, 11.6');
  assert.equal(displayValue([{ label: 'Guide', amount: 300 }]), 'Guide · 300');
});

test('parseNumber accepts plain decimals only', () => {
  assert.equal(parseNumber(' 12.5 '), 12.5);
  assert.equal(parseNumber(''), null);
  assert.ok(Number.isNaN(parseNumber('1e3')));
  assert.ok(Number.isNaN(parseNumber('0x10')));
  assert.ok(Number.isNaN(parseNumber('12abc')));
});
