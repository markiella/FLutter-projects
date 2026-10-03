import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw, AlertCircle } from 'lucide-react';
import { notificationApi } from '../api/notification.api';
import { NotificationItem } from '../components/notifications/NotificationItem';
import { CATEGORY_LABELS, notificationTarget } from '../components/notifications/notificationUtils';
import type { AppNotification, NotificationCategory } from '../types';

type Filter = 'all' | 'unread' | NotificationCategory;
const FILTERS: Filter[] = ['all', 'unread', 'submission', 'assignment', 'account', 'destination'];
const PAGE_SIZE = 20;

export const NotificationsPage: React.FC = () => {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<AppNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async (nextPage: number, append: boolean) => {
    try {
      setLoading(true);
      setError(null);
      const res = await notificationApi.list({
        page: nextPage, limit: PAGE_SIZE,
        unread: filter === 'unread' || undefined,
        category: filter !== 'all' && filter !== 'unread' ? filter : undefined,
      });
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      setTotal(res.total);
      setUnread(res.unreadCount);
      setPage(nextPage);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { void load(1, false); }, [load]);

  const select = async (n: AppNotification) => {
    if (!n.readAt) {
      try {
        await notificationApi.markRead(n._id);
        setItems((prev) => prev.map((x) => (x._id === n._id ? { ...x, readAt: new Date().toISOString() } : x)));
        setUnread((u) => Math.max(0, u - 1));
      } catch { /* still navigate */ }
    }
    const target = notificationTarget(n);
    if (target) navigate(target);
  };

  const markAll = async () => {
    try {
      await notificationApi.markAllRead();
      await load(1, false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to mark notifications as read.');
    }
  };

  const btn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '860px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
          {unread > 0 ? `${unread} unread` : 'All caught up'} · {total} shown for this filter
        </p>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" onClick={() => load(1, false)} style={btn}><RefreshCw size={16} /> Refresh</button>
          <button type="button" onClick={markAll} disabled={unread === 0} style={{ ...btn, opacity: unread === 0 ? 0.5 : 1, cursor: unread === 0 ? 'not-allowed' : 'pointer' }}>
            <CheckCheck size={16} /> Mark all as read
          </button>
        </div>
      </div>

      <div role="group" aria-label="Filter notifications" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f} type="button" aria-pressed={active} onClick={() => setFilter(f)}
              style={{ padding: '0.4rem 0.9rem', borderRadius: '9999px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', border: `1px solid ${active ? 'var(--royal-blue)' : 'var(--card-border)'}`, backgroundColor: active ? 'var(--royal-blue)' : '#FFFFFF', color: active ? '#FFFFFF' : 'var(--text-secondary)' }}
            >
              {f === 'all' ? 'All' : f === 'unread' ? 'Unread' : CATEGORY_LABELS[f]}
            </button>
          );
        })}
      </div>

      {error && (
        <div role="alert" style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} /> {error}
        </div>
      )}

      <div className="admin-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading && items.length === 0 && <div role="status" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading notifications…</div>}
        {!loading && !error && items.length === 0 && (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Bell size={32} style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }} />
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary)' }}>No notifications</p>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>Nothing matches this filter yet.</p>
          </div>
        )}
        {items.map((n) => <NotificationItem key={n._id} notification={n} onSelect={select} />)}
      </div>

      {items.length < total && (
        <button type="button" onClick={() => load(page + 1, true)} disabled={loading} style={{ ...btn, alignSelf: 'center' }}>
          {loading ? 'Loading…' : 'Load more'}
        </button>
      )}
    </div>
  );
};
