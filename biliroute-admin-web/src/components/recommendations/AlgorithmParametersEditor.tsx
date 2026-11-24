import React, { useEffect, useState } from 'react';
import { MapPin, Save, AlertCircle, CheckCircle } from 'lucide-react';
import { algorithmParametersApi } from '../../api/algorithmParameters.api';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import type { AlgorithmParameters, AlgorithmSpeeds } from '../../types';

type NumKey =
  | 'farThresholdM' | 'walkingRangeM' | 'candidateCount' | 'maxAccuracyM' | 'maxFixAgeSeconds'
  | 'maxRoadConnectorM' | 'roadsidePlaceM' | 'roadsideDetourM' | 'maxRoadOffsetM' | 'outsideBiliranM' | 'mapStopRadiusM'
  | 'transferBufferMinutes' | 'boatTransferBufferMinutes';

/** Values that may be 0 (no wait); every other value must be above 0. */
const ZERO_ALLOWED: string[] = ['transferBufferMinutes', 'boatTransferBufferMinutes'];

const PARAMS: { key: NumKey; label: string; unit: string; hint: string }[] = [
  { key: 'farThresholdM', label: 'T — far warning distance', unit: 'm', hint: 'Straight-line distance beyond which the suggestion carries the far warning.' },
  { key: 'walkingRangeM', label: 'W — walking range', unit: 'm', hint: 'Candidates within this use walking road distance; others use driving.' },
  { key: 'maxRoadConnectorM', label: 'R — road snap distance', unit: 'm', hint: 'A destination with no spur of its own is reached by walking from the main road if it is within this distance of it; farther places need a spur drawn in the Road Network.' },
  { key: 'roadsidePlaceM', label: 'Roadside waiting place radius', unit: 'm', hint: 'Map tab, waiting by the road: a junction or starting point within this distance of the tourist\'s own road entry is where they are told to wait — never one ahead of that entry toward the destination. Design choice (not from the paper) — validate in the field.' },
  { key: 'roadsideDetourM', label: 'Roadside detour margin', unit: 'm', hint: 'Map tab: the trip starts at the roadside instead of the starting point only when that saves at least this much overall. Design choice — validate in the field.' },
  { key: 'maxRoadOffsetM', label: 'Roadside reach', unit: 'm', hint: 'Map tab: farther than this from the main road there is no roadside option; the tourist is sent to a starting point.' },
  { key: 'mapStopRadiusM', label: 'Map starting-point radius', unit: 'm', hint: 'Commute on the Map tab: only terminals, waiting sheds and ports within this distance of the tourist are shown (the nearest is always kept). A destination within W that is closer than the nearest one is reached by a green walking path instead.' },
  { key: 'outsideBiliranM', label: 'Outside-Biliran distance', unit: 'm', hint: 'When the phone is farther than this from every Biliran starting point or junction, Home and Plan trip show the "Getting to Biliran" guide instead of a far starting point.' },
  { key: 'candidateCount', label: 'k — candidates', unit: '', hint: 'Nearest starting points refined with road distance (1 suggested + k-1 alternatives).' },
  { key: 'maxAccuracyM', label: 'A — max GPS accuracy', unit: 'm', hint: 'A worse fix asks the tourist to refresh or set the location manually.' },
  { key: 'maxFixAgeSeconds', label: 'τ — max GPS fix age', unit: 's', hint: 'An older fix asks the tourist to refresh or set the location manually.' },
  { key: 'transferBufferMinutes', label: 'Transfer wait', unit: 'min', hint: 'Time to change rides, shown as "Wait ~n min" between two road rides and counted in the trip time.' },
  { key: 'boatTransferBufferMinutes', label: 'Transfer wait before a boat', unit: 'min', hint: 'Time to get from a ride onto a boat (buying a ticket, boarding), used before every boat instead.' },
];

const SPEEDS: { key: keyof AlgorithmSpeeds; label: string; use: string }[] = [
  { key: 'bus', label: 'Bus', use: 'Main-road legs' },
  { key: 'van', label: 'Van', use: 'Main-road legs' },
  { key: 'multicab', label: 'Multicab', use: 'Main-road legs' },
  { key: 'tricycle', label: 'Tricycle', use: 'Spurs over W (pakyaw)' },
  { key: 'habalHabal', label: 'Habal-habal', use: 'Spurs over W (pakyaw)' },
  { key: 'walking', label: 'Walking', use: 'Access; spurs within W; trails' },
  { key: 'sikadSikad', label: 'Sikad-sikad', use: 'Access' },
  { key: 'motorcycle', label: 'Motorcycle', use: 'Access' },
];

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.5rem 0.625rem',
  border: '1px solid var(--card-border)',
  borderRadius: '8px',
  fontSize: '0.875rem',
};
const labelStyle: React.CSSProperties = {
  fontSize: '0.8rem',
  fontWeight: 600,
  color: 'var(--text-primary)',
  display: 'block',
  marginBottom: '0.25rem',
};
const hintStyle: React.CSSProperties = { fontSize: '0.72rem', color: 'var(--text-muted)' };

