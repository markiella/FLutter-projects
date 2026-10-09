import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, AlertCircle } from 'lucide-react';
import { destinationAdminApi } from '../../api/destinationAdmin.api';
import { routeAdminApi } from '../../api/routeAdmin.api';
import type {
  Advisory,
  AdvisoryCategory,
  AdvisorySeverity,
  Destination,
  Route,
} from '../../types';

interface AdvisoryFormModalProps {
  advisory?: Advisory | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Partial<Advisory>) => Promise<void>;
}

const CATEGORIES: AdvisoryCategory[] = [
  'Weather',
  'Sea Condition',
  'Road Condition',
  'Transport Disruption',
  'Safety',
  'General Tourism',
];

const SEVERITIES: AdvisorySeverity[] = ['Info', 'Caution', 'Warning', 'Critical'];

export const AdvisoryFormModal: React.FC<AdvisoryFormModalProps> = ({
  advisory,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const isEdit = Boolean(advisory);

  const [title, setTitle] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [category, setCategory] = useState<AdvisoryCategory>('Sea Condition');
  const [severity, setSeverity] = useState<AdvisorySeverity>('Caution');

  const [effectiveFrom, setEffectiveFrom] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState<string>('');

  const [affectedDestinationIds, setAffectedDestinationIds] = useState<string[]>([]);
  const [affectedRouteIds, setAffectedRouteIds] = useState<string[]>([]);
  const [affectedAreasInput, setAffectedAreasInput] = useState<string>('');
  const [issuedBy, setIssuedBy] = useState<string>('Biliran Tourism Office');
  const [isActive, setIsActive] = useState<boolean>(true);

  // Selectors Data
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      Promise.all([
        destinationAdminApi.getAllDestinations().catch(() => []),
        routeAdminApi.getRoutes().catch(() => []),
      ]).then(([dests, rts]) => {
        setDestinations(dests);
        setRoutes(rts);
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (advisory) {
      setTitle(advisory.title || '');
      setMessage(advisory.message || '');
      setCategory(advisory.category || 'Sea Condition');
      setSeverity(advisory.severity || 'Caution');

      const effDate = advisory.effectiveFrom ? new Date(advisory.effectiveFrom).toISOString().slice(0, 16) : new Date().toISOString().slice(0, 16);
      const expDate = advisory.expiresAt ? new Date(advisory.expiresAt).toISOString().slice(0, 16) : '';
      setEffectiveFrom(effDate);
      setExpiresAt(expDate);

      const destIds = advisory.affectedDestinationIds?.map((d) => (typeof d === 'object' && d !== null ? d._id : d)) || [];
      const routeIds = advisory.affectedRouteIds?.map((r) => (typeof r === 'object' && r !== null ? r._id : r)) || [];
      setAffectedDestinationIds(destIds);
      setAffectedRouteIds(routeIds);

      setAffectedAreasInput(advisory.affectedAreas?.join(', ') || '');
      setIssuedBy(advisory.issuedBy || 'Biliran Tourism Office');
      setIsActive(advisory.isActive !== undefined ? advisory.isActive : true);
    } else {
      const now = new Date();
      const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      setTitle('');
      setMessage('');
      setCategory('Sea Condition');
      setSeverity('Caution');
      setEffectiveFrom(now.toISOString().slice(0, 16));
      setExpiresAt(in24h.toISOString().slice(0, 16));
      setAffectedDestinationIds([]);
      setAffectedRouteIds([]);
      setAffectedAreasInput('');
      setIssuedBy('Biliran Tourism Office');
      setIsActive(true);
    }
    setError(null);
  }, [advisory, isOpen]);

  if (!isOpen) return null;

  const toggleDestination = (id: string) => {
    setAffectedDestinationIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const toggleRoute = (id: string) => {
    setAffectedRouteIds((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Advisory title is required.');
      return;
    }
    if (!message.trim()) {
      setError('Advisory message description is required.');
      return;
    }
    if (!expiresAt) {
      setError('Expiration date & time is required.');
      return;
    }

    const effDateObj = new Date(effectiveFrom);
    const expDateObj = new Date(expiresAt);

    if (expDateObj <= effDateObj) {
      setError('Expiration date must be strictly after the effective start date.');
      return;
    }

    const payload: Partial<Advisory> = {
      title: title.trim(),
      message: message.trim(),
      category,
      severity,
      effectiveFrom: effDateObj.toISOString(),
      expiresAt: expDateObj.toISOString(),
      affectedDestinationIds,
      affectedRouteIds,
      affectedAreas: affectedAreasInput.split(',').map((s) => s.trim()).filter(Boolean),
      issuedBy: issuedBy.trim() || 'Biliran Tourism Office',
      isActive,
    };

    try {
      setSubmitting(true);
      await onSubmit(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save travel advisory.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(10, 46, 115, 0.5)',
        backdropFilter: 'blur(4px)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        className="fade-in"
        style={{
          width: '100%',
          maxWidth: '720px',
          maxHeight: '90vh',
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--card-border)',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            backgroundColor: 'var(--navy-blue)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertTriangle size={22} style={{ color: 'var(--status-warning)' }} />
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
              {isEdit ? `Edit Advisory — ${advisory?.title}` : 'Publish Travel Advisory'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-sidebar)',
              cursor: 'pointer',
              padding: '0.25rem',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {error && (
            <div style={{ padding: '0.875rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Advisory Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Rough Sea Conditions — Maripipi & Sambawan Passage"
              required
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdvisoryCategory)}
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Severity Level *</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AdvisorySeverity)}
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
              >
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Effective From *</label>
              <input
                type="datetime-local"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Expires At *</label>
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Advisory Message & Warning Rationale *</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              placeholder="Detailed safety bulletin for tourists and boat operators..."
              required
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
            />
          </div>

          {/* Affected Destinations Selector */}
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>Affected Destinations</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', maxHeight: '120px', overflowY: 'auto', padding: '0.5rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              {destinations.map((d) => (
                <button
                  key={d._id}
                  type="button"
                  onClick={() => toggleDestination(d._id)}
                  style={{
                    padding: '0.3rem 0.65rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    border: '1px solid #CBD5E1',
                    backgroundColor: affectedDestinationIds.includes(d._id) ? 'var(--navy-blue)' : '#FFFFFF',
                    color: affectedDestinationIds.includes(d._id) ? '#FFFFFF' : 'var(--text-primary)',
                    cursor: 'pointer',
                  }}
                >
                  {d.name}
                </button>
              ))}
            </div>
          </div>

          {/* Affected Routes Selector */}
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>Affected Routes</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', maxHeight: '120px', overflowY: 'auto', padding: '0.5rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              {routes.map((r) => (
                <button
                  key={r._id}
                  type="button"
                  onClick={() => toggleRoute(r._id)}
                  style={{
                    padding: '0.3rem 0.65rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    border: '1px solid #CBD5E1',
                    backgroundColor: affectedRouteIds.includes(r._id) ? 'var(--royal-blue)' : '#FFFFFF',
                    color: affectedRouteIds.includes(r._id) ? '#FFFFFF' : 'var(--text-primary)',
                    cursor: 'pointer',
                  }}
                >
                  {r.label} ({r.originName} → {r.destinationName})
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Affected Areas (Comma separated)</label>
              <input
                type="text"
                value={affectedAreasInput}
                onChange={(e) => setAffectedAreasInput(e.target.value)}
                placeholder="Kawayan Port, Maripipi Waters"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Issued By</label>
              <input
                type="text"
                value={issuedBy}
                onChange={(e) => setIssuedBy(e.target.value)}
                placeholder="Biliran Tourism Office"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <input
              type="checkbox"
              id="advisoryIsActive"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{ width: '18px', height: '18px', cursor: 'pointer' }}
            />
            <label htmlFor="advisoryIsActive" style={{ fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
              Publish Active Advisory Bulletin
            </label>
          </div>

          {/* Modal Actions Footer */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem', marginTop: 'auto' }}>
            <button
              type="button"
              onClick={onClose}
              style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.75 : 1 }}
            >
              {submitting ? 'Publishing...' : isEdit ? 'Save Changes' : 'Publish Advisory'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
