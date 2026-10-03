import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { notificationApi, NOTIFICATIONS_CHANGED_EVENT } from '../../api/notification.api';
import type { AppNotification } from '../../types';
import { NotificationItem } from './NotificationItem';
import { notificationTarget } from './notificationUtils';

const POLL_MS = 30000; // same cadence as the layout's health check; persisted data + polling, no fake real-time

export const NotificationBell: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  const refreshCount = useCallback(async () => {
    try {
      setCount(await notificationApi.unreadCount());
    } catch {
      /* badge simply keeps its last value; the panel shows errors when opened */
    }
  }, []);

  const loadItems = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const page = await notificationApi.list({ limit: 10 });
      setItems(page.items);
      setCount(page.unreadCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Poll the unread count (paused while the tab is hidden) and react to changes made elsewhere in the app.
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

  // Close on outside click / Escape (focus returns to the bell).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void loadItems();
  };

  const select = async (n: AppNotification) => {
    setOpen(false);
    if (!n.readAt) {
      try { await notificationApi.markRead(n._id); } catch { /* navigation still proceeds */ }
    }
    const target = notificationTarget(n);
    if (target) navigate(target);
  };

  const markAll = async () => {
    try {
      await notificationApi.markAllRead();
      await loadItems();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to mark notifications as read.');
    }
  };

  const badge = count > 99 ? '99+' : String(count);

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        style={{
          position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '40px', height: '40px',
          borderRadius: '50%', border: '1px solid var(--card-border)', backgroundColor: open ? 'var(--status-info-bg)' : '#FFFFFF',
          color: 'var(--navy-blue)', cursor: 'pointer',
        }}
      >
        <Bell size={18} />
        {count > 0 && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute', top: '-4px', right: '-4px', minWidth: '18px', height: '18px', padding: '0 4px', borderRadius: '9999px',
              backgroundColor: 'var(--status-danger)', color: '#FFFFFF', fontSize: '0.65rem', fontWeight: 700, display: 'flex',
              alignItems: 'center', justifyContent: 'center', border: '2px solid #FFFFFF',
            }}
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fade-in"
          style={{
            position: 'absolute', right: 0, top: 'calc(100% + 10px)', width: 'min(400px, calc(100vw - 1.5rem))', zIndex: 60,
            backgroundColor: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '12px',
            boxShadow: '0 20px 40px -8px rgba(10, 46, 115, 0.25)', overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.875rem 1rem', borderBottom: '1px solid var(--card-border)' }}>
            <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>Notifications</strong>
            <span style={{ display: 'flex', gap: '0.25rem' }}>
              <button type="button" onClick={loadItems} aria-label="Refresh notifications" style={iconBtn}><RefreshCw size={14} /></button>
              <button type="button" onClick={markAll} disabled={count === 0} style={{ ...textBtn, opacity: count === 0 ? 0.5 : 1, cursor: count === 0 ? 'not-allowed' : 'pointer' }}>
                <CheckCheck size={14} /> Mark all as read
              </button>
            </span>
          </div>

          <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
            {loading && items.length === 0 && (
              <div role="status" aria-label="Loading notifications" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {[0, 1, 2].map((i) => <div key={i} style={{ height: '48px', borderRadius: '8px', backgroundColor: 'var(--status-neutral-bg)' }} />)}
              </div>
            )}
            {error && (
              <div role="alert" style={{ margin: '1rem', padding: '0.75rem', borderRadius: '8px', backgroundColor: 'var(--status-danger-bg)', color: '#991B1B', fontSize: '0.8rem' }}>
                {error} <button type="button" onClick={loadItems} style={{ ...textBtn, display: 'inline', padding: 0, textDecoration: 'underline' }}>Try again</button>
              </div>
            )}
            {!loading && !error && items.length === 0 && (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                <Bell size={28} style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }} />
                <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary)' }}>You&apos;re all caught up</p>
                <p style={{ margin: '0.25rem 0 0' }}>New submissions and updates will appear here.</p>
              </div>
            )}
            {items.map((n) => <NotificationItem key={n._id} notification={n} onSelect={select} />)}
          </div>

          <div style={{ padding: '0.625rem 1rem', borderTop: '1px solid var(--card-border)', textAlign: 'center', backgroundColor: '#f8fafc' }}>
            <Link to="/notifications" onClick={() => setOpen(false)} style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--royal-blue)', textDecoration: 'none' }}>
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

const iconBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', border: 'none', background: 'transparent',
  borderRadius: '6px', cursor: 'pointer', color: 'var(--text-secondary)',
};
const textBtn: React.CSSProperties = {
  font: 'inherit', display: 'flex', alignItems: 'center', gap: '0.3rem', border: 'none', background: 'transparent', borderRadius: '6px', padding: '0.25rem 0.5rem',
  fontSize: '0.75rem', fontWeight: 600, color: 'var(--royal-blue)',
};
