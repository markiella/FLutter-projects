import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, RefreshCw, Edit2, Power, AlertCircle, MapPinned, MapPinOff } from 'lucide-react';
import { startingPointAdminApi } from '../api/startingPointAdmin.api';
import { StartingPointFormModal } from '../components/startingPoints/StartingPointFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { StartingPoint, StartingPointType } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

const TYPES: StartingPointType[] = ['Main Terminal', 'Sub Terminal', 'Waiting Shed', 'Port'];

const TYPE_BADGE_CLASS: Record<StartingPointType, string> = {
  'Main Terminal': 'badge-info',
  'Sub Terminal': 'badge-success',
  'Waiting Shed': 'badge-warning',
  Port: 'badge-neutral',
};

export const StartingPointsPage: React.FC = () => {
  const [points, setPoints] = useState<StartingPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingPoint, setEditingPoint] = useState<StartingPoint | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchPoints = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await startingPointAdminApi.getAllStartingPointsAdmin();
      setPoints(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch starting points.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPoints();
  }, [fetchPoints]);

  const handleOpenAddModal = () => {
    setEditingPoint(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: StartingPoint) => {
    setEditingPoint(p);
    setIsModalOpen(true);
  };

  const filteredPoints = useMemo(
    () => (selectedType === 'all' ? points : points.filter((p) => p.type === selectedType)),
    [points, selectedType],
  );

  useEffect(() => setPage(1), [selectedType]);

  const pageItems = useMemo(
    () => filteredPoints.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredPoints, page],
  );

  const handleFormSubmit = async (data: { name: string; municipality: string; type: StartingPointType | null; description: string; geoJson: { type: 'Point'; coordinates: [number, number] } | null }) => {
    if (editingPoint) {
      await startingPointAdminApi.updateStartingPoint(editingPoint._id, data);
    } else {
      await startingPointAdminApi.createStartingPoint(data);
    }
    await fetchPoints();
  };

  const handleToggle = async (p: StartingPoint) => {
    const action = p.status === 'active' ? 'deactivate' : 'reactivate';
    const ok = await confirm({
      title: action === 'deactivate' ? 'Deactivate Starting Point' : 'Reactivate Starting Point',
      message: `${action === 'deactivate' ? 'Deactivate' : 'Reactivate'} the "${p.municipality}" starting point? ${action === 'deactivate' ? 'Tourists will no longer be GPS-matched to it.' : ''}`,
      danger: action === 'deactivate',
    });
    if (!ok) return;
    try {
      setActionLoadingId(p._id);
      await startingPointAdminApi.toggleStartingPoint(p._id);
      await fetchPoints();
    } catch (err: unknown) {
      await alertDialog({ title: 'Update Failed', message: err instanceof Error ? err.message : 'Failed to update starting point.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const missingCoords = points.filter((p) => !p.geoJson).length;

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Starting Points
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Terminals, ports, and waiting sheds tourists GPS-snap to. A municipality can have several
            (e.g. a Main Terminal and a Port both in Naval).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button" onClick={fetchPoints} disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}
          >
            <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>
          <button
            type="button" onClick={handleOpenAddModal}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', border: 'none', borderRadius: '8px', padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', boxShadow: '0 4px 6px -1px rgba(20, 88, 212, 0.25)' }}
          >
            <Plus size={18} />
            Add Starting Point
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {!loading && missingCoords > 0 && (
        <div style={{ padding: '0.875rem 1rem', backgroundColor: 'var(--status-warning-bg)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#92400E', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
          <MapPinOff size={18} />
          <span>{missingCoords} starting point{missingCoords === 1 ? '' : 's'} have no coordinate yet and can't be GPS-matched until one is added.</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Type:</span>
        {[{ key: 'all', label: `All (${points.length})` }, ...TYPES.map((t) => ({ key: t, label: `${t} (${points.filter((p) => p.type === t).length})` }))].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedType(chip.key)}
            style={{
              padding: '0.35rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600,
              border: selectedType === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: selectedType === chip.key ? 'var(--navy-blue)' : '#FFFFFF',
              color: selectedType === chip.key ? '#FFFFFF' : 'var(--text-primary)',
              cursor: 'pointer', transition: 'all 0.15s ease',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Municipality</th>
              <th>Name (Route origin match)</th>
              <th>Type</th>
              <th>Coordinates</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && pageItems.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading starting points...</td></tr>
            ) : pageItems.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No starting points match this filter.</td></tr>
            ) : (
              pageItems.map((p) => {
                const isActionLoading = actionLoadingId === p._id;
                return (
                  <tr key={p._id}>
                    <td><strong style={{ color: 'var(--text-primary)' }}>{p.municipality}</strong></td>
                    <td><code style={{ fontSize: '0.82rem' }}>{p.name}</code></td>
                    <td>
                      {p.type ? (
                        <span className={`badge ${TYPE_BADGE_CLASS[p.type]}`}>{p.type}</span>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>— not set —</span>
                      )}
                    </td>
                    <td>
                      {p.geoJson ? (
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          {p.geoJson.coordinates[1].toFixed(6)}, {p.geoJson.coordinates[0].toFixed(6)}
                        </span>
                      ) : (
                        <span className="badge badge-warning"><MapPinOff size={12} /> Not set</span>
                      )}
                    </td>
                    <td>
                      {p.status === 'active' ? (
                        <span className="badge badge-success"><MapPinned size={12} /> Active</span>
                      ) : (
                        <span className="badge badge-neutral">Inactive</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button" onClick={() => handleOpenEditModal(p)} disabled={isActionLoading}
                          title="Edit starting point"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>
                        <button
                          type="button" onClick={() => handleToggle(p)} disabled={isActionLoading}
                          title={p.status === 'active' ? 'Deactivate' : 'Reactivate'}
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: p.status === 'active' ? '1px solid #FCA5A5' : '1px solid #10B981', backgroundColor: p.status === 'active' ? '#FEF2F2' : '#ECFDF5', cursor: 'pointer' }}
                        >
                          <Power size={15} style={{ color: p.status === 'active' ? '#EF4444' : '#10B981' }} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={page}
        totalItems={filteredPoints.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      <StartingPointFormModal
        isOpen={isModalOpen}
        point={editingPoint}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </div>
  );
};
