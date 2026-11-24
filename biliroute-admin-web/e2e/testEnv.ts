/**
 * Where the admin-web Playwright tests run: their own API on its own port, over the TEST database only.
 * The live API (port 5000) and the live "biliroute" database are never used.
 */
export const TEST_DB_URI = 'mongodb://localhost:27017/biliroute_e2e';
export const API_PORT = 5055;
export const WEB_PORT = 5174;
export const API_URL = `http://127.0.0.1:${API_PORT}/api/v1`;
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

/** The guard (same rule as biliroute-api/src/scripts/seedE2e.js): only a database whose name ends in "_e2e". */
export function assertTestDatabase(uri: string): void {
  const m = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/);
  const name = m ? decodeURIComponent(m[1]) : '';
  if (!name.endsWith('_e2e')) {
    throw new Error(`Refusing to run the admin e2e tests on "${name || '(no database)'}": the database name must end in "_e2e".`);
  }
}
