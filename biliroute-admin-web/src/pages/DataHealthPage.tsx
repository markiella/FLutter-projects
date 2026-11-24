import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, HeartPulse, RefreshCw } from 'lucide-react';
import { dataHealthApi } from '../api/dataHealth.api';
import type { DataHealth, DataHealthCheck, DataHealthSeverity } from '../api/dataHealth.api';

const SEVERITY: Record<DataHealthSeverity, { label: string; color: string; bg: string }> = {
  high: { label: 'High', color: 'var(--status-danger)', bg: 'var(--status-danger-bg)' },
  medium: { label: 'Medium', color: 'var(--status-warning)', bg: 'var(--status-warning-bg)' },
  low: { label: 'Low', color: 'var(--status-info)', bg: 'var(--status-info-bg)' },
};

const cardStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  border: '1px solid var(--card-border)',
  borderRadius: '12px',
  padding: '1rem 1.25rem',
};

const Tile: React.FC<{ label: string; value: number; color?: string }> = ({ label, value, color }) => (
  <div style={{ ...cardStyle, minWidth: 130, flex: '1 1 130px' }}>
    <div style={{ fontSize: '1.75rem', fontWeight: 800, color: color ?? 'var(--text-primary)' }}>{value}</div>
    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{label}</div>
  </div>
);

const CheckCard: React.FC<{ check: DataHealthCheck }> = ({ check }) => {
  const sev = SEVERITY[check.severity];
  const ok = check.status === 'ok';
  return (
    <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        {ok ? <CheckCircle2 size={18} color="var(--status-success)" /> : <AlertCircle size={18} color={sev.color} />}
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, flex: 1 }}>{check.title}</h3>
        {ok ? (
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--status-success)' }}>All clear</span>
        ) : (
          <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '0.15rem 0.55rem', borderRadius: 999, color: sev.color, backgroundColor: sev.bg }}>
            {sev.label} · {check.count}
          </span>
        )}
      </div>
      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>{check.why}</p>
      {!ok && (
        <>
          <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.1rem', fontSize: '0.82rem', color: 'var(--text-primary)', display: 'grid', gap: '0.15rem' }}>
            {check.items.map((item, i) => {
              const text = typeof item === 'string' ? item : item.text;
              const action = typeof item === 'string' ? undefined : item.action;
              return (
                <li key={`${i}-${text}`}>
                  {text}
                  {action && (
                    <Link to={action.path} style={{ marginLeft: '0.5rem', fontSize: '0.76rem', fontWeight: 700, color: 'var(--royal-blue)', textDecoration: 'none', padding: '0.05rem 0.45rem', border: '1px solid var(--royal-blue)', borderRadius: '6px', whiteSpace: 'nowrap' }}>
                      {action.label}
                    </Link>
                  )}
                </li>
              );
            })}
            {check.more > 0 && <li style={{ color: 'var(--text-muted)', listStyle: 'none', marginLeft: '-1.1rem' }}>…and {check.more} more</li>}
          </ul>
          <div>
            <Link to={check.fix.path} style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--teal-hover)', textDecoration: 'none' }}>
              Fix in {check.fix.label} →
            </Link>
          </div>
        </>
      )}
    </div>
  );
};

export const DataHealthPage: React.FC = () => {
  const [data, setData] = useState<DataHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await dataHealthApi.get());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load the data health report.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const attention = data?.checks.filter((c) => c.status === 'attention') ?? [];
  const clear = data?.checks.filter((c) => c.status === 'ok') ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <HeartPulse size={26} style={{ color: 'var(--teal)' }} />
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0 }}>Data Health</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0' }}>
            Placeholders, drafts and gaps that tourists can still see. Fill each one in with real information from the Tourism Office.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', border: '1px solid var(--card-border)', backgroundColor: '#FFFFFF', borderRadius: 8, padding: '0.5rem 0.9rem', fontSize: '0.85rem', fontWeight: 600, cursor: loading ? 'wait' : 'pointer' }}
        >
          <RefreshCw size={15} /> {loading ? 'Checking…' : 'Check again'}
        </button>
      </div>

      {error && <div style={{ color: '#991B1B', fontSize: '0.9rem' }}>{error}</div>}

      {data && (
        <>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Tile label="Need attention" value={data.summary.needAttention} />
            <Tile label="High" value={data.summary.high} color={data.summary.high ? 'var(--status-danger)' : undefined} />
            <Tile label="Medium" value={data.summary.medium} color={data.summary.medium ? 'var(--status-warning)' : undefined} />
            <Tile label="Low" value={data.summary.low} />
            <Tile label="All clear" value={data.summary.ok} color="var(--status-success)" />
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Checked {new Date(data.generatedAt).toLocaleString()}</div>

          {(['high', 'medium', 'low'] as DataHealthSeverity[]).map((sev) => {
            const list = attention.filter((c) => c.severity === sev);
            if (list.length === 0) return null;
            return (
              <section key={sev} style={{ display: 'grid', gap: '0.75rem' }}>
                <h2 style={{ fontSize: '0.8rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: SEVERITY[sev].color, margin: 0 }}>
                  {SEVERITY[sev].label} priority
                </h2>
                {list.map((c) => <CheckCard key={c.id} check={c} />)}
              </section>
            );
          })}

          {clear.length > 0 && (
            <section style={{ display: 'grid', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '0.8rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--status-success)', margin: 0 }}>
                All clear
              </h2>
              {clear.map((c) => <CheckCard key={c.id} check={c} />)}
            </section>
          )}
        </>
      )}
      {!data && loading && <div style={{ color: 'var(--text-muted)' }}>Checking the data…</div>}
    </div>
  );
};
