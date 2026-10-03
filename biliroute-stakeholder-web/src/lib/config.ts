/** API base URL comes only from the environment; there is deliberately no hardcoded fallback. */
const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

export const API_BASE_URL: string | null = raw ? raw.replace(/\/+$/, '') : null;
