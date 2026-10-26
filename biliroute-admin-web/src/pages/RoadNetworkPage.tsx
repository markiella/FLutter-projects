import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Layer, Map, NavigationControl, Source } from 'react-map-gl/maplibre';
import type { MapRef } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { OSM_RASTER_STYLE } from '../constants/map';
import { AlertCircle, CheckCircle2, Edit2, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { networkAdminApi, type JunctionPayload, type LegPayload } from '../api/networkAdmin.api';
import { startingPointAdminApi } from '../api/startingPointAdmin.api';
import { destinationAdminApi } from '../api/destinationAdmin.api';
import { PathTracerModal, type TracerAnchor } from '../components/routes/PathTracerModal';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import type {
  NetworkCheck, NetworkJunction, NetworkJunctionKind, NetworkLeg, NetworkLegKind, NetworkPreview,
} from '../types';

type Tab = 'legs' | 'junctions' | 'check' | 'preview';
type LngLat = [number, number];

const LEG_KINDS: { key: NetworkLegKind; label: string; hint: string }[] = [
  { key: 'main', label: 'Main road', hint: 'The road around/across the island that buses, vans and multicabs use.' },
  { key: 'spur', label: 'Spur', hint: 'From a junction on the main road to a destination (walk or pakyaw).' },
  { key: 'trail', label: 'Trail', hint: 'A walking trail past the end of a road.' },
  { key: 'connector', label: 'Connector', hint: 'A short link between a pin and the road beside it.' },
  { key: 'sea', label: 'Sea', hint: 'A boat crossing between two ports.' },
];
const JUNCTION_KINDS: NetworkJunctionKind[] = ['junction', 'boat landing', 'trailhead'];

const card: React.CSSProperties = { background: '#fff', border: '1px solid var(--card-border)', borderRadius: 12 };
const input: React.CSSProperties = { width: '100%', padding: '0.45rem 0.6rem', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: '0.85rem' };
const label: React.CSSProperties = { display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' };
const primaryBtn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: 'var(--royal-blue)', color: '#fff', border: 'none', borderRadius: 8, padding: '0.55rem 1.1rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' };
const ghostBtn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: '#fff', border: '1px solid var(--card-border)', borderRadius: 8, padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' };
const iconBtn: React.CSSProperties = { padding: '0.35rem 0.5rem', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', cursor: 'pointer' };

const errorText = (err: unknown, fallback: string) => {
  const e = err as { response?: { data?: { message?: string; errors?: { message: string }[] } }; message?: string };
  const detail = e?.response?.data?.errors?.map((x) => x.message).join('; ');
  return detail || e?.response?.data?.message || e?.message || fallback;
};

// ─── Modal shell ─────────────────────────────────────────────────────────────

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) =>
  createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ ...card, width: 'min(680px, 100%)', maxHeight: '92vh', overflowY: 'auto', padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{title}</h2>
          <button type="button" onClick={onClose} style={{ ...iconBtn, border: 'none' }} aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );

const Field: React.FC<{ name: string; hint?: string; children: React.ReactNode }> = ({ name, hint, children }) => (
  <div>
    <label style={label}>{name}</label>
    {children}
    {hint && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>{hint}</div>}
  </div>
);

// ─── Leg form ────────────────────────────────────────────────────────────────

interface Place { name: string; coordinate: LngLat }

