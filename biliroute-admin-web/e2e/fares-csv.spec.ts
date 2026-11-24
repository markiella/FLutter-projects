import { test, expect } from '@playwright/test';
import { fareAuditActions, fareRules, reseed, signIn } from './helpers';

const CSV = [
  'From,To,Mode,Per head,Per trip,Max passengers,Negotiable,Reverse,Kind,Source',
  'Bus/Van Terminal,Kawayan Terminal,Multicab,58,,,,,,LGU 2026', // the seeded Naval → Kawayan: changed 55 → 58
  'Kawayan Terminal,Kawayan Port,Habal-habal,25,,,,,,Playwright', // new
  'Kawayan Port,Atlantis,Boat,40,,,,,,', // unknown place: skipped
].join('\r\n');

test('CSV upload: the preview saves nothing; apply saves; undo puts everything back', async ({ page }) => {
  const token = await signIn(page, reseed());
  const before = await fareRules(page, token);
  await page.goto('/fares');
  await page.getByRole('button', { name: 'Upload CSV' }).click();

  const modal = page.getByRole('dialog', { name: 'Upload fares' });
  await modal.locator('input[type=file]').setInputFiles({ name: 'fares.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await expect(modal.getByText('1 new')).toBeVisible();
  await expect(modal.getByText('1 changed')).toBeVisible();
  await expect(modal.getByText('0 unchanged')).toBeVisible();
  await expect(modal.getByText('1 skipped')).toBeVisible();
  await expect(modal.locator('tbody tr').filter({ hasText: 'Atlantis' })).toContainText('no starting point, town or destination is named "Atlantis"');
  await expect(modal.locator('tbody tr').filter({ hasText: 'Bus/Van Terminal' })).toContainText('farePerHead: 55 → 58');
  // A dry run: the database is as before.
  expect(await fareRules(page, token)).toEqual(before);

  await modal.getByRole('button', { name: /Apply 2 fares/ }).click();
  await expect(modal).toHaveCount(0);
  const after = await fareRules(page, token);
  expect(after).toHaveLength(before.length + 1);
  expect(after.find((r) => r.from.name === 'Naval' && r.mode === 'Multicab')?.farePerHead).toBe(58);
  expect(after.find((r) => r.mode === 'Habal-habal')).toMatchObject({ farePerHead: 25, to: { name: 'Kawayan Port' } });
  expect((await fareAuditActions(page, token))[0]).toBe('imported_fare_rules');

  const upload = page.getByText('fares.csv').locator('..');
  await expect(upload).toContainText('1 new, 1 changed, 1 skipped');
  await upload.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo upload' }).click();
  await expect(page.getByText(/Undone/)).toBeVisible();

  const undone = await fareRules(page, token);
  const strip = (rules: typeof before) => rules.map(({ _id, from, to, mode, farePerHead, farePerTrip }) => ({ _id, from, to, mode, farePerHead, farePerTrip }));
  expect(strip(undone)).toEqual(strip(before));
  expect((await fareAuditActions(page, token))[0]).toBe('undid_fare_import');
});
