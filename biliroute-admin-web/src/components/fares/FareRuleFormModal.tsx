import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Receipt, AlertCircle, AlertTriangle } from 'lucide-react';
import { BILIRAN_MUNICIPALITIES } from '../../constants/municipalities';
import { FARE_MODES, FARE_KINDS, NEGOTIABLE_MODES, type FareKind } from '../../constants/fares';
import {
  fareRulesApi, isDuplicateError,
  type FarePlace, type FarePlaceKind, type FareRule, type FareRulePayload,
} from '../../api/fareRules.api';
import type { Destination, StartingPoint } from '../../types';

/** A rule to start the form from (Data health "Add fare"): either end and the mode may be given. */
export interface FareRulePrefill {
  from?: Partial<FarePlace>;
  to?: Partial<FarePlace>;
  mode?: string;
}

interface Props {
  isOpen: boolean;
  /** The rule being edited, or null to add one. */
  rule: FareRule | null;
  prefill?: FareRulePrefill | null;
  startingPoints: StartingPoint[];
  destinations: Destination[];
  onClose: () => void;
  onSaved: (rule: FareRule) => void;
  /** The admin chose to edit the existing rule instead of saving a duplicate. */
  onEditExisting: (rule: FareRule) => void;
}

const KIND_LABEL: Record<FarePlaceKind, string> = { startingPoint: 'Starting point', town: 'Town', destination: 'Destination' };

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.88rem', backgroundColor: '#FFFFFF',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '0.3rem' };
const hintStyle: React.CSSProperties = { fontSize: '0.72rem', color: 'var(--text-muted)', margin: '0.25rem 0 0' };

/** One end of the fare: what kind of place, then the place from that list (never typed). */
const PlacePicker: React.FC<{
  label: string;
  kind: FarePlaceKind;
  value: string; // refId, or the town's name
  onKind: (k: FarePlaceKind) => void;
  onValue: (v: string) => void;
  startingPoints: StartingPoint[];
  destinations: Destination[];
}> = ({ label, kind, value, onKind, onValue, startingPoints, destinations }) => {
  const options = kind === 'town'
    ? BILIRAN_MUNICIPALITIES.map((t) => ({ value: t, label: t }))
    : kind === 'startingPoint'
      ? startingPoints.map((p) => ({ value: p._id, label: `${p.name} (${p.municipality}${p.status === 'active' ? '' : ', inactive'})` }))
      : destinations.map((d) => ({ value: d._id, label: d.name }));
  return (
    <div>
      <label style={labelStyle}>{label} *</label>
      <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '0.5rem' }}>
        <select aria-label={`${label} kind`} style={inputStyle} value={kind} onChange={(e) => { onKind(e.target.value as FarePlaceKind); onValue(''); }}>
          {(Object.keys(KIND_LABEL) as FarePlaceKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <select aria-label={label} style={inputStyle} value={value} onChange={(e) => onValue(e.target.value)} required>
          <option value="">Select…</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    </div>
  );
};

const describe = (r: FareRule) => {
  const amount = r.farePerHead != null ? `₱${r.farePerHead.toFixed(2)} per head` : r.farePerTrip != null ? `₱${r.farePerTrip.toFixed(2)} per trip` : 'negotiable';
  return `${r.from.name} → ${r.to.name} · ${r.mode} · ${amount}${r.appliesReverse ? ' · also in reverse' : ''}`;
};