const LegFormModal: React.FC<{
  leg: NetworkLeg | null;
  places: Place[];
  onClose: () => void;
  onSaved: () => void;
}> = ({ leg, places, onClose, onSaved }) => {
  const isEdit = Boolean(leg);
  const [legId, setLegId] = useState(leg?.legId ?? '');
  const [kind, setKind] = useState<NetworkLegKind>(leg?.kind ?? 'spur');
  const [fromName, setFromName] = useState(leg?.fromName ?? '');
  const [toName, setToName] = useState(leg?.toName ?? '');
  const [mode, setMode] = useState(leg?.mode ?? '');
  const [modes, setModes] = useState((leg?.modes ?? []).join(', '));
  const [fareAmount, setFareAmount] = useState(leg?.fare.amount === null || leg?.fare.amount === undefined ? '' : String(leg.fare.amount));
  const [negotiable, setNegotiable] = useState(leg?.fare.negotiable ?? false);
  const [fareNote, setFareNote] = useState(leg?.fare.note ?? '');
  const [minMin, setMinMin] = useState(String(leg?.travelTime.minMin ?? 0));
  const [maxMin, setMaxMin] = useState(String(leg?.travelTime.maxMin ?? 0));
  const [constraint, setConstraint] = useState<string>(leg?.constraint ?? '');
  const [needsReview, setNeedsReview] = useState(leg?.needsReview ?? false);
  const [bidirectional, setBidirectional] = useState(leg?.bidirectional ?? true);
  const [isActive, setIsActive] = useState(leg?.isActive ?? true);
  const [note, setNote] = useState(leg?.note ?? '');
  const [coordinates, setCoordinates] = useState<LngLat[]>(leg?.geometry.coordinates ?? []);
  const [tracing, setTracing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const anchors = useMemo<TracerAnchor[]>(() => {
    const find = (name: string) => places.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
    const from = find(fromName);
    const to = find(toName);
    return [
      ...(from ? [{ label: from.name, coordinate: from.coordinate, role: 'start' as const }] : []),
      ...(to ? [{ label: to.name, coordinate: to.coordinate, role: 'end' as const }] : []),
    ];
  }, [places, fromName, toName]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (coordinates.length < 2) {
      setError('Draw the line first: use "Trace on map" and click at least two points.');
      return;
    }
    const payload: LegPayload = {
      kind, fromName, toName, mode,
      modes: modes.split(',').map((m) => m.trim()).filter(Boolean),
      fare: { amount: negotiable || fareAmount === '' ? null : Number(fareAmount), negotiable, note: fareNote },
      travelTime: { minMin: Number(minMin) || 0, maxMin: Number(maxMin) || 0 },
      constraint: (constraint || null) as 'C1' | 'C2' | null,
      needsReview, bidirectional, isActive, note,
      geometry: { coordinates },
    };
    try {
      setSaving(true);
      if (leg) await networkAdminApi.updateLeg(leg._id, payload);
      else await networkAdminApi.createLeg({ ...payload, legId });
      onSaved();
    } catch (err: unknown) {
      setError(errorText(err, 'Failed to save the leg.'));
    } finally {
      setSaving(false);
    }
  };

  const row: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' };
  const check = (text: string, value: boolean, set: (v: boolean) => void) => (
    <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.8rem' }}>
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} /> {text}
    </label>
  );

  return (
    <Modal title={isEdit ? `Edit leg ${leg?.legId}` : 'Add leg'} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {error && <div style={{ padding: '0.6rem 0.8rem', background: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: 8, fontSize: '0.8rem' }}>{error}</div>}
        <div style={row}>
          <Field name="Leg id" hint="e.g. S23 (spur), M09, T03, B05. Cannot be changed later.">
            <input style={input} value={legId} onChange={(e) => setLegId(e.target.value)} disabled={isEdit} required />
          </Field>
          <Field name="Kind" hint={LEG_KINDS.find((k) => k.key === kind)?.hint}>
            <select style={input} value={kind} onChange={(e) => setKind(e.target.value as NetworkLegKind)}>
              {LEG_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
          </Field>
        </div>
        <datalist id="network-places">{places.map((p) => <option key={p.name} value={p.name} />)}</datalist>
        <div style={row}>
          <Field name="From" hint="A junction, starting point or port (pick from the list or type).">
            <input style={input} list="network-places" value={fromName} onChange={(e) => setFromName(e.target.value)} required />
          </Field>
          <Field name="To" hint="A destination, port or junction.">
            <input style={input} list="network-places" value={toName} onChange={(e) => setToName(e.target.value)} required />
          </Field>
        </div>
        <div style={row}>
          <Field name="Mode (text shown to tourists)"><input style={input} value={mode} onChange={(e) => setMode(e.target.value)} placeholder="Bus / Van / Multicab" /></Field>
          <Field name="Mode tokens" hint="Comma separated, e.g. BUS, VAN, MULTICAB"><input style={input} value={modes} onChange={(e) => setModes(e.target.value)} /></Field>
        </div>
        <div style={row}>
          <Field name="Fare (₱)"><input style={input} type="number" min="0" step="1" value={fareAmount} onChange={(e) => setFareAmount(e.target.value)} disabled={negotiable} /></Field>
          <Field name="Travel time (min – max)">
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input style={input} type="number" min="0" value={minMin} onChange={(e) => setMinMin(e.target.value)} />
              <input style={input} type="number" min="0" value={maxMin} onChange={(e) => setMaxMin(e.target.value)} />
            </div>
          </Field>
          <Field name="Constraint" hint="C1 = walk if short, else pakyaw. C2 = boat schedule.">
            <select style={input} value={constraint} onChange={(e) => setConstraint(e.target.value)}>
              <option value="">None</option><option value="C1">C1 (spur length)</option><option value="C2">C2 (boat schedule)</option>
            </select>
          </Field>
        </div>
        <Field name="Fare note"><input style={input} value={fareNote} onChange={(e) => setFareNote(e.target.value)} placeholder="per person; varies by vessel" /></Field>
        <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
          {check('Fare is negotiated (pakyaw / charter)', negotiable, setNegotiable)}
          {check('Path not yet verified', needsReview, setNeedsReview)}
          {check('Works both directions', bidirectional, setBidirectional)}
          {check('Active', isActive, setIsActive)}
        </div>
        <Field name="Note"><input style={input} value={note} onChange={(e) => setNote(e.target.value)} /></Field>

        <div style={{ ...card, padding: '0.75rem', background: '#F8FAFC' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '0.82rem' }}>
              <strong>Line:</strong> {coordinates.length >= 2 ? `${coordinates.length} points` : 'not drawn yet'}
              {isEdit && leg ? ` · ${leg.distanceMeters.toLocaleString()} m saved` : ''}
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>The distance is worked out from the line when you save.</div>
            </div>
            <button type="button" style={ghostBtn} onClick={() => setTracing(true)}>Trace on map</button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button type="button" style={ghostBtn} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" style={{ ...primaryBtn, opacity: saving ? 0.7 : 1 }} disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add leg'}</button>
        </div>
      </form>
      {tracing && (
        <PathTracerModal
          title={`${fromName || 'Start'} → ${toName || 'End'}`}
          initial={coordinates}
          anchors={anchors}
          onClose={() => setTracing(false)}
          onApply={(coords) => { setCoordinates(coords); setTracing(false); }}
        />
      )}
    </Modal>
  );
};

// ─── Junction form ───────────────────────────────────────────────────────────

const JunctionFormModal: React.FC<{ junction: NetworkJunction | null; onClose: () => void; onSaved: () => void }> = ({ junction, onClose, onSaved }) => {
  const isEdit = Boolean(junction);
  const [junctionId, setJunctionId] = useState(junction?.junctionId ?? '');
  const [name, setName] = useState(junction?.name ?? '');
  const [kind, setKind] = useState<NetworkJunctionKind>(junction?.kind ?? 'junction');
  const [municipality, setMunicipality] = useState(junction?.municipality ?? '');
  const [barangay, setBarangay] = useState(junction?.barangay ?? '');
  const [serves, setServes] = useState((junction?.serves ?? []).join(', '));
  const [latitude, setLatitude] = useState(junction ? String(junction.location.coordinates[1]) : '');
  const [longitude, setLongitude] = useState(junction ? String(junction.location.coordinates[0]) : '');
  const [isActive, setIsActive] = useState(junction?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (latitude === '' || longitude === '' || Number.isNaN(Number(latitude)) || Number.isNaN(Number(longitude))) {
      setError('Latitude and longitude are required numbers.');
      return;
    }
    const payload: JunctionPayload = {
      name, kind, municipality, barangay, isActive,
      serves: serves.split(',').map((s) => s.trim()).filter(Boolean),
      latitude: Number(latitude), longitude: Number(longitude),
    };
    try {
      setSaving(true);
      if (junction) await networkAdminApi.updateJunction(junction._id, payload);
      else await networkAdminApi.createJunction({ ...payload, junctionId: junctionId || undefined });
      onSaved();
    } catch (err: unknown) {
      setError(errorText(err, 'Failed to save the junction.'));
    } finally {
      setSaving(false);
    }
  };

  const row: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' };
  return (
    <Modal title={isEdit ? `Edit ${junction?.junctionId}` : 'Add junction'} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {error && <div style={{ padding: '0.6rem 0.8rem', background: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: 8, fontSize: '0.8rem' }}>{error}</div>}
        <div style={row}>
          <Field name="Id" hint={isEdit ? 'Cannot be changed.' : 'Leave blank to get the next free J-number.'}>
            <input style={input} value={junctionId} onChange={(e) => setJunctionId(e.target.value)} disabled={isEdit} />
          </Field>
          <Field name="Kind">
            <select style={input} value={kind} onChange={(e) => setKind(e.target.value as NetworkJunctionKind)}>
              {JUNCTION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </Field>
        </div>
        <Field name="Name"><input style={input} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <div style={row}>
          <Field name="Municipality"><input style={input} value={municipality} onChange={(e) => setMunicipality(e.target.value)} /></Field>
          <Field name="Barangay"><input style={input} value={barangay} onChange={(e) => setBarangay(e.target.value)} /></Field>
        </div>
        <Field name="Serves (destinations whose spur starts here)" hint="Comma separated."><input style={input} value={serves} onChange={(e) => setServes(e.target.value)} /></Field>
        <div style={row}>
          <Field name="Latitude"><input style={input} value={latitude} onChange={(e) => setLatitude(e.target.value)} required /></Field>
          <Field name="Longitude"><input style={input} value={longitude} onChange={(e) => setLongitude(e.target.value)} required /></Field>
        </div>
        <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.8rem' }}>
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button type="button" style={ghostBtn} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" style={{ ...primaryBtn, opacity: saving ? 0.7 : 1 }} disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add junction'}</button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Preview: what the logic composes for a trip ─────────────────────────────

const LINE_COLORS: Record<string, string> = { main: '#1E40AF', spur: '#EA580C', trail: '#16A34A', connector: '#16A34A', sea: '#06B6D4' };

const PreviewTab: React.FC<{ startingPoints: string[]; destinations: string[] }> = ({ startingPoints, destinations }) => {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [result, setResult] = useState<NetworkPreview | null>(null);
  const [which, setWhich] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mapRef = React.useRef<MapRef>(null);

  const run = async () => {
    try {
      setBusy(true);
      setError(null);
      const data = await networkAdminApi.preview(origin, destination);
      setResult(data);
      setWhich(0);
    } catch (err: unknown) {
      setResult(null);
      setError(errorText(err, 'Could not compose this trip.'));
    } finally {
      setBusy(false);
    }
  };

  const route = result?.routes[which];
  const lines = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: (route?.geometry ?? []).map((g) => ({
      type: 'Feature' as const,
      properties: { color: LINE_COLORS[g.kind] ?? '#64748B' },
      geometry: { type: 'LineString' as const, coordinates: g.coordinates },
    })),
  }), [route]);

  useEffect(() => {
    const coords = (route?.geometry ?? []).flatMap((g) => g.coordinates);
    if (coords.length === 0 || !mapRef.current) return;
    const lngs = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    mapRef.current.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 50, duration: 400 });
  }, [route]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ ...card, padding: '0.9rem 1rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <datalist id="preview-points">{startingPoints.map((n) => <option key={n} value={n} />)}</datalist>
        <datalist id="preview-destinations">{destinations.map((n) => <option key={n} value={n} />)}</datalist>
        <div style={{ flex: '1 1 200px' }}><label style={label}>Starting point</label><input style={input} list="preview-points" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="e.g. Talahid" /></div>
        <div style={{ flex: '1 1 200px' }}><label style={label}>Destination</label><input style={input} list="preview-destinations" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="e.g. Agta Beach Resort" /></div>
        <button type="button" style={primaryBtn} onClick={run} disabled={busy || !origin || !destination}>{busy ? 'Composing…' : 'Compose route'}</button>
      </div>
      {error && <div style={{ padding: '0.75rem 1rem', background: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: 8, fontSize: '0.85rem' }}>{error}</div>}
      {result && !result.reachable && (
        <div style={{ padding: '0.75rem 1rem', background: 'var(--status-warning-bg)', color: '#92400E', borderRadius: 8, fontSize: '0.85rem' }}>
          The logic cannot reach {result.destination} from {result.origin} with the parts stored now. Check the destination in the Check tab.
        </div>
      )}
      {route && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem' }}>
          <div style={{ ...card, padding: '0.9rem 1rem' }}>
            {result && result.routes.length > 1 && (
              <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.6rem' }}>
                {result.routes.map((r, i) => (
                  <button key={r.routeId} type="button" onClick={() => setWhich(i)}
                    style={{ padding: '0.3rem 0.7rem', borderRadius: 9999, fontSize: '0.75rem', fontWeight: 600, border: which === i ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)', background: which === i ? 'var(--navy-blue)' : '#fff', color: which === i ? '#fff' : 'var(--text-primary)', cursor: 'pointer' }}>
                    {r.label}
                  </button>
                ))}
              </div>
            )}
            <div style={{ fontWeight: 700 }}>{route.originName} → {route.destinationName}</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0.7rem' }}>
              {route.totalDurationMinutes} min · {route.fareIsVariable ? 'Fare varies' : `₱${route.totalFarePHP}`} · {route.numberOfTransfers} transfer{route.numberOfTransfers === 1 ? '' : 's'}
              {!route.isAvailable && <span style={{ color: '#B91C1C' }}> · unavailable: {route.availabilityNote}</span>}
            </div>
            <ol style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {route.steps.map((s) => (
                <li key={s.sequence}>
                  <strong>{s.transportMode}</strong>: {s.fromName} → {s.toName}
                  <div style={{ color: 'var(--text-secondary)' }}>
                    {s.durationMinutes} min · {s.fareIsNegotiable ? 'Fare varies' : s.farePHP === 0 ? 'Free' : `₱${s.farePHP}`}
                    {s.legIds.length > 0 && <> · legs <code>{s.legIds.join(', ')}</code></>}
                    {s.needsReview && <span className="badge badge-warning" style={{ marginLeft: 6 }}>Not verified</span>}
                  </div>
                  {s.transferNote && <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>{s.transferNote}</div>}
                </li>
              ))}
            </ol>
          </div>
          <div style={{ ...card, overflow: 'hidden', minHeight: 360, position: 'relative' }}>
            <Map ref={mapRef} initialViewState={{ longitude: 124.47, latitude: 11.58, zoom: 9.5 }} mapStyle={OSM_RASTER_STYLE} style={{ position: 'absolute', inset: 0 }}
              onLoad={(e) => { e.target.resize(); }}>
              <NavigationControl position="top-right" />
              <Source id="preview-lines" type="geojson" data={lines}>
                <Layer id="preview-lines-layer" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'], 'line-width': 5 }} />
              </Source>
            </Map>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Page ────────────────────────────────────────────────────────────────────

export const RoadNetworkPage: React.FC = () => {
  const [tab, setTab] = useState<Tab>('legs');
  const [legs, setLegs] = useState<NetworkLeg[]>([]);
  const [junctions, setJunctions] = useState<NetworkJunction[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [pointNames, setPointNames] = useState<string[]>([]);
  const [destNames, setDestNames] = useState<string[]>([]);
  const [check, setCheck] = useState<NetworkCheck | null>(null);
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [legForm, setLegForm] = useState<{ leg: NetworkLeg | null } | null>(null);
  const [junctionForm, setJunctionForm] = useState<{ junction: NetworkJunction | null } | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [l, j, points, destinations] = await Promise.all([
        networkAdminApi.getLegs(),
        networkAdminApi.getJunctions(),
        startingPointAdminApi.getAllStartingPointsAdmin().catch(() => []),
        destinationAdminApi.getAllDestinations().catch(() => []),
      ]);
      setLegs(l);
      setJunctions(j);
      const list: Place[] = [
        ...j.map((x) => ({ name: x.name, coordinate: x.location.coordinates })),
        ...points.filter((p) => p.geoJson).map((p) => ({ name: p.name, coordinate: p.geoJson!.coordinates as LngLat })),
        ...destinations.filter((d) => d.geoJson).map((d) => ({ name: d.name, coordinate: d.geoJson.coordinates as LngLat })),
      ];
      setPlaces(list);
      setPointNames(points.filter((p) => p.status === 'active').map((p) => p.name));
      setDestNames(destinations.map((d) => d.name));
    } catch (err: unknown) {
      setError(errorText(err, 'Failed to load the road network.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const runCheck = async () => {
    try {
      setChecking(true);
      setCheck(await networkAdminApi.validate());
    } catch (err: unknown) {
      await alertDialog({ title: 'Check failed', message: errorText(err, 'Could not run the network check.') });
    } finally {
      setChecking(false);
    }
  };

  const importKit = async () => {
    const ok = await confirm({ title: 'Import the kit network', message: 'Adds any leg or junction from the GeoJSON kit that is missing. Anything already here, including your edits, is left as it is.' });
    if (!ok) return;
    try {
      await networkAdminApi.importKit(false);
      setNotice('Import finished.');
      await load();
    } catch (err: unknown) {
      await alertDialog({ title: 'Import failed', message: errorText(err, 'Import failed.') });
    }
  };

  const removeLeg = async (leg: NetworkLeg) => {
    if (!(await confirm({ title: 'Delete leg', message: `Delete ${leg.legId} (${leg.fromName} → ${leg.toName})? Routes that need it will no longer be reachable.`, danger: true }))) return;
    try { await networkAdminApi.deleteLeg(leg._id); setNotice(`Deleted ${leg.legId}.`); await load(); }
    catch (err: unknown) { await alertDialog({ title: 'Delete failed', message: errorText(err, 'Delete failed.') }); }
  };
  const removeJunction = async (j: NetworkJunction) => {
    if (!(await confirm({ title: 'Delete junction', message: `Delete ${j.junctionId} ${j.name}?`, danger: true }))) return;
    try { await networkAdminApi.deleteJunction(j._id); setNotice(`Deleted ${j.junctionId}.`); await load(); }
    catch (err: unknown) { await alertDialog({ title: 'Delete failed', message: errorText(err, 'Delete failed.') }); }
  };

  const q = search.trim().toLowerCase();
  const shownLegs = legs.filter((l) =>
    (kindFilter === 'all' || l.kind === kindFilter) &&
    (!q || [l.legId, l.fromName, l.toName, l.mode].some((v) => v.toLowerCase().includes(q))));
  const shownJunctions = junctions.filter((j) =>
    !q || [j.junctionId, j.name, j.municipality, ...j.serves].some((v) => v.toLowerCase().includes(q)));

  const tabBtn = (key: Tab, text: string) => (
    <button
      type="button" onClick={() => { setTab(key); setSearch(''); }}
      style={{ padding: '0.5rem 1rem', borderRadius: 8, border: tab === key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)', background: tab === key ? 'var(--navy-blue)' : '#fff', color: tab === key ? '#fff' : 'var(--text-primary)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}
    >{text}</button>
  );
  const badge = (text: string, cls: string) => <span className={`badge ${cls}`}>{text}</span>;

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0 }}>Road Network</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0', maxWidth: '46rem' }}>
            The parts routes are built from, stored once: main-road legs, spurs, trails, sea legs and junctions. A route is
            not saved as a finished chain — when one is asked for, the logic joins these parts: starting point → main road →
            junction → spur → destination.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="button" style={ghostBtn} onClick={load} disabled={loading}><RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} /> Refresh</button>
          <button type="button" style={ghostBtn} onClick={importKit}>Import kit data</button>
        </div>
      </div>

      {error && <div style={{ padding: '0.9rem', background: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: 8, display: 'flex', gap: '0.5rem', alignItems: 'center' }}><AlertCircle size={18} />{error}</div>}
      {notice && <div style={{ padding: '0.75rem 1rem', background: 'var(--status-success-bg)', color: '#065F46', borderRadius: 8, display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}><CheckCircle2 size={18} />{notice}</div>}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        {tabBtn('legs', `Legs (${legs.length})`)}
        {tabBtn('junctions', `Junctions (${junctions.length})`)}
        {tabBtn('check', 'Check')}
        {tabBtn('preview', 'Preview')}
        {tab !== 'check' && tab !== 'preview' && (
          <input style={{ ...input, width: 220, marginLeft: 'auto' }} placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        )}
      </div>

      {tab === 'legs' && (
        <>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {[{ key: 'all', label: `All (${legs.length})` }, ...LEG_KINDS.map((k) => ({ key: k.key, label: `${k.label} (${legs.filter((l) => l.kind === k.key).length})` }))].map((chip) => (
              <button key={chip.key} type="button" onClick={() => setKindFilter(chip.key)}
                style={{ padding: '0.3rem 0.7rem', borderRadius: 9999, fontSize: '0.75rem', fontWeight: 600, border: kindFilter === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)', background: kindFilter === chip.key ? 'var(--navy-blue)' : '#fff', color: kindFilter === chip.key ? '#fff' : 'var(--text-primary)', cursor: 'pointer' }}>
                {chip.label}
              </button>
            ))}
            <button type="button" style={{ ...primaryBtn, marginLeft: 'auto' }} onClick={() => setLegForm({ leg: null })}><Plus size={16} /> Add leg</button>
          </div>
          <div className="table-container">
            <table className="admin-table">
              <thead><tr><th>Id</th><th>Kind</th><th>From → To</th><th>Mode</th><th>Distance</th><th>Fare</th><th>Time</th><th>Flags</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
              <tbody>
                {loading && legs.length === 0 ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Loading…</td></tr>
                ) : shownLegs.length === 0 ? (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{legs.length === 0 ? 'No legs yet. Use "Import kit data" or Add leg.' : 'No leg matches.'}</td></tr>
                ) : shownLegs.map((l) => (
                  <tr key={l._id} style={{ opacity: l.isActive ? 1 : 0.55 }}>
                    <td><code>{l.legId}</code></td>
                    <td>{badge(l.kind, l.kind === 'main' ? 'badge-info' : l.kind === 'sea' ? 'badge-neutral' : l.kind === 'spur' ? 'badge-success' : 'badge-warning')}</td>
                    <td style={{ fontSize: '0.82rem' }}>{l.fromName} → {l.toName}</td>
                    <td style={{ fontSize: '0.78rem' }}>{l.mode}</td>
                    <td style={{ fontSize: '0.82rem' }}>{l.distanceMeters >= 1000 ? `${(l.distanceMeters / 1000).toFixed(1)} km` : `${l.distanceMeters} m`}</td>
                    <td style={{ fontSize: '0.82rem' }}>{l.fare.negotiable ? 'Varies' : l.fare.amount === null ? '—' : `₱${l.fare.amount}`}</td>
                    <td style={{ fontSize: '0.82rem' }}>{l.travelTime.minMin === l.travelTime.maxMin ? `${l.travelTime.minMin} min` : `${l.travelTime.minMin}–${l.travelTime.maxMin} min`}</td>
                    <td style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {l.constraint && badge(l.constraint, 'badge-info')}
                      {l.needsReview && badge('Not verified', 'badge-warning')}
                      {!l.isActive && badge('Inactive', 'badge-neutral')}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button type="button" style={iconBtn} title="Edit leg" onClick={() => setLegForm({ leg: l })}><Edit2 size={15} style={{ color: 'var(--text-secondary)' }} /></button>
                        <button type="button" style={{ ...iconBtn, border: '1px solid #FCA5A5', background: '#FEF2F2' }} title="Delete leg" onClick={() => removeLeg(l)}><Trash2 size={15} style={{ color: '#EF4444' }} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'junctions' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" style={primaryBtn} onClick={() => setJunctionForm({ junction: null })}><Plus size={16} /> Add junction</button>
          </div>
          <div className="table-container">
            <table className="admin-table">
              <thead><tr><th>Id</th><th>Name</th><th>Kind</th><th>Municipality</th><th>Serves</th><th>Position</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
              <tbody>
                {loading && junctions.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Loading…</td></tr>
                ) : shownJunctions.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No junction matches.</td></tr>
                ) : shownJunctions.map((j) => (
                  <tr key={j._id} style={{ opacity: j.isActive ? 1 : 0.55 }}>
                    <td><code>{j.junctionId}</code></td>
                    <td><strong>{j.name}</strong></td>
                    <td>{badge(j.kind, j.kind === 'junction' ? 'badge-success' : 'badge-warning')}</td>
                    <td style={{ fontSize: '0.82rem' }}>{j.municipality}{j.barangay ? ` · ${j.barangay}` : ''}</td>
                    <td style={{ fontSize: '0.78rem' }}>{j.serves.join(', ') || '—'}</td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{j.location.coordinates[1].toFixed(5)}, {j.location.coordinates[0].toFixed(5)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button type="button" style={iconBtn} title="Edit junction" onClick={() => setJunctionForm({ junction: j })}><Edit2 size={15} style={{ color: 'var(--text-secondary)' }} /></button>
                        <button type="button" style={{ ...iconBtn, border: '1px solid #FCA5A5', background: '#FEF2F2' }} title="Delete junction" onClick={() => removeJunction(j)}><Trash2 size={15} style={{ color: '#EF4444' }} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'preview' && <PreviewTab startingPoints={pointNames} destinations={destNames} />}

      {tab === 'check' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div><button type="button" style={primaryBtn} onClick={runCheck} disabled={checking}><ShieldCheck size={16} /> {checking ? 'Checking…' : 'Run network check'}</button></div>
          {check && (
            <>
              <div style={{ ...card, padding: '0.9rem 1rem', fontSize: '0.85rem', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                <span><strong>{check.stats.legs}</strong> legs ({check.stats.mainLegs} main road)</span>
                <span><strong>{check.stats.junctions}</strong> junctions</span>
                <span><strong>{check.stats.destinationsReachable}</strong> of <strong>{check.stats.destinationsChecked}</strong> destinations reachable</span>
                <span>road snap limit <strong>{check.stats.maxRoadConnectorM} m</strong></span>
              </div>
              {check.errors.length === 0 && check.warnings.length === 0 && (
                <div style={{ padding: '0.75rem 1rem', background: 'var(--status-success-bg)', color: '#065F46', borderRadius: 8 }}>No problems found.</div>
              )}
              {check.errors.length > 0 && (
                <div style={{ ...card, padding: '0.9rem 1rem', borderColor: '#FCA5A5' }}>
                  <strong style={{ color: '#991B1B' }}>Errors ({check.errors.length}) — these give wrong routes</strong>
                  <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem', fontSize: '0.82rem' }}>{check.errors.map((e, i) => <li key={i}><code>{e.legId ?? '—'}</code> {e.message}</li>)}</ul>
                </div>
              )}
              {check.warnings.length > 0 && (
                <div style={{ ...card, padding: '0.9rem 1rem', borderColor: '#FCD34D' }}>
                  <strong style={{ color: '#92400E' }}>Warnings ({check.warnings.length}) — worth a look</strong>
                  <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem', fontSize: '0.82rem' }}>{check.warnings.map((w, i) => <li key={i}><code>{w.legId ?? '—'}</code> {w.message}</li>)}</ul>
                </div>
              )}
              <div className="table-container">
                <table className="admin-table">
                  <thead><tr><th>Destination the logic cannot reach</th><th>Type</th><th>Municipality</th><th>Why</th></tr></thead>
                  <tbody>
                    {check.uncoveredDestinations.length === 0 ? (
                      <tr><td colSpan={4} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>Every published destination can be reached.</td></tr>
                    ) : check.uncoveredDestinations.map((d) => (
                      <tr key={d.name}><td><strong>{d.name}</strong></td><td>{d.listingType}</td><td>{d.municipality}</td><td style={{ fontSize: '0.8rem' }}>{d.reason}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {legForm && (
        <LegFormModal leg={legForm.leg} places={places} onClose={() => setLegForm(null)}
          onSaved={async () => { setNotice(legForm.leg ? `Saved ${legForm.leg.legId}.` : 'Leg added.'); setLegForm(null); await load(); }} />
      )}
      {junctionForm && (
        <JunctionFormModal junction={junctionForm.junction} onClose={() => setJunctionForm(null)}
          onSaved={async () => { setNotice('Junction saved.'); setJunctionForm(null); await load(); }} />
      )}
    </div>
  );
};