export const AlgorithmParametersEditor: React.FC = () => {
  const [data, setData] = useState<AlgorithmParameters | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [osrm, setOsrm] = useState({ walkingBaseUrl: '', drivingBaseUrl: '' });
  const [texts, setTexts] = useState({ roadsideMessage: '', roadsideTips: '', estimateNote: '' });
  const [inTownRideMode, setInTownRideMode] = useState<AlgorithmParameters['inTownRideMode']>('Tricycle');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [switching, setSwitching] = useState(false);
  const { confirm, dialog } = useConfirmDialog();

  /** Phase 4 switch: saved on its own (with a confirmation), never as a side effect of "Save parameters". */
  const toggleSeaTrips = async () => {
    if (!data) return;
    const on = !data.composeSeaTrips;
    const ok = await confirm({
      title: on ? 'Compose boat trips from the road network?' : 'Go back to the stored boat routes?',
      message: on
        ? 'Boat trips (Maripipi, Sambawan) will be built from the network parts like land trips. Stored boat routes stay as the fallback. Review backups/phase4-compare.html first. You can switch this off again at any time.'
        : 'Boat trips will be answered by the stored sea routes again, exactly as before Phase 4.',
      confirmLabel: on ? 'Switch on' : 'Switch off',
      danger: on,
    });
    if (!ok) return;
    setSwitching(true);
    try {
      await algorithmParametersApi.update({ composeSeaTrips: on });
      await load();
    } catch {
      // the API client shows the error toast
    } finally {
      setSwitching(false);
    }
  };

  const load = async () => {
    try {
      const d = await algorithmParametersApi.get();
      setData(d);
      const v: Record<string, string> = {};
      PARAMS.forEach((p) => { v[p.key] = String(d[p.key]); });
      SPEEDS.forEach((s) => { v[`speed.${s.key}`] = String(d.speeds[s.key]); });
      setValues(v);
      setOsrm({ walkingBaseUrl: d.osrm.walkingBaseUrl, drivingBaseUrl: d.osrm.drivingBaseUrl });
      setTexts({ roadsideMessage: d.roadsideMessage, roadsideTips: d.roadsideTips.join('\n'), estimateNote: d.estimateNote });
      setInTownRideMode(d.inTownRideMode ?? 'Tricycle');
    } catch (err: unknown) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Failed to load algorithm parameters.' });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    const num = (k: string) => Number(values[k]);
    const keys = [...PARAMS.map((p) => p.key as string), ...SPEEDS.map((s) => `speed.${s.key}`)];
    if (keys.some((k) => !Number.isFinite(num(k)) || num(k) < 0 || (num(k) === 0 && !ZERO_ALLOWED.includes(k)))) {
      setMessage({ ok: false, text: 'Every value must be a positive number (the transfer waits may be 0).' });
      return;
    }
    if (!texts.roadsideMessage.trim() || !texts.estimateNote.trim()) {
      setMessage({ ok: false, text: 'The roadside advice and the estimate note cannot be empty.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const speeds = {} as AlgorithmSpeeds;
      SPEEDS.forEach((s) => { speeds[s.key] = num(`speed.${s.key}`); });
      await algorithmParametersApi.update({
        farThresholdM: num('farThresholdM'),
        walkingRangeM: num('walkingRangeM'),
        maxRoadConnectorM: num('maxRoadConnectorM'),
        roadsidePlaceM: num('roadsidePlaceM'),
        roadsideDetourM: num('roadsideDetourM'),
        maxRoadOffsetM: num('maxRoadOffsetM'),
        outsideBiliranM: num('outsideBiliranM'),
        mapStopRadiusM: num('mapStopRadiusM'),
        candidateCount: Math.round(num('candidateCount')),
        maxAccuracyM: num('maxAccuracyM'),
        maxFixAgeSeconds: num('maxFixAgeSeconds'),
        transferBufferMinutes: Math.round(num('transferBufferMinutes')),
        boatTransferBufferMinutes: Math.round(num('boatTransferBufferMinutes')),
        inTownRideMode,
        speeds,
        osrm,
        roadsideMessage: texts.roadsideMessage.trim(),
        roadsideTips: texts.roadsideTips.split('\n').map((t) => t.trim()).filter(Boolean),
        estimateNote: texts.estimateNote.trim(),
      });
      await load();
      setMessage({ ok: true, text: 'Saved. The algorithm uses these values immediately.' });
    } catch (err: unknown) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Failed to save.' });
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return <div style={{ color: 'var(--text-muted)' }}>{message ? message.text : 'Loading algorithm parameters...'}</div>;
  }

  const setValue = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  return (
    <div style={{ backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '12px', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <MapPin size={22} style={{ color: 'var(--teal)' }} />
        <div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>Starting-Point Suggestion Parameters</h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0' }}>
            Thesis Algorithm 1 (Tables 4.6 and 4.7). Changing a value changes results without any code change.
          </p>
        </div>
      </div>

      {dialog}
      <div style={{ border: '1px solid var(--card-border)', borderRadius: '10px', padding: '0.875rem 1rem', backgroundColor: data.composeSeaTrips ? 'var(--status-success-bg)' : 'var(--status-neutral-bg)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 700, fontSize: '0.9rem', cursor: switching ? 'wait' : 'pointer' }}>
          <input type="checkbox" checked={Boolean(data.composeSeaTrips)} disabled={switching} onChange={toggleSeaTrips} style={{ width: 18, height: 18 }} />
          Compose boat trips from the road network (Phase 4)
        </label>
        <span style={hintStyle}>
          {data.composeSeaTrips
            ? 'ON: Maripipi and Sambawan trips are built from the network parts (traced Sea Lanes + roads); stored boat routes answer only where the network cannot reach. Switch off to return to the stored routes instantly.'
            : 'OFF: boat trips use the stored sea routes (as before Phase 4). Review backups/phase4-compare.html before switching on.'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        {PARAMS.map((p) => (
          <div key={p.key}>
            <label style={labelStyle} htmlFor={p.key}>{p.label}{p.unit ? ` (${p.unit})` : ''}</label>
            <input id={p.key} type="number" min="0" step="any" style={inputStyle} value={values[p.key] ?? ''} onChange={setValue(p.key)} />
            <span style={hintStyle}>{p.hint}</span>
          </div>
        ))}
      </div>

      <div>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 0.5rem' }}>Mode speeds v(m) (km/h)</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '1rem' }}>
          {SPEEDS.map((s) => (
            <div key={s.key}>
              <label style={labelStyle} htmlFor={`speed.${s.key}`}>{s.label}</label>
              <input id={`speed.${s.key}`} type="number" min="0" step="any" style={inputStyle} value={values[`speed.${s.key}`] ?? ''} onChange={setValue(`speed.${s.key}`)} />
              <span style={hintStyle}>{s.use}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 0.5rem' }}>Connecting ride inside a town</h3>
        <div style={{ maxWidth: '320px' }}>
          <label style={labelStyle} htmlFor="in-town-ride-mode">Mode</label>
          <select
            id="in-town-ride-mode" style={{ ...inputStyle, backgroundColor: '#FFFFFF' }} value={inTownRideMode}
            onChange={(e) => setInTownRideMode(e.target.value as AlgorithmParameters['inTownRideMode'])}
          >
            <option value="Tricycle">Tricycle</option>
            <option value="Multicab">Multicab</option>
          </select>
          <span style={hintStyle}>
            When the chosen starting point and the route's first boarding place are in the same town (e.g. Bliss Calumpang to
            Naval's Bus/Van Terminal), the trip begins with a ride of this mode.
          </span>
        </div>
      </div>

      <div>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 0.5rem' }}>Road-distance servers (OSRM)</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          <div>
            <label style={labelStyle} htmlFor="osrm-walk">Walking server</label>
            <input id="osrm-walk" style={inputStyle} value={osrm.walkingBaseUrl} onChange={(e) => setOsrm((o) => ({ ...o, walkingBaseUrl: e.target.value }))} />
          </div>
          <div>
            <label style={labelStyle} htmlFor="osrm-drive">Driving server</label>
            <input id="osrm-drive" style={inputStyle} value={osrm.drivingBaseUrl} onChange={(e) => setOsrm((o) => ({ ...o, drivingBaseUrl: e.target.value }))} />
          </div>
        </div>
        <span style={hintStyle}>
          Default: the free public OpenStreetMap servers. The tourist app uses these same addresses (it downloads them with the other parameters), so a self-hosted OSRM can be switched in here without a new app release. Use plain web addresses without passwords or keys. If a server fails the app falls back to straight-line distance.
        </span>
      </div>

      <div>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 0.5rem' }}>Texts shown to tourists</h3>
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div>
            <label style={labelStyle} htmlFor="roadside-message">Roadside advice (shown when the starting point is farther than T)</label>
            <textarea id="roadside-message" rows={3} maxLength={500} style={{ ...inputStyle, resize: 'vertical' }} value={texts.roadsideMessage} onChange={(e) => setTexts((t) => ({ ...t, roadsideMessage: e.target.value }))} />
          </div>
          <div>
            <label style={labelStyle} htmlFor="roadside-tips">Roadside safety tips (one per line, up to 10)</label>
            <textarea id="roadside-tips" rows={4} style={{ ...inputStyle, resize: 'vertical' }} value={texts.roadsideTips} onChange={(e) => setTexts((t) => ({ ...t, roadsideTips: e.target.value }))} />
          </div>
          <div>
            <label style={labelStyle} htmlFor="estimate-note">Estimate note (under every suggestion)</label>
            <textarea id="estimate-note" rows={2} maxLength={500} style={{ ...inputStyle, resize: 'vertical' }} value={texts.estimateNote} onChange={(e) => setTexts((t) => ({ ...t, estimateNote: e.target.value }))} />
          </div>
        </div>
      </div>

      {message && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: message.ok ? '#166534' : '#991B1B' }}>
          {message.ok ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--teal)', color: '#FFFFFF', border: 'none', borderRadius: '8px', padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}
        >
          <Save size={16} />
          {saving ? 'Saving...' : 'Save parameters'}
        </button>
      </div>
    </div>
  );
};
