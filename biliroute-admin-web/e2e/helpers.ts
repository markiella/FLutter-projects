import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';
import { API_URL, TEST_DB_URI, assertTestDatabase } from './testEnv';

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'biliroute-api');

export interface Admin { email: string; password: string; fullName: string }

/** Empties and seeds the test database (biliroute-api/src/scripts/seedE2e.js, which has the same "_e2e" guard). */
export function reseed(): Admin {
  assertTestDatabase(TEST_DB_URI);
  const out = execFileSync(process.execPath, ['src/scripts/seedE2e.js'], {
    cwd: apiDir,
    env: { ...process.env, MONGO_URI: TEST_DB_URI },
    encoding: 'utf8',
  });
  const last = out.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  if (!last) throw new Error(`The test seed printed no result:\n${out}`);
  return JSON.parse(last).admin as Admin;
}

/** Signs in through the API and gives the page that session before the admin web loads. Returns the token. */
export async function signIn(page: Page, admin: Admin): Promise<string> {
  const res = await page.request.post(`${API_URL}/auth/login`, { data: { email: admin.email, password: admin.password } });
  expect(res.ok(), `login failed: ${res.status()}`).toBeTruthy();
  const { data } = await res.json();
  await page.addInitScript(([token, user]) => {
    localStorage.setItem('biliroute_admin_token', token);
    localStorage.setItem('biliroute_admin_user', user);
  }, [data.token, JSON.stringify(data.user)]);
  return data.token as string;
}

/** Reads the test API as the admin (to check what the screens saved). */
export async function apiGet<T = unknown>(page: Page, token: string, pathAndQuery: string): Promise<T> {
  const res = await page.request.get(`${API_URL}${pathAndQuery}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.ok(), `${pathAndQuery}: ${res.status()}`).toBeTruthy();
  return (await res.json()).data as T;
}

export interface FareRuleRow {
  _id: string;
  from: { kind: string; name: string };
  to: { kind: string; name: string };
  mode: string;
  farePerHead: number | null;
  farePerTrip: number | null;
}

export const fareRules = (page: Page, token: string) => apiGet<FareRuleRow[]>(page, token, '/admin/fare-rules');

/** The audit actions recorded for fare rules, newest first. */
export async function fareAuditActions(page: Page, token: string): Promise<string[]> {
  const logs = await apiGet<Array<{ action: string; entityType: string }> | { logs: Array<{ action: string; entityType: string }> }>(
    page, token, '/admin/audit-logs?limit=50',
  );
  const list = Array.isArray(logs) ? logs : logs.logs;
  return list.filter((l) => l.entityType === 'fare_rule').map((l) => l.action);
}
