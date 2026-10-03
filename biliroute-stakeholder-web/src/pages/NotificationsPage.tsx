import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { services } from '../api/api.ts';
import NotificationItem from '../components/notifications/NotificationItem.tsx';
import { EmptyState, ErrorBanner, Skeleton } from '../components/common/ui.tsx';
import { CATEGORY_LABELS, NOTIFICATIONS_CHANGED_EVENT, notificationTarget } from '../lib/notifications.ts';
import type { AppNotification, NotificationCategory } from '../types/index.ts';

type Filter = 'all' | 'unread' | NotificationCategory;
const FILTERS: Filter[] = ['all', 'unread', 'submission', 'assignment', 'account', 'destination'];
const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<AppNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async (nextPage: number, append: boolean) => {
    setLoading(true); setError(null);
    try {
      const res = await services.notifications({
        page: nextPage, limit: PAGE_SIZE,
        unread: filter === 'unread' || undefined,
        category: filter !== 'all' && filter !== 'unread' ? filter : undefined,
      });
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      setTotal(res.total); setUnread(res.unreadCount); setPage(nextPage);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notifications.');
    } finally { setLoading(false); }
  }, [filter]);

  useEffect(() => { void load(1, false); }, [load]);

  const changed = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));

  const select = async (n: AppNotification) => {
    if (!n.readAt) {
      try {
        await services.markRead(n._id);
        setItems((prev) => prev.map((x) => (x._id === n._id ? { ...x, readAt: new Date().toISOString() } : x)));
        setUnread((u) => Math.max(0, u - 1));
        changed();
      } catch { /* still navigate */ }
    }
    const target = notificationTarget(n);
    if (target) navigate(target);
  };

  const markAll = async () => {
    try { await services.markAllRead(); await load(1, false); changed(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to mark notifications as read.'); }
  };

  return (
    <div className="stack fade-in">
      <div className="row between">
        <p className="muted" style={{ margin: 0 }}>{unread > 0 ? `${unread} unread` : 'All caught up'} · {total} for this filter</p>
        <div className="row">
          <button type="button" className="btn secondary" onClick={() => load(1, false)} disabled={loading}><RefreshCw size={16} aria-hidden="true" /> Refresh</button>
          <button type="button" className="btn secondary" onClick={markAll} disabled={unread === 0}><CheckCheck size={16} aria-hidden="true" /> Mark all as read</button>
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="Filter notifications">
        {FILTERS.map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'unread' ? 'Unread' : CATEGORY_LABELS[f]}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load(1, false)} />}

      {loading && items.length === 0 && (
        <div className="card" role="status" aria-label="Loading notifications" style={{ display: 'grid', gap: '.75rem' }}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={44} />)}
        </div>
      )}
      {!loading && !error && items.length === 0 && (
        <EmptyState title="No notifications" icon={<Bell size={32} aria-hidden="true" />}>Nothing matches this filter yet.</EmptyState>
      )}
      {items.length > 0 && <div className="card flush">{items.map((n) => <NotificationItem key={n._id} notification={n} onSelect={select} />)}</div>}

      {items.length < total && (
        <div style={{ textAlign: 'center' }}>
          <button type="button" className="btn secondary" onClick={() => load(page + 1, true)} disabled={loading}>{loading ? 'Loading…' : 'Load more'}</button>
        </div>
      )}
    </div>
  );
}
