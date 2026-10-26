import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Trash2, ArrowUp, ArrowDown, Navigation, AlertCircle } from 'lucide-react';
import { destinationAdminApi } from '../../api/destinationAdmin.api';
import { providerAdminApi } from '../../api/providerAdmin.api';
import { PathTracerModal } from './PathTracerModal';
import type {
  Route,
  RouteStep,
  RouteLabel,
  RouteType,
  SafetyStatus,
  TransportMode,
  FareType,
  Destination,
  TransportProvider,
} from '../../types';

interface RouteFormModalProps {
  route?: Route | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Partial<Route>) => Promise<void>;
}

const ROUTE_LABELS: RouteLabel[] = ['Budget-Friendly', 'Fastest', 'Recommended', 'Alternative', 'Comfort'];
const ROUTE_TYPES: RouteType[] = ['Land', 'Sea', 'Land + Sea'];
const SAFETY_STATUSES: SafetyStatus[] = ['safe', 'caution', 'warning', 'unsafe'];
const TRANSPORT_MODES: TransportMode[] = ['Jeepney', 'Multicab', 'Van', 'Habal-habal', 'Tricycle', 'Boat', 'Boat Charter', 'Ferry', 'Bus'];
/** Boat/ferry steps get their line from the stored sea lane (admin → Sea Lanes), not from this form. */
const isSeaMode = (mode: TransportMode) => mode === 'Boat' || mode === 'Boat Charter' || mode === 'Ferry';

