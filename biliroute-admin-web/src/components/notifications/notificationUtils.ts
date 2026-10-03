import type { AppNotification, NotificationCategory } from '../../types';

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  submission: 'Submissions',
  assignment: 'Assignments',
  account: 'Accounts',
  destination: 'Destinations',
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
 * Where a notification leads in the ADMIN app. The API only sends (entityType, entityId); routing is
 * decided here so the backend never dictates frontend URLs. Returns null when there is no target.
 */
export function notificationTarget(n: Pick<AppNotification, 'entityType' | 'entityId'>): string | null {
  if (!n.entityType || !n.entityId) return null;
  switch (n.entityType) {
    case 'destination_submission':
      return `/destination-review?submission=${encodeURIComponent(n.entityId)}`;
    case 'user':
      return '/stakeholders';
    case 'destination':
      return '/destinations';
    default:
      return null;
  }
}
