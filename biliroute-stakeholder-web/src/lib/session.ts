import type { User } from '../types/index.ts';

// Token storage: localStorage. Limitations (documented in README): readable by any script running on
// this origin (XSS), no refresh token, no server-side revocation/logout. Every access is try/catch
// guarded because storage can be blocked or throw (private windows, disabled site data).
const TOKEN_KEY = 'biliroute_stakeholder_token';
const USER_KEY = 'biliroute_stakeholder_user';

export function readToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function readUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch { return null; }
}

export function saveSession(token: string, user: User): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch { /* storage unavailable: session lives in memory only */ }
}

export function saveUser(user: User): void {
  try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* ignore */ }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
}
