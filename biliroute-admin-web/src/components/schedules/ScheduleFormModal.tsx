import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Calendar, AlertCircle } from 'lucide-react';
import { providerAdminApi } from '../../api/providerAdmin.api';
import { routeAdminApi } from '../../api/routeAdmin.api';
import type {
  TransportSchedule,
  TransportProvider,
  Route,
  TransportMode,
  DayOfWeek,
} from '../../types';

interface ScheduleFormModalProps {
  schedule?: TransportSchedule | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Partial<TransportSchedule>) => Promise<void>;
}

const ALL_DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TRANSPORT_MODES: TransportMode[] = ['Jeepney', 'Multicab', 'Van', 'Habal-habal', 'Tricycle', 'Boat', 'Boat Charter', 'Ferry', 'Bus'];

export const ScheduleFormModal: React.FC<ScheduleFormModalProps> = ({
  schedule,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const isEdit = Boolean(schedule);

  const [providerId, setProviderId] = useState<string>('');
  const [routeId, setRouteId] = useState<string>('');
  const [routeStepSequence, setRouteStepSequence] = useState<number>(1);
  const [transportMode, setTransportMode] = useState<TransportMode>('Boat Charter');
  const [departureTimesInput, setDepartureTimesInput] = useState<string>('06:00, 08:30, 13:00, 16:00');
  const [estimatedDurationMinutes, setEstimatedDurationMinutes] = useState<number>(30);
  const [operatingDays, setOperatingDays] = useState<DayOfWeek[]>(ALL_DAYS);

  const [isSeasonalOnly, setIsSeasonalOnly] = useState<boolean>(false);
  const [isAvailable, setIsAvailable] = useState<boolean>(true);

  const [weatherDependent, setWeatherDependent] = useState<boolean>(true);
  const [minimumPassengers, setMinimumPassengers] = useState<number>(1);
  const [advanceBookingRequired, setAdvanceBookingRequired] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  // Selector Data
  const [providers, setProviders] = useState<TransportProvider[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      Promise.all([
        providerAdminApi.getAllProvidersAdmin().catch(() => []),
        routeAdminApi.getRoutes().catch(() => []),
      ]).then(([provs, rts]) => {
        setProviders(provs);
        setRoutes(rts);
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (schedule) {
      const pId = typeof schedule.providerId === 'object' && schedule.providerId !== null ? schedule.providerId._id : schedule.providerId;
      const rId = typeof schedule.routeId === 'object' && schedule.routeId !== null ? schedule.routeId._id : schedule.routeId;

      setProviderId(pId || '');
      setRouteId(rId || '');
      setRouteStepSequence(schedule.routeStepSequence || 1);
      setTransportMode(schedule.transportMode || 'Boat Charter');
      setDepartureTimesInput(schedule.departureTimes?.join(', ') || '');
      setEstimatedDurationMinutes(schedule.estimatedDurationMinutes || 30);
      setOperatingDays(schedule.operatingDays || ALL_DAYS);

      setIsSeasonalOnly(schedule.isSeasonalOnly || false);
      setIsAvailable(schedule.isAvailable !== undefined ? schedule.isAvailable : true);

      setWeatherDependent(schedule.availability?.weatherDependent || false);
      setMinimumPassengers(schedule.availability?.minimumPassengers || 1);
      setAdvanceBookingRequired(schedule.availability?.advanceBookingRequired || false);
      setNotes(schedule.notes || '');
    } else {
      setProviderId('');
      setRouteId('');
      setRouteStepSequence(1);
      setTransportMode('Boat Charter');
      setDepartureTimesInput('06:00, 08:30, 13:00, 16:00');
      setEstimatedDurationMinutes(30);
      setOperatingDays(ALL_DAYS);
      setIsSeasonalOnly(false);
      setIsAvailable(true);
      setWeatherDependent(true);
      setMinimumPassengers(1);
      setAdvanceBookingRequired(false);
      setNotes('');
    }
    setError(null);
  }, [schedule, isOpen]);

  if (!isOpen) return null;

  const toggleOperatingDay = (day: DayOfWeek) => {
    setOperatingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!providerId) {
      setError('Transport Provider must be selected.');
      return;
    }
    if (!routeId) {
      setError('Route must be selected.');
      return;
    }
    if (estimatedDurationMinutes < 1) {
      setError('Duration must be at least 1 minute.');
      return;
    }

    const payload: Partial<TransportSchedule> = {
      providerId,
      routeId,
      routeStepSequence,
      transportMode,
      departureTimes: departureTimesInput.split(',').map((s) => s.trim()).filter(Boolean),
      estimatedDurationMinutes,
      operatingDays,
      isSeasonalOnly,
      isAvailable,
      availability: {
        weatherDependent,
        minimumPassengers,
        advanceBookingRequired,
      },
      notes: notes.trim(),
    };

    try {
      setSubmitting(true);
      await onSubmit(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save schedule.');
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
          maxWidth: '640px',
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
            <Calendar size={22} style={{ color: 'var(--status-info)' }} />
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
              {isEdit ? 'Edit Transport Schedule' : 'Create Transport Schedule'}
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Select Provider *</label>
              <select
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
                required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
              >
                <option value="">Select Transport Provider...</option>
                {providers.map((p) => (
                  <option key={p._id} value={p._id}>{p.name} ({p.type})</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Select Route *</label>
              <select
                value={routeId}
                onChange={(e) => setRouteId(e.target.value)}
                required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
              >
                <option value="">Select Route...</option>
                {routes.map((r) => (
                  <option key={r._id} value={r._id}>{r.label} ({r.originName} → {r.destinationName})</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Route Leg Sequence *</label>
              <input
                type="number"
                min="1"
                value={routeStepSequence}
                onChange={(e) => setRouteStepSequence(Number(e.target.value))}
                required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Transport Mode *</label>
              <select
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
              >
                {TRANSPORT_MODES.map((tm) => (
                  <option key={tm} value={tm}>{tm}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Estimated Mins *</label>
              <input
                type="number"
                min="1"
                value={estimatedDurationMinutes}
                onChange={(e) => setEstimatedDurationMinutes(Number(e.target.value))}
                required
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Departure Times (24h format, comma separated)</label>
            <input
              type="text"
              value={departureTimesInput}
              onChange={(e) => setDepartureTimesInput(e.target.value)}
              placeholder="06:00, 08:30, 13:00, 16:30"
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', fontFamily: 'monospace' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Operating Days</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {ALL_DAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleOperatingDay(day)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    border: '1px solid #CBD5E1',
                    backgroundColor: operatingDays.includes(day) ? 'var(--navy-blue)' : '#FFFFFF',
                    color: operatingDays.includes(day) ? '#FFFFFF' : 'var(--text-primary)',
                    cursor: 'pointer',
                  }}
                >
                  {day.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="weatherDep"
                  checked={weatherDependent}
                  onChange={(e) => setWeatherDependent(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="weatherDep" style={{ fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Weather Dependent</label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="advBook"
                  checked={advanceBookingRequired}
                  onChange={(e) => setAdvanceBookingRequired(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="advBook" style={{ fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Advance Booking Required</label>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="isSeasonal"
                  checked={isSeasonalOnly}
                  onChange={(e) => setIsSeasonalOnly(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="isSeasonal" style={{ fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Seasonal Schedule Only</label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  id="schedAvail"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <label htmlFor="schedAvail" style={{ fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Currently Available</label>
              </div>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Schedule Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Subject to sea wave conditions"
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
            />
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
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