export const RouteFormModal: React.FC<RouteFormModalProps> = ({
  route,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const isEdit = Boolean(route);

  // Form State
  const [routeId, setRouteId] = useState<string>('');
  const [label, setLabel] = useState<RouteLabel>('Recommended');
  const [badge, setBadge] = useState<string>('');
  const [originName, setOriginName] = useState<string>('Naval');
  const [destinationId, setDestinationId] = useState<string>('');
  const [destinationName, setDestinationName] = useState<string>('');
  const [routeType, setRouteType] = useState<RouteType>('Land + Sea');
  const [safetyStatus, setSafetyStatus] = useState<SafetyStatus>('safe');
  const [isActive, setIsActive] = useState<boolean>(true);

  // Embedded Steps State
  const [steps, setSteps] = useState<RouteStep[]>([]);
  // Raw textarea content per step index for the custom-polyline paste field, kept separate from
  // `steps[i].customPolyline` so invalid/in-progress JSON doesn't get silently discarded while
  // typing — only committed to the step once it parses as a valid GeoJSON LineString.
  const [polylineText, setPolylineText] = useState<Record<number, string>>({});
  const [polylineError, setPolylineError] = useState<Record<number, string | null>>({});
  // Index of the step whose path is currently being traced on the map (null = tracer closed).
  const [tracingIndex, setTracingIndex] = useState<number | null>(null);

  // Selectors Data
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [providers, setProviders] = useState<TransportProvider[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      // Fetch selector references
      Promise.all([
        destinationAdminApi.getAllDestinations().catch(() => []),
        providerAdminApi.getAllProvidersAdmin().catch(() => []),
      ]).then(([dests, provs]) => {
        setDestinations(dests);
        setProviders(provs);
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (route) {
      setRouteId(route.routeId || '');
      setLabel(route.label || 'Recommended');
      setBadge(route.badge || '');
      setOriginName(route.originName || 'Naval');

      const destIdStr = typeof route.destinationId === 'object' && route.destinationId !== null
        ? route.destinationId._id
        : (route.destinationId || '');
      setDestinationId(destIdStr);
      setDestinationName(route.destinationName || '');

      setRouteType(route.routeType || 'Land + Sea');
      setSafetyStatus(route.safetyStatus || 'safe');
      setIsActive(route.isActive !== undefined ? route.isActive : true);

      const loadedSteps = route.steps || [];
      setSteps(loadedSteps);
      setPolylineText(
        Object.fromEntries(
          loadedSteps.map((s, i) => [i, s.customPolyline ? JSON.stringify(s.customPolyline, null, 2) : '']),
        ),
      );
      setPolylineError({});
    } else {
      setRouteId('');
      setLabel('Recommended');
      setBadge('⭐ Recommended');
      setOriginName('Naval');
      setDestinationId('');
      setDestinationName('');
      setRouteType('Land + Sea');
      setSafetyStatus('safe');
      setIsActive(true);

      // Default initial step
      setSteps([
        {
          sequence: 1,
          fromName: 'Naval',
          toName: 'Kawayan Port',
          transportMode: 'Multicab',
          farePHP: 55,
          fareType: 'per_person',
          fareIsNegotiable: true,
          durationMinutes: 45,
          fareSource: 'Biliran Tourism Office',
        },
      ]);
    }
    setError(null);
  }, [route, isOpen]);

  if (!isOpen) return null;

  const handleDestinationSelect = (dId: string) => {
    setDestinationId(dId);
    const dest = destinations.find((d) => d._id === dId);
    if (dest) {
      setDestinationName(dest.name);
      if (!isEdit && !routeId) {
        const generatedId = `route-${originName.toLowerCase()}-${dest.slug || dest.name.toLowerCase().replace(/\s+/g, '-')}-${label.toLowerCase()}`;
        setRouteId(generatedId);
      }
    }
  };

  // Step Manipulation Helpers
  const addStep = () => {
    const lastStep = steps[steps.length - 1];
    const newFrom = lastStep ? lastStep.toName : originName;

    setSteps((prev) => [
      ...prev,
      {
        sequence: prev.length + 1,
        fromName: newFrom,
        toName: destinationName || 'Destination',
        transportMode: 'Habal-habal',
        farePHP: 50,
        fareType: 'per_person',
        fareIsNegotiable: true,
        durationMinutes: 20,
        fareSource: 'Biliran Tourism Office',
      },
    ]);
  };

  const updateStep = (index: number, field: keyof RouteStep, value: unknown) => {
    setSteps((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  /** Parses the pasted text as a GeoJSON LineString and commits it to the step only once valid —
   * an empty textarea clears the override (falls back to live Mapbox Directions for that leg). */
  const handlePolylineChange = (index: number, text: string) => {
    setPolylineText((prev) => ({ ...prev, [index]: text }));

    if (!text.trim()) {
      setPolylineError((prev) => ({ ...prev, [index]: null }));
      updateStep(index, 'customPolyline', null);
      return;
    }

    try {
      const parsed = JSON.parse(text);
      const coords = parsed?.type === 'LineString' ? parsed.coordinates : null;
      const valid =
        Array.isArray(coords) &&
        coords.length >= 2 &&
        coords.every(
          (pt: unknown) =>
            Array.isArray(pt) &&
            pt.length === 2 &&
            typeof pt[0] === 'number' &&
            typeof pt[1] === 'number' &&
            pt[0] >= -180 && pt[0] <= 180 && pt[1] >= -90 && pt[1] <= 90,
        );
      if (!valid) {
        setPolylineError((prev) => ({
          ...prev,
          [index]: 'Must be a GeoJSON LineString: { "type": "LineString", "coordinates": [[lng,lat], ...] }, at least 2 points.',
        }));
        return;
      }
      setPolylineError((prev) => ({ ...prev, [index]: null }));
      updateStep(index, 'customPolyline', { type: 'LineString', coordinates: coords });
    } catch {
      setPolylineError((prev) => ({ ...prev, [index]: 'Not valid JSON.' }));
    }
  };

  const updateStepProvider = (index: number, providerIdStr: string) => {
    const prov = providers.find((p) => p._id === providerIdStr);
    setSteps((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        providerId: providerIdStr || null,
        providerName: prov ? prov.name : null,
      };
      return next;
    });
  };

  const moveStep = (index: number, direction: 'up' | 'down') => {
    if ((direction === 'up' && index === 0) || (direction === 'down' && index === steps.length - 1)) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    setSteps((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIdx];
      next[targetIdx] = temp;
      // Re-sequence 1..N
      return next.map((s, i) => ({ ...s, sequence: i + 1 }));
    });
  };

  const removeStep = (index: number) => {
    if (steps.length <= 1) {
      setError('A route must contain at least one step.');
      return;
    }
    setSteps((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.map((s, i) => ({ ...s, sequence: i + 1 }));
    });
  };

  const validate = (): boolean => {
    if (!routeId.trim()) {
      setError('Route Identifier ID is required.');
      return false;
    }
    if (!originName.trim()) {
      setError('Origin Name is required.');
      return false;
    }
    if (!destinationId) {
      setError('Destination must be selected.');
      return false;
    }
    if (steps.length === 0) {
      setError('At least one route step is required.');
      return false;
    }

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (!step.fromName.trim() || !step.toName.trim()) {
        setError(`Step ${i + 1} must specify From and To names.`);
        return false;
      }
      if (step.farePHP < 0) {
        setError(`Step ${i + 1} fare amount must be 0 or greater.`);
        return false;
      }
      if (step.durationMinutes < 1) {
        setError(`Step ${i + 1} duration must be at least 1 minute.`);
        return false;
      }
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validate()) return;

    // Derived totals
    const calculatedTotalFare = steps.reduce((sum, s) => sum + (Number(s.farePHP) || 0), 0);
    const calculatedTotalDuration = steps.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0);
    const calculatedTransfers = Math.max(0, steps.length - 1);
    const calculatedModes = Array.from(new Set(steps.map((s) => s.transportMode)));
    const calculatedSeaTravel = steps.some((s) => ['Boat', 'Boat Charter', 'Ferry'].includes(s.transportMode));

    const payload: Partial<Route> = {
      routeId: routeId.trim().toLowerCase(),
      label,
      badge: badge.trim(),
      originName: originName.trim(),
      destinationId,
      destinationName,
      totalFarePHP: calculatedTotalFare,
      totalDurationMinutes: calculatedTotalDuration,
      numberOfTransfers: calculatedTransfers,
      routeType,
      transportModes: calculatedModes,
      hasSeaTravel: calculatedSeaTravel,
      steps: steps.map((s, idx) => ({ ...s, sequence: idx + 1 })),
      safetyStatus,
      isActive,
    };

    try {
      setSubmitting(true);
      await onSubmit(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save route.');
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
          maxWidth: '820px',
          maxHeight: '92vh',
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
            <Navigation size={22} style={{ color: 'var(--royal-blue)' }} />
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
              {isEdit ? `Edit Route — ${route?.label}` : 'Create Multi-Step Route'}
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {error && (
            <div style={{ padding: '0.875rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Route Header Details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1.25rem', backgroundColor: '#F8FAFC', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              1. Route Overview & Target Destination
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Route Identifier ID *</label>
                <input
                  type="text"
                  value={routeId}
                  onChange={(e) => setRouteId(e.target.value)}
                  placeholder="e.g. route-naval-sambawan-budget"
                  required
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem', fontFamily: 'monospace' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Route Label *</label>
                <select
                  value={label}
                  onChange={(e) => setLabel(e.target.value as RouteLabel)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
                >
                  {ROUTE_LABELS.map((lbl) => (
                    <option key={lbl} value={lbl}>{lbl}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Badge Display Text</label>
                <input
                  type="text"
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  placeholder="e.g. ⭐ Recommended"
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Starting Origin *</label>
                <input
                  type="text"
                  value={originName}
                  onChange={(e) => setOriginName(e.target.value)}
                  placeholder="e.g. Naval"
                  required
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Target Destination *</label>
                <select
                  value={destinationId}
                  onChange={(e) => handleDestinationSelect(e.target.value)}
                  required
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
                >
                  <option value="">Select Destination Target...</option>
                  {destinations.map((d) => (
                    <option key={d._id} value={d._id}>{d.name} ({d.location?.municipality})</option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Route Type *</label>
                <select
                  value={routeType}
                  onChange={(e) => setRouteType(e.target.value as RouteType)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
                >
                  {ROUTE_TYPES.map((rt) => (
                    <option key={rt} value={rt}>{rt}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Safety Status</label>
                <select
                  value={safetyStatus}
                  onChange={(e) => setSafetyStatus(e.target.value as SafetyStatus)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
                >
                  {SAFETY_STATUSES.map((ss) => (
                    <option key={ss} value={ss}>{ss.toUpperCase()}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '1.25rem' }}>
                <input
                  type="checkbox"
                  id="routeIsActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                />
                <label htmlFor="routeIsActive" style={{ fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
                  Active in Recommendation Engine
                </label>
              </div>
            </div>
          </div>

          {/* Section 2: Multi-Step Sequence Builder */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  2. Embedded Route Steps Sequence ({steps.length} {steps.length === 1 ? 'Step' : 'Steps'})
                </h3>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Define each leg of transit. Fares and durations will be automatically summed.
                </span>
              </div>

              <button
                type="button"
                onClick={addStep}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.4rem 0.875rem',
                  backgroundColor: 'var(--royal-blue)',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Plus size={16} /> Add Route Leg
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {steps.map((step, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '1rem',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '10px',
                    border: '1px solid var(--card-border)',
                    boxShadow: '0 2px 4px rgba(0, 0, 0, 0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #F1F5F9', paddingBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--navy-blue)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <strong style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                        Leg {idx + 1}: {step.fromName || 'Origin'} → {step.toName || 'Destination'}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <button
                        type="button"
                        onClick={() => moveStep(idx, 'up')}
                        disabled={idx === 0}
                        title="Move step up"
                        style={{ padding: '0.2rem 0.4rem', border: 'none', background: 'transparent', cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.3 : 1 }}
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStep(idx, 'down')}
                        disabled={idx === steps.length - 1}
                        title="Move step down"
                        style={{ padding: '0.2rem 0.4rem', border: 'none', background: 'transparent', cursor: idx === steps.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === steps.length - 1 ? 0.3 : 1 }}
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStep(idx)}
                        title="Remove step"
                        style={{ padding: '0.2rem 0.4rem', border: 'none', background: 'transparent', color: '#EF4444', cursor: 'pointer' }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  {/* Step Fields Row 1: From, To, Transport Mode, Provider Selector */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>From Station *</label>
                      <input
                        type="text"
                        value={step.fromName}
                        onChange={(e) => updateStep(idx, 'fromName', e.target.value)}
                        placeholder="e.g. Naval"
                        required
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>To Station *</label>
                      <input
                        type="text"
                        value={step.toName}
                        onChange={(e) => updateStep(idx, 'toName', e.target.value)}
                        placeholder="e.g. Kawayan Port"
                        required
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Transport Mode *</label>
                      <select
                        value={step.transportMode}
                        onChange={(e) => updateStep(idx, 'transportMode', e.target.value as TransportMode)}
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}
                      >
                        {TRANSPORT_MODES.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Operator / Provider</label>
                      <select
                        value={typeof step.providerId === 'object' && step.providerId !== null ? step.providerId._id : (step.providerId || '')}
                        onChange={(e) => updateStepProvider(idx, e.target.value)}
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}
                      >
                        <option value="">Anonymous / Local Co-op</option>
                        {providers.map((p) => (
                          <option key={p._id} value={p._id}>{p.name} ({p.type})</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Step Fields Row 2: Fare, Fare Type, Duration, Transfer Note */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Fare (PHP) *</label>
                      <input
                        type="number"
                        min="0"
                        value={step.farePHP}
                        onChange={(e) => updateStep(idx, 'farePHP', Number(e.target.value))}
                        required
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.35rem', fontSize: '0.72rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={step.fareIsNegotiable}
                          onChange={(e) => updateStep(idx, 'fareIsNegotiable', e.target.checked)}
                        />
                        Negotiable (varies with fuel price, driver, season)
                      </label>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Fare Type *</label>
                      <select
                        value={step.fareType}
                        onChange={(e) => updateStep(idx, 'fareType', e.target.value as FareType)}
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}
                      >
                        <option value="per_person">per_person (₱/head)</option>
                        <option value="per_charter">per_charter (₱ total)</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Duration (Mins) *</label>
                      <input
                        type="number"
                        min="1"
                        value={step.durationMinutes}
                        onChange={(e) => updateStep(idx, 'durationMinutes', Number(e.target.value))}
                        required
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Transfer Note</label>
                      <input
                        type="text"
                        value={step.transferNote || ''}
                        onChange={(e) => updateStep(idx, 'transferNote', e.target.value)}
                        placeholder="e.g. Walk 2 mins to wharf"
                        style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}
                      />
                    </div>
                  </div>

                  {/* Step Field Row 3: Custom Polyline Override */}
                  {isSeaMode(step.transportMode) ? (
                    <div style={{ padding: '0.6rem 0.75rem', borderRadius: 8, background: '#F0F9FF', border: '1px solid #BAE6FD', fontSize: '0.78rem', color: '#075985' }}>
                      <strong>Sea lane:</strong> the line for {step.fromName || 'this leg'} → {step.toName || 'this leg'} is stored
                      once and added to this step automatically when you save. To change it for every route that uses the
                      crossing, edit it in{' '}
                      <a href="/sea-lanes" target="_blank" rel="noreferrer" style={{ color: 'var(--royal-blue)', fontWeight: 700 }}>Sea Lanes</a>.
                    </div>
                  ) : (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem', gap: '0.5rem' }}>
                      <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        Custom Path Override (GeoJSON LineString, optional)
                      </label>
                      <button
                        type="button"
                        onClick={() => setTracingIndex(idx)}
                        style={{ padding: '0.25rem 0.7rem', borderRadius: 6, border: '1px solid var(--royal-blue)', background: '#fff', color: 'var(--royal-blue)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Trace on map
                      </button>
                    </div>
                    <textarea
                      value={polylineText[idx] ?? ''}
                      onChange={(e) => handlePolylineChange(idx, e.target.value)}
                      placeholder={'Paste a GeoJSON LineString for roads/trails the map\'s auto-routing doesn\'t\nknow well, e.g. from geojson.io:\n{ "type": "LineString", "coordinates": [[124.39, 11.56], [124.40, 11.57]] }\nLeave blank to use live Mapbox Directions for this leg instead.'}
                      rows={3}
                      style={{
                        width: '100%', padding: '0.5rem 0.6rem', borderRadius: '6px', fontSize: '0.75rem',
                        fontFamily: 'monospace', resize: 'vertical',
                        border: polylineError[idx] ? '1px solid #EF4444' : '1px solid #CBD5E1',
                      }}
                    />
                    {polylineError[idx] && (
                      <p style={{ margin: '0.25rem 0 0', fontSize: '0.72rem', color: '#DC2626' }}>{polylineError[idx]}</p>
                    )}
                  </div>
                  )}
                </div>
              ))}
            </div>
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
              {submitting ? 'Saving Route...' : isEdit ? 'Save Changes' : 'Create Route'}
            </button>
          </div>
        </form>
      </div>
      {tracingIndex !== null && (
        <PathTracerModal
          title={`${steps[tracingIndex]?.fromName || 'Start'} → ${steps[tracingIndex]?.toName || 'End'}`}
          initial={(steps[tracingIndex]?.customPolyline?.coordinates as [number, number][] | undefined) ?? []}
          onClose={() => setTracingIndex(null)}
          onApply={(coords) => {
            handlePolylineChange(
              tracingIndex,
              JSON.stringify({ type: 'LineString', coordinates: coords }, null, 2),
            );
            setTracingIndex(null);
          }}
        />
      )}
    </div>,
    document.body,
  );
};
