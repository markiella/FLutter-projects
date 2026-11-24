import { defineConfig, devices } from '@playwright/test';
import { API_PORT, API_URL, TEST_DB_URI, WEB_PORT, WEB_URL, assertTestDatabase } from './e2e/testEnv';

// The admin web tested against its own API on port 5055 and the "biliroute_e2e" database (never the live one).
assertTestDatabase(TEST_DB_URI);

export default defineConfig({
  testDir: './e2e',
  // One worker, in order: every file reseeds the one test database, so files must not overlap.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  outputDir: 'e2e-results',
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1400, height: 900 },
  },
  webServer: [
    {
      command: 'node e2e/start-test-api.mjs',
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort --host 127.0.0.1`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_BASE_URL: API_URL },
    },
  ],
});

export { API_PORT };
