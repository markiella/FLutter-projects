import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorResponse } from '../types';
import { toast } from '../lib/toast';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Set on a request that must not raise a toast of its own (the caller reports the outcome itself). */
    silent?: boolean;
  }
}

const MUTATING = new Set(['post', 'put', 'patch', 'delete']);

/** Requests whose outcome is not a "saved something" event (sign-in, previews, read receipts, uploads). */
const NO_SUCCESS_TOAST = [/\/auth\//, /\/notifications/, /\/uploads\//, /\/recommendations\/(query|direct)/, /\/network\/(preview|validate)/];
const NO_ERROR_TOAST = [/\/auth\//];

const NOUNS: [RegExp, string][] = [
  [/destination-submissions/, 'Submission'],
  [/destinations/, 'Destination'],
  [/starting-points/, 'Starting point'],
  [/sea-lanes/, 'Sea lane'],
  [/network\/legs/, 'Road leg'],
  [/network\/junctions/, 'Junction'],
  [/network/, 'Road network'],
  [/routes/, 'Route'],
  [/schedules/, 'Schedule'],
  [/advisories/, 'Advisory'],
  [/providers/, 'Provider'],
  [/stakeholder/, 'Stakeholder'],
  [/events/, 'Event'],
  [/reviews/, 'Review'],
  [/field-surveys/, 'Field survey'],
  [/fare-rules\/imports?/, 'Fares upload'],
  [/fare-rules/, 'Fare rule'],
  [/support/, 'Support content'],
  [/parameters|weights|recommendation/, 'Recommendation settings'],
];

/** "Destination created." when the server sent no message of its own. */
function fallbackSuccess(method: string, url: string): string {
  const noun = NOUNS.find(([re]) => re.test(url))?.[1] ?? 'Changes';
  const verb = method === 'post' ? 'created' : method === 'delete' ? 'deleted' : 'saved';
  return `${noun} ${verb}.`;
}

const pathOf = (url?: string) => (url ?? '').split('?')[0];

export const TOKEN_STORAGE_KEY = 'biliroute_admin_token';
export const USER_STORAGE_KEY = 'biliroute_admin_user';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:5000/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Request Interceptor: Attach JWT Bearer Token automatically
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Centralized Error Formatting & Token Management
apiClient.interceptors.response.use(
  (response) => {
    // Every successful create / update / delete tells the user it went through.
    const method = (response.config.method ?? 'get').toLowerCase();
    const path = pathOf(response.config.url);
    if (MUTATING.has(method) && !response.config.silent && !NO_SUCCESS_TOAST.some((re) => re.test(path))) {
      const sent = (response.data as { message?: unknown } | undefined)?.message;
      toast.success(typeof sent === 'string' && sent.length <= 140 ? sent : fallbackSuccess(method, path));
    }
    return response;
  },
  (error: AxiosError<ApiErrorResponse>) => {
    const method = (error.config?.method ?? 'get').toLowerCase();
    const path = pathOf(error.config?.url);
    const reportable = !error.config?.silent && !NO_ERROR_TOAST.some((re) => re.test(path)) && error.response?.status !== 401;
    // Failed saves always say so; a read that fails only does when the server cannot be reached at all.
    const show = (message: string) => {
      if (reportable && (MUTATING.has(method) || !error.response)) toast.error(message);
    };
    if (error.response) {
      const status = error.response.status;

      // Token Expired / Unauthorized -> Clear local storage & dispatch event for AuthContext
      if (status === 401) {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        localStorage.removeItem(USER_STORAGE_KEY);
        window.dispatchEvent(new CustomEvent('biliroute:unauthorized'));
      }

      const errorMessage =
        error.response.data?.message ||
        (status === 403
          ? 'Administrator access required.'
          : status === 404
          ? 'Requested resource not found on server.'
          : status >= 500
          ? 'BiliRoute backend server encountered an error.'
          : 'An API error occurred.');

      show(errorMessage);
      // Status and body stay on the error, for callers that act on them (e.g. a duplicate fare rule, 409).
      return Promise.reject(Object.assign(new Error(errorMessage), { status, data: error.response.data }));
    } else if (error.request) {
      show('Unable to connect to BiliRoute Server.');
      return Promise.reject(
        new Error('Unable to connect to BiliRoute Server.')
      );
    } else {
      show(error.message || 'An unexpected error occurred.');
      return Promise.reject(new Error(error.message || 'An unexpected error occurred.'));
    }
  }
);

export default apiClient;
