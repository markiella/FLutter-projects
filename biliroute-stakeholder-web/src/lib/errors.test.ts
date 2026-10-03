import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, backendFieldToFormKey, friendlyMessage, isSuspendedError, mapBackendErrors } from './errors.ts';

test('friendlyMessage rewrites raw Mongoose text and passes unknown text through', () => {
  assert.equal(friendlyMessage('Path `geoJson` is required.'), 'This field is required.');
  assert.equal(friendlyMessage('Path `fees.entrance` (-5) is less than minimum allowed value (0).'), 'Must be 0 or more.');
  assert.equal(friendlyMessage('`Mountain` is not a valid enum value for path `category`.'), 'Choose one of the listed options.');
  assert.equal(friendlyMessage('Invalid category'), 'Invalid category');
});

test('backend field paths map to form keys', () => {
  const cases: Array<[string, string | null]> = [
    ['proposedData.category', 'category'],
    ['location.municipality', 'municipality'],
    ['location', 'municipality'],
    ['geoJson', 'geoJson'],
    ['proposedData.geoJson.coordinates', 'geoJson'],
    ['fees.entrance', 'entrance'],
    ['fees.other.1.amount', 'otherFees.1.amount'],
    ['travelInfo.estimatedFareFromNaval', 'fare'],
    ['travelInfo.availableTransportModes', 'transportModes'],
    ['content.safetyReminders', 'safetyReminders'],
    ['packages.0.pricePerPerson', 'packages.0.price'],
    ['packages.2.inclusions', 'packages'],
    ['gallery.1.url', 'gallery.1.url'],
    ['proposedData', null],
    ['somethingElse', null],
  ];
  for (const [field, key] of cases) assert.equal(backendFieldToFormKey(field), key, field);
});

test('mapBackendErrors attaches field errors and keeps unattachable ones as general messages', () => {
  const { fieldErrors, general } = mapBackendErrors([
    { field: 'geoJson', message: 'Path `geoJson` is required.' },
    { field: 'location.municipality', message: 'Path `location.municipality` is required.' },
    { field: 'proposedData', message: 'No changes were proposed.' },
  ]);
  assert.equal(fieldErrors.geoJson, 'This field is required.');
  assert.equal(fieldErrors.municipality, 'This field is required.');
  assert.deepEqual(general, ['proposedData: No changes were proposed.']);
});

test('ApiError carries status and field errors; suspended accounts are recognised', () => {
  const e = new ApiError('This account has been suspended. Contact the Tourism Office.', 403);
  assert.ok(isSuspendedError(e));
  assert.equal(isSuspendedError(new ApiError("Forbidden. Role 'admin' is not authorized", 403)), false);
  assert.equal(isSuspendedError(new Error('suspended')), false);
  assert.equal(new ApiError('x', 400, [{ field: 'a', message: 'b' }]).fieldErrors.length, 1);
});
