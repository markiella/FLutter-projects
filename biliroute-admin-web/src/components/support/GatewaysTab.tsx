import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Navigation, AlertCircle, ArrowUp, ArrowDown, X } from 'lucide-react';
import { supportAdminApi } from '../../api/supportAdmin.api';
import { startingPointAdminApi } from '../../api/startingPointAdmin.api';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import type { GatewayMode, GatewayStep, TravelGateway } from '../../types';
import { SupportModal, fieldStyle, labelStyle } from './SupportModal';

const MODES: GatewayMode[] = ['Plane', 'Bus', 'Van', 'Ferry', 'RoRo', 'Jeepney', 'Tricycle', 'Taxi', 'Walk', 'Other'];

const emptyStep = (): GatewayStep => ({ mode: 'Van', fromName: '', toName: '', durationText: '', fareText: '', note: '' });

const smallBtn: React.CSSProperties = {
  padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFF', cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center',
};

/** Support → Getting to Biliran: the ways to reach the island, shown in the app when a tourist is not there yet. */
export const GatewaysTab: React.FC = () => {
  const [items, setItems] = useState<TravelGateway[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TravelGateway | null>(null);
  const [open, setOpen] = useState(false);
  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setItems(await supportAdminApi.listGateways());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load the guides.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (g: TravelGateway) => {
    const ok = await confirm({ title: 'Delete guide', message: `Delete "${g.name}"?`, danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      await supportAdminApi.deleteGateway(g._id);
      await load();
    } catch (err: unknown) {
      await alertDialog({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Failed to delete.' });
    }
  };

  const toggleShown = async (g: TravelGateway) => {
    try {
      await supportAdminApi.updateGateway(g._id, { isActive: !g.isActive });
      await load();
    } catch {
      // the API client already shows the error toast
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '680px' }}>
          How to reach Biliran from outside (Tacloban, Ormoc, Cebu, Manila…). The tourist app shows these when the
          phone is not in Biliran yet. Keep times and fares current; hidden guides are not shown.
        </p>
        <button
          type="button"
          onClick={() => { setEditing(null); setOpen(true); }}
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--royal-blue)', color: '#FFF', border: 'none', borderRadius: '8px', padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}
        >
          <Plus size={18} /> Add guide
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: '8px', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <AlertCircle size={18} /> <span>{error}</span>
        </div>
      )}

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr><th>Guide</th><th>Steps</th><th>Arrives at</th><th>Order</th><th>Visible</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>Loading...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                No guides yet. Add one, or run <code>node src/scripts/seedGateways.js</code> in the API for drafts to check.
              </td></tr>
            ) : items.map((g) => (
              <tr key={g._id}>
                <td>
                  <strong style={{ display: 'block' }}>{g.name}</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {[g.totalTimeText, g.fareRangeText].filter(Boolean).join(' · ') || g.summary}
                  </span>
                </td>
                <td style={{ fontSize: '0.8rem' }}>{g.steps.map((s) => s.mode).join(' → ')}</td>
                <td>{g.arrivalStartingPoint || '—'}</td>
                <td>{g.sortOrder}</td>
                <td>
                  <button type="button" onClick={() => toggleShown(g)} title={g.isActive ? 'Hide from the app' : 'Show in the app'} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}>
                    {g.isActive ? <span className="badge badge-success">Shown</span> : <span className="badge badge-neutral">Hidden</span>}
                  </button>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                    <button type="button" title="Edit" onClick={() => { setEditing(g); setOpen(true); }} style={smallBtn}>
                      <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                    </button>
                    <button type="button" title="Delete" onClick={() => handleDelete(g)}
                      style={{ ...smallBtn, border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2' }}>
                      <Trash2 size={15} style={{ color: 'var(--status-danger)' }} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <GatewayForm gateway={editing} onClose={() => setOpen(false)} onSaved={async () => { setOpen(false); await load(); }} />
      )}
    </div>
  );
};

