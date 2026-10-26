export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

type Listener = (items: ToastItem[]) => void;

/**
 * Tiny toast store usable from anywhere (React components and the axios interceptors alike).
 * The <Toaster /> component subscribes and renders whatever is in here.
 */
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<Listener>();
const recent = new Map<string, number>();

const LIFETIME_MS: Record<ToastKind, number> = { success: 3500, info: 4000, error: 6500 };
const MAX_VISIBLE = 4;

const emit = () => listeners.forEach((l) => l(items));

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(kind: ToastKind, message: string) {
  const text = message.trim();
  if (!text) return;
  // The same message twice within 1.5 s (a double click, or a page and the interceptor both reporting) shows once.
  const key = `${kind}:${text}`;
  const now = Date.now();
  if ((recent.get(key) ?? 0) > now - 1500) return;
  recent.set(key, now);

  const id = nextId++;
  items = [...items, { id, kind, message: text }].slice(-MAX_VISIBLE);
  emit();
  setTimeout(() => dismissToast(id), LIFETIME_MS[kind]);
}

export const toast = {
  success: (message: string) => push('success', message),
  error: (message: string) => push('error', message),
  info: (message: string) => push('info', message),
};

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(items);
  return () => {
    listeners.delete(listener);
  };
}
