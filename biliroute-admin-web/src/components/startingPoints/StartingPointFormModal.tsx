import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, MapPinned, AlertCircle } from 'lucide-react';
import type { StartingPoint, StartingPointType } from '../../types';
import { BILIRAN_MUNICIPALITIES } from '../../constants/municipalities';
import { ISLANDS, type Island } from '../../constants/islands';
import type { StartingPointPayload } from '../../api/startingPointAdmin.api';

const TYPES: StartingPointType[] = ['Main Terminal', 'Sub Terminal', 'Waiting Shed', 'Port'];

interface StartingPointFormModalProps {
  point?: StartingPoint | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: StartingPointPayload) => Promise<void>;
}

export const StartingPointFormModal: React.FC<StartingPointFormModalProps> = ({
  point,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const isEdit = Boolean(point);

  const [name, setName] = useState<string>('');
  const [municipality, setMunicipality] = useState<string>('');
  const [type, setType] = useState<StartingPointType | ''>('');
  const [island, setIsland] = useState<Island | ''>('');
  const [description, setDescription] = useState<string>('');
  const [latitude, setLatitude] = useState<string>('');
  const [longitude, setLongitude] = useState<string>('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (point) {
      setName(point.name || '');
      setMunicipality(point.municipality || '');
      setType(point.type || '');
      setIsland(point.island || '');
      setDescription(point.description || '');
      if (point.geoJson?.coordinates) {
        setLongitude(point.geoJson.coordinates[0].toString());
        setLatitude(point.geoJson.coordinates[1].toString());
      } else {
        setLatitude('');
        setLongitude('');
      }
    } else {
      setName('');
      setMunicipality('');
      setType('');
      setIsland('');
      setDescription('');
      setLatitude('');
      setLongitude('');
    }
    setError(null);
  }, [point, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) { setError('Starting point name is required.'); return; }
    if (!municipality.trim()) { setError('Municipality is required.'); return; }

    // Coordinates are optional (a municipality may not have a confirmed point yet) — but if either
    // field is filled in, both must be valid numbers in range, never silently half-saved.
    let geoJson: { type: 'Point'; coordinates: [number, number] } | null = null;
    if (latitude.trim() || longitude.trim()) {
      const latNum = parseFloat(latitude);
      const lngNum = parseFloat(longitude);
      if (Number.isNaN(latNum) || latNum < -90 || latNum > 90) { setError('Latitude must be a number between -90 and 90.'); return; }
      if (Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180) { setError('Longitude must be a number between -180 and 180.'); return; }
      geoJson = { type: 'Point', coordinates: [lngNum, latNum] };
    }

    try {
      setSubmitting(true);
      await onSubmit({ name: name.trim(), municipality: municipality.trim(), type: type || null, description: description.trim(), geoJson, ...(island ? { island } : {}) });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save starting point.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed', inset: 0, backgroundColor: 'rgba(10, 46, 115, 0.5)', backdropFilter: 'blur(4px)',
        zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem',
      }}
    >
      <div
        className="fade-in"
        style={{
          width: '100%', maxWidth: '520px', backgroundColor: '#FFFFFF', borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', overflow: 'hidden', border: '1px solid var(--card-border)',
        }}
      >
        <div style={{ padding: '1.25rem 1.5rem', backgroundColor: 'var(--navy-blue)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <MapPinned size={22} style={{ color: 'var(--teal)' }} />
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
              {isEdit ? `Edit Starting Point — ${point?.municipality}` : 'Add Starting Point'}
            </h2>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-sidebar)', cursor: 'pointer', padding: '0.25rem' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {error && (
            <div style={{ padding: '0.875rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ padding: '0.75rem', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '8px', fontSize: '0.78rem', color: '#1E40AF' }}>
            The name below must match the exact <code>originName</code> string used on real Route documents
            (e.g. "Naval") — tourist route matching is case-insensitive but otherwise exact.
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Name *</label>
            <input
              type="text" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Naval" required
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Municipality *</label>
              <select
                value={municipality} onChange={(e) => setMunicipality(e.target.value)} required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
              >
                <option value="">Select municipality...</option>
                {BILIRAN_MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Type</label>
              <select
                value={type} onChange={(e) => setType(e.target.value as StartingPointType | '')}
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
              >
                <option value="">— not set —</option>
                {TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Island</label>
            <select
              value={island} onChange={(e) => setIsland(e.target.value as Island | '')}
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
            >
              <option value="">— not set (worked out from the map position) —</option>
              {ISLANDS.map((i) => (
                <option key={i} value={i}>{i}</option>
              ))}
            </select>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.35rem 0 0' }}>
              A boat is suggested only when the tourist and the destination are on different islands.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Latitude (-90 to 90)</label>
              <input
                type="number" step="any" value={latitude} onChange={(e) => setLatitude(e.target.value)}
                placeholder="e.g. 11.560557"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Longitude (-180 to 180)</label>
              <input
                type="number" step="any" value={longitude} onChange={(e) => setLongitude(e.target.value)}
                placeholder="e.g. 124.391534"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
              />
            </div>
          </div>
          <p style={{ margin: '-0.5rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Leave both blank if this municipality has no confirmed coordinate yet — it will stay excluded
            from GPS-snapping until filled in, rather than guessing.
          </p>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Description</label>
            <textarea
              value={description} onChange={(e) => setDescription(e.target.value)} rows={2}
              placeholder="e.g. Along Biliran Circumferential Rd, near Brgy. Talahid"
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
            />
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              For a Waiting Shed not tied to one exact point (e.g. along the Circumferential Road),
              pick the nearest municipality above and describe the exact spot here.
            </p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem', marginTop: '0.5rem' }}>
            <button type="button" onClick={onClose} style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.75 : 1 }}>
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Starting Point'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
