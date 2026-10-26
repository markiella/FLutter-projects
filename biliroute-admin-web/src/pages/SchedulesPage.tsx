import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, Search, RefreshCw, Edit2, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { scheduleAdminApi } from '../api/scheduleAdmin.api';
import { providerAdminApi } from '../api/providerAdmin.api';
import { routeAdminApi } from '../api/routeAdmin.api';
import { ScheduleFormModal } from '../components/schedules/ScheduleFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { TransportSchedule, TransportProvider, Route } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

export const SchedulesPage: React.FC = () => {
  const [schedules, setSchedules] = useState<TransportSchedule[]>([]);
  const [providers, setProviders] = useState<TransportProvider[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProvider, setSelectedProvider] = useState<string>('all');
  const [selectedRoute, setSelectedRoute] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingSchedule, setEditingSchedule] = useState<TransportSchedule | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchSchedulesAndReferences = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [schedsData, provsData, routesData] = await Promise.all([
        scheduleAdminApi.getSchedules(),
        providerAdminApi.getAllProvidersAdmin().catch(() => []),
        routeAdminApi.getRoutes().catch(() => []),
      ]);
      setSchedules(schedsData);
      setProviders(provsData);
      setRoutes(routesData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch transport schedules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedulesAndReferences();
  }, [fetchSchedulesAndReferences]);

  const filteredSchedules = useMemo(() => {
    return schedules.filter((s) => {
      const pObj = typeof s.providerId === 'object' && s.providerId !== null ? s.providerId : null;
      const rObj = typeof s.routeId === 'object' && s.routeId !== null ? s.routeId : null;

      const pIdStr = pObj ? pObj._id : (s.providerId as string);
      const rIdStr = rObj ? rObj._id : (s.routeId as string);

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const provName = pObj?.name?.toLowerCase() || '';
        const routeLabel = rObj?.label?.toLowerCase() || '';
        const mode = s.transportMode?.toLowerCase() || '';
        if (!provName.includes(q) && !routeLabel.includes(q) && !mode.includes(q)) return false;
      }

      if (selectedProvider !== 'all' && pIdStr !== selectedProvider) return false;
      if (selectedRoute !== 'all' && rIdStr !== selectedRoute) return false;

      return true;
    });
  }, [schedules, searchQuery, selectedProvider, selectedRoute]);

  useEffect(() => setPage(1), [searchQuery, selectedProvider, selectedRoute]);

  const pageItems = useMemo(
    () => filteredSchedules.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredSchedules, page],
  );

  const handleOpenAddModal = () => {
    setEditingSchedule(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (s: TransportSchedule) => {
    setEditingSchedule(s);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: Partial<TransportSchedule>) => {
    if (editingSchedule) {
      await scheduleAdminApi.updateSchedule(editingSchedule._id, data);
    } else {
      await scheduleAdminApi.createSchedule(data);
    }
    await fetchSchedulesAndReferences();
  };

  const handleToggleAvailability = async (s: TransportSchedule) => {
    const nextState = !s.isAvailable;
    try {
      setActionLoadingId(s._id);
      await scheduleAdminApi.updateSchedule(s._id, { isAvailable: nextState });
      await fetchSchedulesAndReferences();
    } catch (err: unknown) {
      await alertDialog({ title: 'Update Failed', message: err instanceof Error ? err.message : 'Failed to update schedule availability.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirm({ title: 'Delete Schedule', message: 'PERMANENTLY delete this transport schedule entry?', danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await scheduleAdminApi.deleteSchedule(id);
      await fetchSchedulesAndReferences();
    } catch (err: unknown) {
      await alertDialog({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Failed to delete schedule.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      {/* Header Title & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Transport Schedules & Availability
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Manage boat departure timetables, multicab frequency, and weather availability.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchSchedulesAndReferences}
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#FFFFFF',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              padding: '0.625rem 1rem',
              fontSize: '0.875rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleOpenAddModal}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: 'var(--royal-blue)',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '0.625rem 1.25rem',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 4px 6px -1px rgba(20, 88, 212, 0.25)',
            }}
          >
            <Plus size={18} />
            Add Schedule
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Selectors */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '240px', position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search schedule by provider, route label, or mode..."
            style={{
              width: '100%',
              padding: '0.625rem 1rem 0.625rem 2.5rem',
              borderRadius: '8px',
              border: '1px solid var(--card-border)',
              fontSize: '0.875rem',
              backgroundColor: '#FFFFFF',
            }}
          />
        </div>

        <select
          value={selectedProvider}
          onChange={(e) => setSelectedProvider(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Providers</option>
          {providers.map((p) => (
            <option key={p._id} value={p._id}>{p.name}</option>
          ))}
        </select>

        <select
          value={selectedRoute}
          onChange={(e) => setSelectedRoute(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Routes</option>
          {routes.map((r) => (
            <option key={r._id} value={r._id}>{r.label}</option>
          ))}
        </select>
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Transport Provider</th>
              <th>Route & Leg</th>
              <th>Mode</th>
              <th>Departure Times (24h)</th>
              <th>Operating Days</th>
              <th>Availability</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && schedules.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading transport schedules...
                </td>
              </tr>
            ) : filteredSchedules.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No transport schedules match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((s) => {
                const provObj = typeof s.providerId === 'object' && s.providerId !== null ? s.providerId : null;
                const routeObj = typeof s.routeId === 'object' && s.routeId !== null ? s.routeId : null;
                const isActionLoading = actionLoadingId === s._id;

                return (
                  <tr key={s._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>
                        {provObj ? provObj.name : 'Provider Record'}
                      </strong>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                        {routeObj ? routeObj.label : 'Route Record'}
                      </div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Leg Sequence #{s.routeStepSequence} ({s.estimatedDurationMinutes} mins)
                      </span>
                    </td>
                    <td>
                      <span className="badge badge-info">{s.transportMode}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                        {s.departureTimes?.map((t) => (
                          <code key={t} style={{ fontSize: '0.75rem', backgroundColor: '#EFF6FF', color: '#1E40AF', padding: '0.15rem 0.4rem', borderRadius: '4px' }}>
                            {t}
                          </code>
                        )) || <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Continuous / On-demand</span>}
                      </div>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {s.operatingDays?.length === 7 ? 'Daily' : s.operatingDays?.map((d) => d.slice(0, 3)).join(', ')}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => handleToggleAvailability(s)}
                        disabled={isActionLoading}
                        style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}
                      >
                        {s.isAvailable ? (
                          <span className="badge badge-success"><CheckCircle2 size={12} /> Available</span>
                        ) : (
                          <span className="badge badge-danger">Unavailable</span>
                        )}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(s)}
                          disabled={isActionLoading}
                          title="Edit schedule entry"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(s._id)}
                          disabled={isActionLoading}
                          title="Delete schedule entry"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', cursor: 'pointer' }}
                        >
                          <Trash2 size={15} style={{ color: '#EF4444' }} />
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
        totalItems={filteredSchedules.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Schedule Form Modal */}
      <ScheduleFormModal
        isOpen={isModalOpen}
        schedule={editingSchedule}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </div>
  );
};
