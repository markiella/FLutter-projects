import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, MapPin } from 'lucide-react';
import { destinationAdminApi } from '../../api/destinationAdmin.api';
import { stakeholderApi } from '../../api/stakeholder.api';
import type { Destination, User } from '../../types';

interface AssignDestinationModalProps {
  isOpen: boolean;
  stakeholder: User | null;
  allStakeholders: User[];
  onClose: () => void;
  onAssigned: () => void;
}

export const AssignDestinationModal: React.FC<AssignDestinationModalProps> = ({
  isOpen,
  stakeholder,
  allStakeholders,
  onClose,
  onAssigned,
}) => {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedId(null);
    setError(null);
    setSearch('');
    (async () => {
      try {
        setLoading(true);
        const data = await destinationAdminApi.getAllDestinations();
        setDestinations(data);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load destinations.');
      } finally {
        setLoading(false);
      }
    })();
  }, [isOpen]);

  const assignedDestinationIds = useMemo(
    () =>
      new Set(
        allStakeholders
          .map((s) => {
            // Raw id from the backend (populate() can yield null for a dangling reference).
            const d = s.assignedDestinationId;
            if (!d) return null;
            return typeof d === 'string' ? d : d._id;
          })
          .filter((id): id is string => Boolean(id))
      ),
    [allStakeholders]
  );

  const availableDestinations = useMemo(
    () =>
      destinations
        .filter((d) => !assignedDestinationIds.has(d._id))
        .filter((d) => (search.trim() ? d.name.toLowerCase().includes(search.toLowerCase().trim()) : true)),
    [destinations, assignedDestinationIds, search]
  );

  if (!isOpen || !stakeholder) return null;

  const handleAssign = async () => {
    if (!selectedId) {
      setError('Select a destination to assign.');
      return;
    }
    try {
      setSubmitting(true);
      setError(null);
      await stakeholderApi.assignDestination(stakeholder._id, selectedId);
      onAssigned();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to assign destination.');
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
          width: '100%', maxWidth: '520px', maxHeight: '80vh', backgroundColor: '#FFFFFF', borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', display: 'flex', flexDirection: 'column',
          overflow: 'hidden', border: '1px solid var(--card-border)',
        }}
      >
        <div
          style={{
            padding: '1.25rem 1.5rem', backgroundColor: 'var(--navy-blue)', color: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <MapPin size={20} style={{ color: 'var(--teal)' }} />
            <div>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>Assign Destination</h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--teal)' }}>to {stakeholder.fullName}</span>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-sidebar)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {error && (
            <div style={{ padding: '0.75rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem' }}>
              {error}
            </div>
          )}

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search unassigned destinations..."
            style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.875rem' }}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '320px', overflowY: 'auto' }}>
            {loading ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '1.5rem' }}>Loading destinations...</p>
            ) : availableDestinations.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '1.5rem' }}>
                No unassigned destinations match your search.
              </p>
            ) : (
              availableDestinations.map((d) => (
                <label
                  key={d._id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.625rem 0.75rem',
                    borderRadius: '8px', border: selectedId === d._id ? '2px solid var(--royal-blue)' : '1px solid #E2E8F0',
                    backgroundColor: selectedId === d._id ? '#EFF6FF' : '#FFFFFF', cursor: 'pointer',
                  }}
                >
                  <input type="radio" name="destination" checked={selectedId === d._id} onChange={() => setSelectedId(d._id)} />
                  <div>
                    <strong style={{ fontSize: '0.875rem', display: 'block' }}>{d.name}</strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      {d.location?.municipality} · {d.category} · {d.publicationStatus}
                    </span>
                  </div>
                </label>
              ))
            )}
          </div>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', backgroundColor: '#F8FAFC', borderTop: '1px solid var(--card-border)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAssign}
            disabled={submitting || !selectedId}
            style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting || !selectedId ? 'not-allowed' : 'pointer', opacity: submitting || !selectedId ? 0.6 : 1 }}
          >
            {submitting ? 'Assigning...' : 'Assign Destination'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
