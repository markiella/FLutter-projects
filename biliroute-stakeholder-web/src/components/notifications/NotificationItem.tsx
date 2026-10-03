import type { ReactNode } from 'react';
import { FileCheck, MapPin, UserCog, User as UserIcon } from 'lucide-react';
import type { AppNotification, NotificationCategory } from '../../types/index.ts';
import { timeAgo } from '../../lib/notifications.ts';

const ICONS: Record<NotificationCategory, ReactNode> = {
  submission: <FileCheck size={16} />,
  assignment: <UserCog size={16} />,
  account: <UserIcon size={16} />,
  destination: <MapPin size={16} />,
};

/** One notification row. The entire row is a button, so it is keyboard reachable and activatable. */
export default function NotificationItem({ notification: n, onSelect }: { notification: AppNotification; onSelect: (n: AppNotification) => void }) {
  const unread = !n.readAt;
  return (
    <button type="button" className={`notif-item${unread ? ' unread' : ''}`} onClick={() => onSelect(n)} aria-label={`${unread ? 'Unread: ' : ''}${n.title}. ${n.message}`}>
      <span className="notif-icon" aria-hidden="true">{ICONS[n.category]}</span>
      <span className="notif-body">
        <span className="notif-top">
          <span className="notif-title">{n.title}</span>
          <span className="notif-time" title={new Date(n.createdAt).toLocaleString()}>{timeAgo(n.createdAt)}</span>
        </span>
        <span className="notif-msg">{n.message}</span>
      </span>
      {unread && <span className="notif-dot" aria-hidden="true" />}
    </button>
  );
}
