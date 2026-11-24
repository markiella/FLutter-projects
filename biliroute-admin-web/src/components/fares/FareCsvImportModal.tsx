import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, Download, AlertCircle, CheckCircle } from 'lucide-react';
import { fareRulesApi, type FareImportPlan, type FareImportRow } from '../../api/fareRules.api';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Called after the upload was confirmed and applied. */
  onImported: () => void;
}

const TEMPLATE = [
  'From,To,Mode,Per head,Per trip,Max passengers,Negotiable,Reverse,Kind,Source',
  'Bus/Van Terminal,Kawayan Terminal,Multicab,75,,,,yes,official,LGU fare matrix 2026',
  'Kawayan Port,Sambawan Island,Boat Charter,,"2,000",10,yes,,estimate,Kawayan boatmen',
].join('\r\n');

const ACTION: Record<FareImportRow['action'], { label: string; cls: string }> = {
  create: { label: 'New', cls: 'badge-success' },
  update: { label: 'Change', cls: 'badge-info' },
  unchanged: { label: 'Same', cls: 'badge-neutral' },
  skip: { label: 'Skipped', cls: 'badge-warning' },
};

export const FareCsvImportModal: React.FC<Props> = ({ isOpen, onClose, onImported }) => {
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState('');
  const [plan, setPlan] = useState<FareImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const reset = () => { setFileName(''); setCsv(''); setPlan(null); setError(null); };
  const close = () => { reset(); onClose(); };

  const pick = async (file: File | undefined) => {
    reset();
    if (!file) return;
    if (file.size > 900_000) { setError('The file is too large (at most about 2,000 fares at a time).'); return; }
    const text = await file.text();
    setFileName(file.name);
    setCsv(text);
    try {
      setBusy(true);
      setPlan(await fareRulesApi.importCsv(text, file.name, true));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    try {
      setBusy(true);
      await fareRulesApi.importCsv(csv, fileName, false);
      onImported();
      close();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not apply the file.');
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fares-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const s = plan?.summary;
  const toApply = s ? s.create + s.update : 0;

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(10, 46, 115, 0.5)', backdropFilter: 'blur(4px)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
      <div className="fade-in" role="dialog" aria-label="Upload fares" style={{ width: '100%', maxWidth: '980px', maxHeight: '92vh', display: 'flex', flexDirection: 'column', backgroundColor: '#FFFFFF', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', border: '1px solid var(--card-border)', overflow: 'hidden' }}>
        <div style={{ padding: '1.1rem 1.5rem', backgroundColor: 'var(--navy-blue)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Upload size={22} style={{ color: 'var(--teal)' }} />
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Upload fares (CSV)</h2>
          </div>
          <button type="button" aria-label="Close" onClick={close} style={{ background: 'transparent', border: 'none', color: 'var(--text-sidebar)', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem', overflowY: 'auto' }}>
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            One fare per row. Places by name, exactly as they are named here (starting points, towns, destinations). Columns: From, To,
            Mode, Per head, Per trip, Max passengers, Negotiable, Reverse, Kind, Source. You first see what the file would do; nothing
            is saved until you confirm, and a confirmed upload can be undone.
          </p>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center', padding: '0.55rem 1rem', borderRadius: '8px', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, cursor: 'pointer', fontSize: '0.86rem' }}>
              <Upload size={16} /> Choose CSV file
              <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <button type="button" onClick={downloadTemplate} style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'center', padding: '0.55rem 1rem', borderRadius: '8px', border: '1px solid var(--card-border)', backgroundColor: '#FFFFFF', fontWeight: 600, cursor: 'pointer', fontSize: '0.86rem' }}>
              <Download size={16} /> Template
            </button>
            {fileName && <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{fileName}</span>}
            {busy && <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Working…</span>}
          </div>

          {error && (
            <div style={{ padding: '0.75rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <AlertCircle size={18} /><span>{error}</span>
            </div>
          )}

          {plan && s && (
            <>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
                <span className="badge badge-success">{s.create} new</span>
                <span className="badge badge-info">{s.update} changed</span>
                <span className="badge badge-neutral">{s.unchanged} unchanged</span>
                <span className="badge badge-warning">{s.skip} skipped</span>
                <span style={{ color: 'var(--text-muted)' }}>of {s.rows} rows · dry run, nothing saved yet</span>
              </div>
              <div className="table-container" style={{ maxHeight: '48vh', overflowY: 'auto' }}>
                <table className="admin-table">
                  <thead>
                    <tr><th>Line</th><th>From → To</th><th>Mode</th><th>Per head</th><th>Per trip</th><th>Result</th><th>Details</th></tr>
                  </thead>
                  <tbody>
                    {plan.rows.map((r) => (
                      <tr key={r.line}>
                        <td>{r.line}</td>
                        <td>{r.from} → {r.to}</td>
                        <td>{r.mode}</td>
                        <td>{r.farePerHead || '—'}</td>
                        <td>{r.farePerTrip || '—'}</td>
                        <td><span className={`badge ${ACTION[r.action].cls}`}>{ACTION[r.action].label}</span></td>
                        <td style={{ fontSize: '0.8rem', color: r.action === 'skip' ? '#92400E' : 'var(--text-secondary)' }}>
                          {r.error ?? r.changes?.join('; ') ?? ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div style={{ padding: '0.9rem 1.5rem', borderTop: '1px solid var(--card-border)', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', alignItems: 'center' }}>
          {plan && toApply === 0 && <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginRight: 'auto' }}>Nothing to apply.</span>}
          <button type="button" onClick={close} style={{ padding: '0.55rem 1.1rem', borderRadius: '8px', border: '1px solid var(--card-border)', backgroundColor: '#FFFFFF', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
          <button
            type="button" onClick={confirmImport} disabled={!plan || toApply === 0 || busy}
            style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center', padding: '0.55rem 1.25rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, cursor: !plan || toApply === 0 ? 'not-allowed' : 'pointer', opacity: !plan || toApply === 0 || busy ? 0.55 : 1 }}
          >
            <CheckCircle size={16} /> Apply {toApply} fare{toApply === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
