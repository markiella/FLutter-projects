import { createHttp, UNAUTHORIZED_EVENT } from './http.ts';
import { API_BASE_URL } from '../lib/config.ts';
import { readToken } from '../lib/session.ts';

// When the URL is missing the app renders a configuration screen and never issues a request.
export const http = createHttp({
  baseURL: API_BASE_URL ?? 'http://config-missing.invalid',
  getToken: readToken,
  onUnauthorized: () => window.dispatchEvent(new Event(UNAUTHORIZED_EVENT)),
});
