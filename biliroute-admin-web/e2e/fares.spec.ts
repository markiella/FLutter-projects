import { test, expect, type Page } from '@playwright/test';
import { fareAuditActions, fareRules, reseed, signIn } from './helpers';

/** Fills the fare form (opened) and submits it. */
async function fillFare(page: Page, f: { fromKind: string; from: string; toKind: string; to: string; mode: string; perHead: string; source?: string }) {
  const form = page.getByRole('dialog', { name: /fare/i });
  await form.getByLabel('From kind').selectOption(f.fromKind);
  await form.getByLabel('From', { exact: true }).selectOption({ label: f.from });
  await form.getByLabel('To kind').selectOption(f.toKind);
  await form.getByLabel('To', { exact: true }).selectOption({ label: f.to });
  await form.locator('#fare-mode').selectOption(f.mode);
  await form.locator('#fare-head').fill(f.perHead);
  if (f.source) await form.locator('#fare-source').fill(f.source);
  await form.getByRole('button', { name: /^(Add fare|Save changes)$/ }).click();
}

const row = (page: Page, from: string, to: string) =>
  page.locator('tbody tr').filter({ hasText: from }).filter({ hasText: to });

test.describe('Fares page', () => {
  let token: string;

  test.beforeEach(async ({ page }) => {
    const admin = reseed();
    token = await signIn(page, admin);
    await page.goto('/fares');
    await expect(page.getByRole('heading', { name: 'Fares', level: 1 })).toBeVisible();
    await expect(row(page, 'Naval', 'Kawayan')).toBeVisible(); // the seeded rule
  });

  test('add, edit and delete a fare; each change is saved and in the audit log', async ({ page }) => {
    await page.getByRole('button', { name: 'Add fare' }).click();
    await fillFare(page, {
      fromKind: 'startingPoint', from: 'Bliss Calumpang (Naval)', toKind: 'startingPoint', to: 'Kawayan Terminal (Kawayan)',
      mode: 'Multicab', perHead: '30', source: 'Playwright',
    });
    const added = row(page, 'Bliss Calumpang', 'Kawayan Terminal');
    await expect(added).toContainText('₱30.00');
    let saved = (await fareRules(page, token)).find((r) => r.from.name === 'Bliss Calumpang');
    expect(saved).toMatchObject({ mode: 'Multicab', farePerHead: 30, to: { name: 'Kawayan Terminal' } });

    await added.getByTitle('Edit fare').click();
    await expect(page.getByRole('dialog', { name: 'Edit fare' }).locator('#fare-head')).toHaveValue('30');
    await page.getByRole('dialog', { name: 'Edit fare' }).locator('#fare-head').fill('35');
    await page.getByRole('dialog', { name: 'Edit fare' }).getByRole('button', { name: 'Save changes' }).click();
    await expect(added).toContainText('₱35.00');
    saved = (await fareRules(page, token)).find((r) => r.from.name === 'Bliss Calumpang');
    expect(saved?.farePerHead).toBe(35);

    await added.getByTitle('Delete fare').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(added).toHaveCount(0);
    expect((await fareRules(page, token)).some((r) => r.from.name === 'Bliss Calumpang')).toBe(false);

    expect((await fareAuditActions(page, token)).slice(0, 3)).toEqual(['deleted_fare_rule', 'edited_fare_rule', 'created_fare_rule']);
  });

  test('a duplicate is refused with the existing fare: edit that one, or save anyway', async ({ page }) => {
    // Bus/Van Terminal → Kawayan Terminal is the same ride as the seeded Naval → Kawayan (a town is its main terminal).
    const duplicate = {
      fromKind: 'startingPoint', from: 'Bus/Van Terminal (Naval)', toKind: 'startingPoint', to: 'Kawayan Terminal (Kawayan)',
      mode: 'Multicab', perHead: '60',
    };
    await page.getByRole('button', { name: 'Add fare' }).click();
    await fillFare(page, duplicate);
    const warning = page.getByRole('alert');
    await expect(warning).toContainText('A fare for this ride already exists');
    await expect(warning).toContainText('Naval → Kawayan · Multicab');

    await warning.getByRole('button', { name: 'Edit the existing fare' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit fare' });
    await expect(edit.locator('#fare-head')).toHaveValue('55'); // the existing rule, not the new one
    await edit.getByRole('button', { name: 'Cancel' }).click();
    expect((await fareRules(page, token)).filter((r) => r.mode === 'Multicab')).toHaveLength(1); // nothing saved

    await page.getByRole('button', { name: 'Add fare' }).click();
    await fillFare(page, duplicate);
    await page.getByRole('alert').getByRole('button', { name: /Save anyway/ }).click();
    await expect(row(page, 'Bus/Van Terminal', 'Kawayan Terminal')).toContainText('₱60.00');
    expect((await fareRules(page, token)).filter((r) => r.mode === 'Multicab')).toHaveLength(2);
  });
});
