import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastItem, type ToastKind } from '../../lib/toast';

const STYLE: Record<ToastKind, { color: string; bg: string; Icon: typeof Info; label: string }> = {
  success: { color: 'var(--status-success)', bg: 'var(--status-success-bg)', Icon: CheckCircle2, label: 'Success' },
  error: { color: 'var(--status-danger)', bg: 'var(--status-danger-bg)', Icon: AlertCircle, label: 'Error' },
  info: { color: 'var(--status-info)', bg: 'var(--status-info-bg)', Icon: Info, label: 'Notice' },
};

/** Renders the toasts raised anywhere in the panel; mounted once in App. */
export default function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => subscribeToasts(setItems), []);

  return createPortal(
    <div
      aria-live="polite"
      style={{
        position: 'fixed',
        top: '1rem',
        right: '1rem',
        left: 'auto',
        zIndex: 100000,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        width: 'min(24rem, calc(100vw - 2rem))',
        pointerEvents: 'none',
      }}
    >
      {items.map((t) => {
        const { color, bg, Icon, label } = STYLE[t.kind];
        return (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.625rem',
              padding: '0.75rem 0.875rem',
              background: bg,
              border: `1px solid ${color}`,
              borderLeft: `5px solid ${color}`,
              borderRadius: '10px',
              boxShadow: '0 8px 20px rgba(15, 23, 42, 0.15)',
              color: 'var(--text-primary)',
              animation: 'fadeIn 0.2s ease-out',
            }}
          >
            <Icon size={18} color={color} style={{ flexShrink: 0, marginTop: 1 }} aria-label={label} />
            <span style={{ flex: 1, fontSize: '0.85rem', lineHeight: 1.4, fontWeight: 500 }}>{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-secondary)', padding: 0, display: 'flex' }}
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
