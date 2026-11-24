import { test, expect } from '@playwright/test';
import { reseed } from './helpers';

test.describe('Sign in', () => {
  let admin: ReturnType<typeof reseed>;
  test.beforeAll(() => { admin = reseed(); });

  test('a wrong password is refused with a message; the right one opens the Dashboard', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill(admin.email);
    await page.locator('#password').fill('not-the-password');
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    await page.locator('#password').fill(admin.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
