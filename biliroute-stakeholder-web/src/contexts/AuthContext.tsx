import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { services } from '../api/api.ts';
import { UNAUTHORIZED_EVENT } from '../api/http.ts';
import { ApiError, isSuspendedError } from '../lib/errors.ts';
import { clearSession, readToken, readUser, saveSession, saveUser } from '../lib/session.ts';
import type { User } from '../types/index.ts';

export type Notice = 'expired' | 'suspended' | null;

interface AuthValue {
  user: User | null;
  notice: Notice;
  clearNotice: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<User>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => (readToken() ? readUser() : null));
  const [notice, setNotice] = useState<Notice>(null);

  const endSession = useCallback((n: Notice) => {
    clearSession();
    setUser(null);
    setNotice(n);
  }, []);

  // The token is invalid/expired (401 anywhere except the credential endpoints).
  useEffect(() => {
    const onUnauthorized = () => endSession('expired');
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [endSession]);

  const login = useCallback(async (email: string, password: string) => {
    const { token, user: u } = await services.login(email, password);
    // Only stakeholder accounts may hold a session here. Nothing is stored for other roles.
    if (u.role !== 'stakeholder') {
      throw new ApiError('This portal is for stakeholder accounts only. Admins use the Admin Web; tourists use the mobile app.', 403);
    }
    saveSession(token, u);
    setNotice(null);
    setUser(u);
  }, []);

  const logout = useCallback(() => {
    // No server-side logout exists; the token simply stops being used (it stays valid until it expires).
    endSession(null);
  }, [endSession]);

  const refreshUser = useCallback(async () => {
    try {
      const u = await services.me();
      if (u.role !== 'stakeholder') { endSession('expired'); throw new ApiError('Not a stakeholder account.', 403); }
      saveUser(u);
      setUser(u);
      return u;
    } catch (e) {
      if (isSuspendedError(e)) endSession('suspended');
      throw e;
    }
  }, [endSession]);

  const value = useMemo<AuthValue>(
    () => ({ user, notice, clearNotice: () => setNotice(null), login, logout, refreshUser }),
    [user, notice, login, logout, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
