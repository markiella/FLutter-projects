import type { AppNotification, NotificationCategory } from '../types/index.ts';

export const NOTIFICATIONS_CHANGED_EVENT = 'biliroute-stakeholder:notifications-changed';

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  submission: 'Submissions',
  assignment: 'Assignments',
  account: 'Account',
  destination: 'Destination',
};

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a short date. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 45) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(m, 1)} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(t).toLocaleDateString();
}

/**
 * Where a notification leads in the STAKEHOLDER app (the API only sends type + entity reference).
 * A rejection goes straight to the correction form; other submission events open that submission in
 * the history; assignment/destination events go to My Destination; account events to Account.
 */
export function notificationTarget(n: Pick<AppNotification, 'type' | 'category' | 'entityType' | 'entityId'>): string | null {
  if (n.type === 'submission_rejected' && n.entityId) return `/submissions/${encodeURIComponent(n.entityId)}/resubmit`;
  if (n.entityType === 'destination_submission' && n.entityId) return `/submissions?open=${encodeURIComponent(n.entityId)}`;
  if (n.category === 'account') return '/account';
  if (n.category === 'destination' || n.category === 'assignment') return '/my-destination';
  return null;
}
