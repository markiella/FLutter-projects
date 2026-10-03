import { useEffect, useRef, type ReactNode } from 'react';
import type { SubmissionStatus, PublicationStatus } from '../../types/index.ts';

export function StatusBadge({ status }: { status: SubmissionStatus | PublicationStatus | 'suspended' | 'active' | string }) {
  const cls = ['pending', 'approved', 'rejected', 'draft', 'published', 'archived', 'suspended', 'active'].includes(status) ? status : 'neutral';
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <CardSkeleton rows={4} label={label} />;
}

export function ErrorBanner({ message, details, onRetry }: { message: string; details?: string[]; onRetry?: () => void }) {
  return (
    <div className="banner error" role="alert">
      <strong>{message}</strong>
      {details && details.length > 0 && <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
      {onRetry && <p style={{ margin: '.5rem 0 0' }}><button type="button" className="btn small secondary" onClick={onRetry}>Try again</button></p>}
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return <div className="card empty">{icon}<h3>{title}</h3><div>{children}</div></div>;
}

/** Placeholder block shown while data loads (same idea as the Admin Web dashboard skeletons). */
export function Skeleton({ height = 16, width = '100%' }: { height?: number; width?: number | string }) {
  return <div className="skeleton" aria-hidden="true" style={{ height, width }} />;
}

export function CardSkeleton({ rows = 3, label = 'Loading…' }: { rows?: number; label?: string }) {
  return (
    <div className="card" role="status" aria-label={label}>
      <div style={{ display: 'grid', gap: '.75rem' }}>
        <Skeleton height={14} width="40%" />
        {Array.from({ length: rows }, (_, i) => <Skeleton key={i} height={i === 0 ? 30 : 12} width={i === 0 ? '55%' : `${85 - i * 12}%`} />)}
      </div>
    </div>
  );
}

interface DialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Accessible modal: role=dialog, focus moves in and is restored, Tab is trapped, Escape cancels (unless busy). */
export function ConfirmDialog({ title, children, confirmLabel, busy, danger, onConfirm, onCancel }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    return () => previous?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !busy) { e.stopPropagation(); onCancel(); return; }
    if (e.key !== 'Tab') return;
    const items = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select, textarea');
    if (!items || items.length === 0) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="overlay" onKeyDown={onKeyDown}>
      <div ref={ref} className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
        <h2 id="dlg-title">{title}</h2>
        <div>{children}</div>
        <div className="actions">
          <button type="button" className="btn secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className={`btn${danger ? ' danger' : ''}`} onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
