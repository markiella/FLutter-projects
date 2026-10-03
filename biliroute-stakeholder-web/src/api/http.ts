import axios, { type AxiosInstance } from 'axios';
import { ApiError } from '../lib/errors.ts';
import type { FieldError } from '../types/index.ts';

export const UNAUTHORIZED_EVENT = 'biliroute-stakeholder:unauthorized';

// Endpoints where a 401 means "wrong credentials / bad code", not "your session expired".
const CREDENTIAL_PATHS = ['/auth/login', '/auth/forgot-password', '/auth/reset-password'];

interface Options {
  baseURL: string;
  getToken: () => string | null;
  onUnauthorized?: () => void;
}

/** Axios factory shared by the app and the integration script. Never logs bodies or headers. */
export function createHttp({ baseURL, getToken, onUnauthorized }: Options): AxiosInstance {
  const http = axios.create({ baseURL, timeout: 20000, headers: { 'Content-Type': 'application/json' } });

  http.interceptors.request.use((config) => {
    const token = getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });

  http.interceptors.response.use(
    (r) => r,
    (error) => {
      const res = error?.response;
      if (!res) {
        return Promise.reject(new ApiError('Cannot reach the server. Check your connection and try again.', 0));
      }
      const url: string = error.config?.url ?? '';
      if (res.status === 401 && !CREDENTIAL_PATHS.some((p) => url.includes(p))) onUnauthorized?.();
      const data = res.data ?? {};
      const errors: FieldError[] = Array.isArray(data.errors)
        ? data.errors.filter((e: unknown): e is FieldError => !!e && typeof (e as FieldError).message === 'string')
        : [];
      return Promise.reject(new ApiError(typeof data.message === 'string' ? data.message : `Request failed (${res.status}).`, res.status, errors));
    },
  );
  return http;
}
