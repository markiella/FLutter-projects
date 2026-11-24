import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Edit2, Trash2, Upload, Undo2, AlertCircle, Search, ArrowLeftRight } from 'lucide-react';
import { fareRulesApi, type FareImportRecord, type FarePlaceKind, type FareRule } from '../api/fareRules.api';
import { startingPointAdminApi } from '../api/startingPointAdmin.api';
import { destinationAdminApi } from '../api/destinationAdmin.api';
import { FareRuleFormModal, type FareRulePrefill } from '../components/fares/FareRuleFormModal';
import { FareCsvImportModal } from '../components/fares/FareCsvImportModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import { BILIRAN_MUNICIPALITIES } from '../constants/municipalities';
import { FARE_MODES } from '../constants/fares';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { toast } from '../lib/toast';
import type { Destination, StartingPoint } from '../types';

const peso = (n: number | null) => (n == null ? '—' : `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const KIND_TAG: Record<FarePlaceKind, string> = { startingPoint: '', town: 'town', destination: 'destination' };

const selectStyle: React.CSSProperties = {
  padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.85rem', backgroundColor: '#FFFFFF',
};

/**
 * Fares: the FareRules every ride the tourist sees is priced from (per head / per trip, for the passengers they enter).
 * Add, edit, delete, upload a CSV; a duplicate is refused with the rule it duplicates. Data health links here with
 * "?add=1&fromKind=…&mode=…" (a ride with no fare) or "?edit=<id>".
 */
export const FaresPage: React.FC = () => {
  const [rules, setRules] = useState<FareRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [town, setTown] = useState('');
  const [mode, setMode] = useState('');
  const [page, setPage] = useState(1);

  const [startingPoints, setStartingPoints] = useState<StartingPoint[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [imports, setImports] = useState<FareImportRecord[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FareRule | null>(null);
  const [prefill, setPrefill] = useState<FareRulePrefill | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);

  const [params, setParams] = useSearchParams();
  const { confirm, dialog } = useConfirmDialog();

  // The search box filters on the server a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setRules(await fareRulesApi.list({ ...(query ? { q: query } : {}), ...(town ? { town } : {}), ...(mode ? { mode } : {}) }));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load the fares.');
    } finally {
      setLoading(false);
    }
  }, [query, town, mode]);

  const loadImports = useCallback(async () => {
    try { setImports(await fareRulesApi.listImports()); } catch { /* the list is optional */ }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [query, town, mode]);
  useEffect(() => {
    loadImports();
    startingPointAdminApi.getAllStartingPointsAdmin().then(setStartingPoints).catch(() => {});
    destinationAdminApi.getAllDestinations().then(setDestinations).catch(() => {});
  }, [loadImports]);

  // Opened from Data health: "?add=1&fromKind=town&fromName=Naval&…&mode=Multicab" or "?edit=<id>".
  useEffect(() => {
    const editId = params.get('edit');
    if (params.get('add') === '1') {
      const place = (p: 'from' | 'to') => {
        const kind = params.get(`${p}Kind`) as FarePlaceKind | null;
        return kind ? { kind, name: params.get(`${p}Name`) ?? '', refId: params.get(`${p}Ref`) } : undefined;
      };
      setEditing(null);
      setPrefill({ from: place('from'), to: place('to'), mode: params.get('mode') ?? undefined });
      setFormOpen(true);
      setParams({}, { replace: true });
    } else if (editId) {
      fareRulesApi.get(editId)
        .then((r) => { setPrefill(null); setEditing(r); setFormOpen(true); })
        .catch(() => toast.error('That fare no longer exists.'));
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const pageItems = useMemo(() => rules.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE), [rules, page]);

  const openAdd = () => { setEditing(null); setPrefill(null); setFormOpen(true); };
  const openEdit = (r: FareRule) => { setPrefill(null); setEditing(r); setFormOpen(true); };

  const remove = async (r: FareRule) => {
    const ok = await confirm({
      title: 'Delete fare',
      message: `Delete ${r.from.name} → ${r.to.name} · ${r.mode}? Tourists will see an estimate or "Fare not yet available" for this ride until a fare is set again.`,
      danger: true,
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    try { await fareRulesApi.remove(r._id); await load(); } catch { /* toast shown */ }
  };

  const undo = async (i: FareImportRecord) => {
    const ok = await confirm({
      title: 'Undo upload',
      message: `Undo "${i.fileName || 'upload'}"? The ${i.created} fare(s) it added are removed and the ${i.updated} it changed get their earlier values back.`,
      danger: true,
      confirmLabel: 'Undo upload',
    });
    if (!ok) return;
    try { await fareRulesApi.undoImport(i._id); await Promise.all([load(), loadImports()]); } catch { /* toast shown */ }
  };

  const place = (p: FareRule['from']) => (
    <span>
      {p.name}
      {KIND_TAG[p.kind] && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '0.3rem' }}>({KIND_TAG[p.kind]})</span>}
    </span>
  );

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Fares</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0', maxWidth: '760px' }}>
            Every ride in the app is priced from these rules, per head or per trip, for the passengers the tourist enters. A ride with
            no rule shows an estimate (≈) or "Fare not yet available". Changes reach the app on the next search.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={load} disabled={loading} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '0.6rem 1rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}>
            <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} /> Refresh
          </button>
          <button type="button" onClick={() => setCsvOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFFFFF', border: '1px solid var(--royal-blue)', color: 'var(--royal-blue)', borderRadius: '8px', padding: '0.6rem 1rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}>
            <Upload size={16} /> Upload CSV
          </button>
          <button type="button" onClick={openAdd} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', border: 'none', borderRadius: '8px', padding: '0.6rem 1.2rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}>
            <Plus size={18} /> Add fare
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} /><span>{error}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input aria-label="Search fares" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search place or source" style={{ ...selectStyle, paddingLeft: '2rem', width: '240px' }} />
        </div>
        <select aria-label="Filter by town" value={town} onChange={(e) => setTown(e.target.value)} style={selectStyle}>
          <option value="">All towns</option>
          {BILIRAN_MUNICIPALITIES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="Filter by mode" value={mode} onChange={(e) => setMode(e.target.value)} style={selectStyle}>
          <option value="">All modes</option>
          {FARE_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{rules.length} fare{rules.length === 1 ? '' : 's'}</span>
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>From → To</th><th>Mode</th><th>Per head</th><th>Per trip</th><th>Max pax</th><th>Kind</th><th>Source</th><th>Updated</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && rules.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading fares…</td></tr>
            ) : pageItems.length === 0 ? (
              <tr><td colSpan={9} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No fares match.</td></tr>
            ) : pageItems.map((r) => (
              <tr key={r._id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {place(r.from)} <span>→</span> {place(r.to)}
                    {r.appliesReverse && <span title="Also applies in reverse"><ArrowLeftRight size={13} style={{ color: 'var(--teal-hover)' }} /></span>}
                  </div>
                </td>
                <td>
                  {r.mode}
                  {r.negotiable && <span className="badge badge-warning" style={{ marginLeft: '0.35rem' }}>Negotiable</span>}
                </td>
                <td>{peso(r.farePerHead)}</td>
                <td>{peso(r.farePerTrip)}</td>
                <td>{r.maxPassengers ?? '—'}</td>
                <td><span className={`badge ${r.kind === 'official' ? 'badge-success' : 'badge-neutral'}`}>{r.kind === 'official' ? 'Official' : 'Estimate'}</span></td>
                <td style={{ fontSize: '0.8rem', color: /verify/i.test(r.source) ? '#B45309' : 'var(--text-secondary)', maxWidth: '220px' }}>{r.source || '—'}</td>
                <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{new Date(r.updatedAt).toLocaleDateString()}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                    <button type="button" title="Edit fare" onClick={() => openEdit(r)} style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}>
                      <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                    </button>
                    <button type="button" title="Delete fare" onClick={() => remove(r)} style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', cursor: 'pointer' }}>
                      <Trash2 size={15} style={{ color: '#EF4444' }} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={page} totalItems={rules.length} pageSize={DEFAULT_PAGE_SIZE} onPageChange={setPage} />

      {imports.length > 0 && (
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '12px', padding: '1rem 1.25rem' }}>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 0.6rem' }}>Recent CSV uploads</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {imports.map((i) => (
              <div key={i._id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.85rem', flexWrap: 'wrap' }}>
                <strong>{i.fileName || 'upload'}</strong>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {new Date(i.createdAt).toLocaleString()}{i.createdBy ? ` · ${i.createdBy}` : ''} · {i.created} new, {i.updated} changed, {i.skipped} skipped
                </span>
                {i.undoneAt ? (
                  <span className="badge badge-neutral">Undone {new Date(i.undoneAt).toLocaleDateString()}</span>
                ) : (
                  <button type="button" onClick={() => undo(i)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.25rem 0.6rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', color: '#B91C1C', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}>
                    <Undo2 size={13} /> Undo
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <FareRuleFormModal
        isOpen={formOpen}
        rule={editing}
        prefill={prefill}
        startingPoints={startingPoints}
        destinations={destinations}
        onClose={() => setFormOpen(false)}
        onSaved={() => { setFormOpen(false); toast.success(editing ? 'Fare saved.' : 'Fare added.'); load(); }}
        onEditExisting={(r) => { setPrefill(null); setEditing(r); }}
      />
      <FareCsvImportModal
        isOpen={csvOpen}
        onClose={() => setCsvOpen(false)}
        onImported={() => { load(); loadImports(); }}
      />
    </div>
  );
};
