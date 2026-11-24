import { test, expect } from '@playwright/test';
import { fareRules, reseed, signIn } from './helpers';

test('Data health "Add fare" opens the fare form prefilled; saving takes the ride off the list', async ({ page }) => {
  const token = await signIn(page, reseed());
  await page.goto('/data-health');

  // The seeded route's habal-habal from Kawayan to the port has no fare rule.
  const item = page.locator('li').filter({ hasText: 'Kawayan → Kawayan Port · Habal-habal' });
  await expect(item).toBeVisible();
  await item.getByRole('link', { name: 'Add fare' }).click();

  await expect(page).toHaveURL(/\/fares/);
  const form = page.getByRole('dialog', { name: 'Add fare' });
  await expect(form.getByLabel('From kind')).toHaveValue('town');
  await expect(form.getByLabel('From', { exact: true })).toHaveValue('Kawayan');
  await expect(form.getByLabel('To kind')).toHaveValue('startingPoint');
  await expect(form.getByLabel('To', { exact: true }).locator('option:checked')).toHaveText('Kawayan Port (Kawayan)');
  await expect(form.locator('#fare-mode')).toHaveValue('Habal-habal');

  await form.locator('#fare-head').fill('40');
  await form.getByRole('button', { name: 'Add fare' }).click();
  await expect(form).toHaveCount(0);
  expect((await fareRules(page, token)).find((r) => r.mode === 'Habal-habal')).toMatchObject({ farePerHead: 40, from: { name: 'Kawayan' } });

  await page.goto('/data-health');
  await expect(page.getByRole('heading', { name: 'Rides with no fare rule' })).toBeVisible();
  await expect(page.locator('li').filter({ hasText: 'Kawayan → Kawayan Port · Habal-habal' })).toHaveCount(0);
});