export const FareRuleFormModal: React.FC<Props> = ({
  isOpen, rule, prefill, startingPoints, destinations, onClose, onSaved, onEditExisting,
}) => {
  const [fromKind, setFromKind] = useState<FarePlaceKind>('startingPoint');
  const [fromValue, setFromValue] = useState('');
  const [toKind, setToKind] = useState<FarePlaceKind>('startingPoint');
  const [toValue, setToValue] = useState('');
  const [mode, setMode] = useState('');
  const [perHead, setPerHead] = useState('');
  const [perTrip, setPerTrip] = useState('');
  const [maxPassengers, setMaxPassengers] = useState('');
  const [negotiable, setNegotiable] = useState(false);
  const [negotiableTouched, setNegotiableTouched] = useState(false);
  const [appliesReverse, setAppliesReverse] = useState(false);
  const [kind, setKind] = useState<FareKind>('official');
  const [source, setSource] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<FareRule[] | null>(null);
  const [saving, setSaving] = useState(false);

  /** The value a picker holds for a place: its id, or a town's name (a stored name is matched to the lists). */
  const valueOf = useMemo(() => (p?: Partial<FarePlace>): string => {
    if (!p) return '';
    if (p.kind === 'town') return BILIRAN_MUNICIPALITIES.find((t) => t.toLowerCase() === String(p.name || '').toLowerCase()) ?? '';
    if (p.refId) return String(p.refId);
    const list = p.kind === 'destination' ? destinations : startingPoints;
    return list.find((x) => x.name === p.name)?._id ?? '';
  }, [destinations, startingPoints]);

  useEffect(() => {
    if (!isOpen) return;
    const from = rule?.from ?? prefill?.from;
    const to = rule?.to ?? prefill?.to;
    const m = rule?.mode ?? prefill?.mode ?? '';
    setFromKind((from?.kind as FarePlaceKind) ?? 'startingPoint');
    setFromValue(valueOf(from));
    setToKind((to?.kind as FarePlaceKind) ?? 'startingPoint');
    setToValue(valueOf(to));
    setMode(FARE_MODES.includes(m as never) ? m : '');
    setPerHead(rule?.farePerHead != null ? String(rule.farePerHead) : '');
    setPerTrip(rule?.farePerTrip != null ? String(rule.farePerTrip) : '');
    setMaxPassengers(rule?.maxPassengers != null ? String(rule.maxPassengers) : '');
    setNegotiable(rule ? rule.negotiable : NEGOTIABLE_MODES.includes(m));
    setNegotiableTouched(Boolean(rule));
    setAppliesReverse(rule?.appliesReverse ?? false);
    setKind(rule?.kind ?? 'official');
    setSource(rule?.source ?? '');
    setError(null);
    setDuplicates(null);
  }, [isOpen, rule, prefill, valueOf]);

  if (!isOpen) return null;

  const end = (k: FarePlaceKind, v: string) => (k === 'town' ? { kind: k, name: v } : { kind: k, refId: v });
  const amount = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[₱,\s]/g, '')));

  const save = async (allowDuplicate = false) => {
    setError(null);
    if (!fromValue || !toValue) { setError('Pick both places from the lists.'); return; }
    if (fromKind === toKind && fromValue === toValue) { setError('From and To must be different places.'); return; }
    if (!mode) { setError('Pick the mode.'); return; }
    const head = amount(perHead);
    const trip = amount(perTrip);
    const max = amount(maxPassengers);
    if ([head, trip, max].some((n) => n !== null && (!Number.isFinite(n) || n < 0))) { setError('Fares and max passengers must be numbers of at least 0.'); return; }
    if (head === null && trip === null && !negotiable) { setError('Give a per head or per trip fare, or mark it negotiable.'); return; }
    const payload: FareRulePayload = {
      from: end(fromKind, fromValue), to: end(toKind, toValue), mode,
      farePerHead: head, farePerTrip: trip, maxPassengers: max,
      negotiable, appliesReverse, kind, source: source.trim(),
      ...(allowDuplicate ? { allowDuplicate: true } : {}),
    };
    try {
      setSaving(true);
      const saved = rule ? await fareRulesApi.update(rule._id, payload) : await fareRulesApi.create(payload);
      onSaved(saved);
    } catch (e: unknown) {
      if (isDuplicateError(e)) setDuplicates(e.data.duplicates);
      else setError(e instanceof Error ? e.message : 'Could not save the fare.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(10, 46, 115, 0.5)', backdropFilter: 'blur(4px)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
      <div className="fade-in" role="dialog" aria-label={rule ? 'Edit fare' : 'Add fare'} style={{ width: '100%', maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto', backgroundColor: '#FFFFFF', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', border: '1px solid var(--card-border)' }}>
        <div style={{ padding: '1.1rem 1.5rem', backgroundColor: 'var(--navy-blue)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Receipt size={22} style={{ color: 'var(--teal)' }} />
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>{rule ? 'Edit fare' : 'Add fare'}</h2>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-sidebar)', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); save(false); }} style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {error && (
            <div style={{ padding: '0.75rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <AlertCircle size={18} /><span>{error}</span>
            </div>
          )}

          {duplicates && duplicates.length > 0 && (
            <div role="alert" style={{ padding: '0.85rem', backgroundColor: 'var(--status-warning-bg)', border: '1px solid rgba(245, 158, 11, 0.45)', color: '#92400E', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <span>
                  A fare for this ride already exists: <strong>{describe(duplicates[0])}</strong>
                  {duplicates.length > 1 ? ` (and ${duplicates.length - 1} more)` : ''}. A town counts as its main terminal, so
                  both rules would price the same ride. Edit the existing one instead?
                </span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => onEditExisting(duplicates[0])} style={{ padding: '0.45rem 0.9rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, cursor: 'pointer' }}>
                  Edit the existing fare
                </button>
                <button type="button" onClick={() => save(true)} disabled={saving} style={{ padding: '0.45rem 0.9rem', borderRadius: '8px', border: '1px solid #D97706', backgroundColor: '#FFFFFF', color: '#92400E', fontWeight: 600, cursor: 'pointer' }}>
                  Save anyway (this one will be used)
                </button>
              </div>
            </div>
          )}

          <PlacePicker label="From" kind={fromKind} value={fromValue} onKind={setFromKind} onValue={setFromValue} startingPoints={startingPoints} destinations={destinations} />
          <PlacePicker label="To" kind={toKind} value={toValue} onKind={setToKind} onValue={setToValue} startingPoints={startingPoints} destinations={destinations} />
          <p style={{ ...hintStyle, marginTop: '-0.4rem' }}>A town stands for its main terminal (Naval = Bus/Van Terminal, Kawayan = Kawayan Terminal…).</p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle} htmlFor="fare-mode">Mode *</label>
              <select id="fare-mode" style={inputStyle} value={mode} required onChange={(e) => {
                setMode(e.target.value);
                if (!negotiableTouched) setNegotiable(NEGOTIABLE_MODES.includes(e.target.value));
              }}>
                <option value="">Select…</option>
                {FARE_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle} htmlFor="fare-kind">Kind</label>
              <select id="fare-kind" style={inputStyle} value={kind} onChange={(e) => setKind(e.target.value as FareKind)}>
                {FARE_KINDS.map((k) => <option key={k} value={k}>{k === 'official' ? 'Official' : 'Estimate'}</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={labelStyle} htmlFor="fare-head">Per head ₱</label>
              <input id="fare-head" inputMode="decimal" style={inputStyle} value={perHead} onChange={(e) => setPerHead(e.target.value)} placeholder="e.g. 75" />
            </div>
            <div>
              <label style={labelStyle} htmlFor="fare-trip">Per trip ₱</label>
              <input id="fare-trip" inputMode="decimal" style={inputStyle} value={perTrip} onChange={(e) => setPerTrip(e.target.value)} placeholder="whole vehicle / boat" />
            </div>
            <div>
              <label style={labelStyle} htmlFor="fare-max">Max passengers</label>
              <input id="fare-max" inputMode="numeric" style={inputStyle} value={maxPassengers} onChange={(e) => setMaxPassengers(e.target.value)} placeholder="per vehicle" />
            </div>
          </div>
          <p style={{ ...hintStyle, marginTop: '-0.4rem' }}>
            Per trip: the price of hiring the whole vehicle or boat; with max passengers, more people take more vehicles.
          </p>

          <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.86rem' }}>
              <input type="checkbox" checked={negotiable} onChange={(e) => { setNegotiable(e.target.checked); setNegotiableTouched(true); }} />
              Negotiable
            </label>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.86rem' }}>
              <input type="checkbox" checked={appliesReverse} onChange={(e) => setAppliesReverse(e.target.checked)} />
              Also applies in reverse
            </label>
          </div>

          <div>
            <label style={labelStyle} htmlFor="fare-source">Source</label>
            <input id="fare-source" style={inputStyle} value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. LGU fare matrix 2026, operator, field survey" />
          </div>

          {rule && (
            <p style={hintStyle}>Updated {new Date(rule.updatedAt).toLocaleString()}</p>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
            <button type="button" onClick={onClose} style={{ padding: '0.55rem 1.1rem', borderRadius: '8px', border: '1px solid var(--card-border)', backgroundColor: '#FFFFFF', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
            <button type="submit" disabled={saving} style={{ padding: '0.55rem 1.25rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
              {saving ? 'Saving…' : rule ? 'Save changes' : 'Add fare'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
