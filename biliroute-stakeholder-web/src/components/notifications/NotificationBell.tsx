import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { services } from '../../api/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { isSuspendedError } from '../../lib/errors.ts';
import { NOTIFICATIONS_CHANGED_EVENT, notificationTarget } from '../../lib/notifications.ts';
import type { AppNotification } from '../../types/index.ts';
import NotificationItem from './NotificationItem.tsx';

const POLL_MS = 30000; // persisted data + polling; no simulated real-time

export default function NotificationBell() {
  const { refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  // A suspended account gets 403 here; re-checking /auth/me makes the app show the suspended notice.
  const handleFailure = useCallback((e: unknown) => {
    if (isSuspendedError(e)) void refreshUser().catch(() => undefined);
  }, [refreshUser]);

  const refreshCount = useCallback(async () => {
    try { setCount(await services.unreadCount()); } catch (e) { handleFailure(e); }
  }, [handleFailure]);

  const loadItems = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const page = await services.notifications({ limit: 10 });
      setItems(page.items); setCount(page.unreadCount);
    } catch (e) {
      handleFailure(e);
      setError(e instanceof Error ? e.message : 'Failed to load notifications.');
    } finally { setLoading(false); }
  }, [handleFailure]);

  useEffect(() => {
    void refreshCount();
    const tick = () => { if (document.visibilityState === 'visible') void refreshCount(); };
    const id = window.setInterval(tick, POLL_MS);
    const onChanged = () => { void refreshCount(); if (open) void loadItems(); };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
      window.removeEventListener('focus', tick);
    };
  }, [refreshCount, loadItems, open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const toggle = () => { const next = !open; setOpen(next); if (next) void loadItems(); };

  const select = async (n: AppNotification) => {
    setOpen(false);
    if (!n.readAt) {
      try { await services.markRead(n._id); window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT)); } catch { /* still navigate */ }
    }
    const target = notificationTarget(n);
    if (target) navigate(target);
  };

  const markAll = async () => {
    try { await services.markAllRead(); await loadItems(); window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to mark notifications as read.'); }
  };

  return (
    <div ref={rootRef} className="bell-wrap">
      <button ref={buttonRef} type="button" className="bell-btn" onClick={toggle} aria-haspopup="dialog" aria-expanded={open}
        aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}>
        <Bell size={18} aria-hidden="true" />
        {count > 0 && <span className="bell-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <strong>Notifications</strong>
            <span className="row" style={{ gap: '.25rem' }}>
              <button type="button" className="icon-btn" style={{ color: 'var(--text-secondary)' }} onClick={loadItems} aria-label="Refresh notifications"><RefreshCw size={14} /></button>
              <button type="button" className="btn ghost small" onClick={markAll} disabled={count === 0}><CheckCheck size={14} aria-hidden="true" /> Mark all as read</button>
            </span>
          </div>
          <div className="notif-list">
            {loading && items.length === 0 && (
              <div role="status" aria-label="Loading notifications" style={{ padding: '1rem', display: 'grid', gap: '.75rem' }}>
                {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 48 }} />)}
              </div>
            )}
            {error && <div className="banner error" role="alert" style={{ margin: '1rem' }}>{error} <button type="button" className="btn ghost small" onClick={loadItems}>Try again</button></div>}
            {!loading && !error && items.length === 0 && (
              <div className="empty"><Bell size={28} aria-hidden="true" /><h3>You&apos;re all caught up</h3><p className="small" style={{ margin: 0 }}>Updates about your submissions will appear here.</p></div>
            )}
            {items.map((n) => <NotificationItem key={n._id} notification={n} onSelect={select} />)}
          </div>
          <div className="notif-foot"><Link to="/notifications" onClick={() => setOpen(false)}>View all notifications</Link></div>
        </div>
      )}
    </div>
  );
}
