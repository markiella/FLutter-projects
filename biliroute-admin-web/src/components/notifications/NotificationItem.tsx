import React from 'react';
import { FileCheck, UserCog, MapPin, User as UserIcon } from 'lucide-react';
import type { AppNotification, NotificationCategory } from '../../types';
import { timeAgo } from './notificationUtils';

const ICONS: Record<NotificationCategory, React.ReactNode> = {
  submission: <FileCheck size={16} />,
  assignment: <UserCog size={16} />,
  account: <UserIcon size={16} />,
  destination: <MapPin size={16} />,
};

interface Props {
  notification: AppNotification;
  onSelect: (n: AppNotification) => void;
}

/** One row. The whole row is a button so it is reachable and activatable by keyboard. */
export const NotificationItem: React.FC<Props> = ({ notification: n, onSelect }) => {
  const unread = !n.readAt;
  return (
    <button
      type="button"
      onClick={() => onSelect(n)}
      aria-label={`${unread ? 'Unread: ' : ''}${n.title}. ${n.message}`}
      style={{
        display: 'flex', gap: '0.75rem', width: '100%', textAlign: 'left', cursor: 'pointer',
        padding: '0.875rem 1rem', border: 'none', borderBottom: '1px solid var(--card-border)',
        borderLeft: unread ? '3px solid var(--teal)' : '3px solid transparent',
        backgroundColor: unread ? 'var(--status-info-bg)' : 'var(--card-bg)', font: 'inherit',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: unread ? 'var(--royal-blue)' : 'var(--status-neutral-bg)', color: unread ? '#FFFFFF' : 'var(--text-secondary)',
        }}
      >
        {ICONS[n.category]}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.8125rem', fontWeight: unread ? 700 : 500, color: 'var(--text-primary)' }}>{n.title}</span>
          <span title={new Date(n.createdAt).toLocaleString()} style={{ fontSize: '0.7rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
            {timeAgo(n.createdAt)}
          </span>
        </span>
        <span style={{ display: 'block', marginTop: '0.15rem', fontSize: '0.78rem', lineHeight: 1.4, color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
          {n.message}
        </span>
      </span>
      {unread && <span aria-hidden="true" style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--royal-blue)', alignSelf: 'center', flexShrink: 0 }} />}
    </button>
  );
};