const GatewayForm: React.FC<{ gateway: TravelGateway | null; onClose: () => void; onSaved: () => Promise<void> }> = ({ gateway, onClose, onSaved }) => {
  const [name, setName] = useState(gateway?.name ?? '');
  const [summary, setSummary] = useState(gateway?.summary ?? '');
  const [steps, setSteps] = useState<GatewayStep[]>(gateway?.steps?.length ? gateway.steps : [emptyStep()]);
  const [arrival, setArrival] = useState(gateway?.arrivalStartingPoint ?? '');
  const [totalTime, setTotalTime] = useState(gateway?.totalTimeText ?? '');
  const [fareRange, setFareRange] = useState(gateway?.fareRangeText ?? '');
  const [tips, setTips] = useState((gateway?.tips ?? []).join('\n'));
  const [sortOrder, setSortOrder] = useState(String(gateway?.sortOrder ?? 100));
  const [isActive, setIsActive] = useState(gateway?.isActive ?? true);
  const [startingPoints, setStartingPoints] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    startingPointAdminApi.getAllStartingPointsAdmin()
      .then((list) => setStartingPoints(list.map((p) => p.name).sort((a, b) => a.localeCompare(b))))
      .catch(() => setStartingPoints([]));
  }, []);

  const setStep = (i: number, patch: Partial<GatewayStep>) =>
    setSteps((prev) => prev.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: number) => setSteps((prev) => {
    const j = i + by;
    if (j < 0 || j >= prev.length) return prev;
    const next = [...prev];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the guide a name, e.g. "From Tacloban (Leyte)".'); return; }
    const cleanSteps = steps.map((s) => ({ ...s, fromName: s.fromName.trim(), toName: s.toName.trim() }));
    if (cleanSteps.some((s) => !s.fromName || !s.toName)) { setError('Every step needs a "from" and a "to" place.'); return; }
    const payload: Partial<TravelGateway> = {
      name: name.trim(),
      summary: summary.trim(),
      steps: cleanSteps,
      arrivalStartingPoint: arrival,
      totalTimeText: totalTime.trim(),
      fareRangeText: fareRange.trim(),
      tips: tips.split('\n').map((t) => t.trim()).filter(Boolean),
      sortOrder: Number(sortOrder) || 0,
      isActive,
    };
    try {
      setSubmitting(true);
      if (gateway) await supportAdminApi.updateGateway(gateway._id, payload);
      else await supportAdminApi.createGateway(payload);
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SupportModal
      title={gateway ? 'Edit guide' : 'Add guide'}
      icon={<Navigation size={22} />}
      error={error}
      submitting={submitting}
      submitLabel={gateway ? 'Save Changes' : 'Add guide'}
      onClose={onClose}
      onSubmit={submit}
    >
      <div>
        <label style={labelStyle}>Name *</label>
        <input style={fieldStyle} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="From Tacloban (Leyte)" />
      </div>
      <div>
        <label style={labelStyle}>Summary</label>
        <textarea style={fieldStyle} rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={500} />
      </div>

      <div>
        <label style={labelStyle}>Steps * (in travel order)</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {steps.map((s, i) => (
            <div key={i} style={{ border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', backgroundColor: '#F8FAFC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <strong style={{ fontSize: '0.8rem' }}>Step {i + 1}</strong>
                <select style={{ ...fieldStyle, width: 'auto' }} value={s.mode} onChange={(e) => setStep(i, { mode: e.target.value as GatewayMode })}>
                  {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <span style={{ flex: 1 }} />
                <button type="button" title="Move up" onClick={() => move(i, -1)} disabled={i === 0} style={smallBtn}><ArrowUp size={14} /></button>
                <button type="button" title="Move down" onClick={() => move(i, 1)} disabled={i === steps.length - 1} style={smallBtn}><ArrowDown size={14} /></button>
                <button type="button" title="Remove step" onClick={() => setSteps((prev) => prev.filter((_, k) => k !== i))} disabled={steps.length === 1} style={smallBtn}><X size={14} /></button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <input style={fieldStyle} placeholder="From *" value={s.fromName} onChange={(e) => setStep(i, { fromName: e.target.value })} maxLength={120} />
                <input style={fieldStyle} placeholder="To *" value={s.toName} onChange={(e) => setStep(i, { toName: e.target.value })} maxLength={120} />
                <input style={fieldStyle} placeholder="Time, e.g. ~3 h" value={s.durationText} onChange={(e) => setStep(i, { durationText: e.target.value })} maxLength={60} />
                <input style={fieldStyle} placeholder="Fare, e.g. ₱200–₱250" value={s.fareText} onChange={(e) => setStep(i, { fareText: e.target.value })} maxLength={60} />
              </div>
              <input style={fieldStyle} placeholder="Note (optional)" value={s.note} onChange={(e) => setStep(i, { note: e.target.value })} maxLength={500} />
            </div>
          ))}
          <button type="button" onClick={() => setSteps((prev) => [...prev, emptyStep()])}
            style={{ ...smallBtn, alignSelf: 'flex-start', gap: '0.35rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--royal-blue)' }}>
            <Plus size={14} /> Add step
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={labelStyle}>Total time</label>
          <input style={fieldStyle} value={totalTime} onChange={(e) => setTotalTime(e.target.value)} placeholder="~4 h" maxLength={60} />
        </div>
        <div>
          <label style={labelStyle}>Fare range</label>
          <input style={fieldStyle} value={fareRange} onChange={(e) => setFareRange(e.target.value)} placeholder="₱250–₱400" maxLength={60} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={labelStyle}>Arrives at (Biliran starting point)</label>
          <select style={fieldStyle} value={arrival} onChange={(e) => setArrival(e.target.value)}>
            <option value="">— none —</option>
            {arrival && !startingPoints.includes(arrival) && <option value={arrival}>{arrival}</option>}
            {startingPoints.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Display order</label>
          <input style={fieldStyle} type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </div>
      </div>
      <div>
        <label style={labelStyle}>Tips (one per line)</label>
        <textarea style={fieldStyle} rows={3} value={tips} onChange={(e) => setTips(e.target.value)} />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} style={{ width: 18, height: 18 }} />
        Show in the tourist app
      </label>
    </SupportModal>
  );
};
