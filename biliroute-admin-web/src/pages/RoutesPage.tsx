import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, Search, RefreshCw, Edit2, PauseCircle, Trash2, CheckCircle2, AlertTriangle, ShieldCheck, AlertCircle } from 'lucide-react';
import { routeAdminApi } from '../api/routeAdmin.api';
import { destinationAdminApi } from '../api/destinationAdmin.api';
import { RouteFormModal } from '../components/routes/RouteFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { Route, Destination, SafetyStatus } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

export const RoutesPage: React.FC = () => {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDestination, setSelectedDestination] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchRoutesAndDestinations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [routesData, destsData] = await Promise.all([
        routeAdminApi.getRoutes(),
        destinationAdminApi.getAllDestinations().catch(() => []),
      ]);
      setRoutes(routesData);
      setDestinations(destsData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch routes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRoutesAndDestinations();
  }, [fetchRoutesAndDestinations]);

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const labelMatch = r.label?.toLowerCase().includes(q);
        const originMatch = r.originName?.toLowerCase().includes(q);
        const destMatch = r.destinationName?.toLowerCase().includes(q);
        const idMatch = r.routeId?.toLowerCase().includes(q);
        if (!labelMatch && !originMatch && !destMatch && !idMatch) return false;
      }

      if (selectedDestination !== 'all') {
        const destIdStr = typeof r.destinationId === 'object' && r.destinationId !== null ? r.destinationId._id : r.destinationId;
        if (destIdStr !== selectedDestination) return false;
      }

      if (selectedStatus === 'active' && !r.isActive) return false;
      if (selectedStatus === 'inactive' && r.isActive) return false;

      return true;
    });
  }, [routes, searchQuery, selectedDestination, selectedStatus]);

  useEffect(() => setPage(1), [searchQuery, selectedDestination, selectedStatus]);

  const pageItems = useMemo(
    () => filteredRoutes.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredRoutes, page],
  );

  const handleOpenAddModal = () => {
    setEditingRoute(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (r: Route) => {
    setEditingRoute(r);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: Partial<Route>) => {
    if (editingRoute) {
      await routeAdminApi.updateRoute(editingRoute._id, data);
    } else {
      await routeAdminApi.createRoute(data);
    }
    await fetchRoutesAndDestinations();
  };

  const handleDeactivate = async (id: string, label: string) => {
    const ok = await confirm({ title: 'Deactivate Route', message: `Deactivate route "${label}"? It will be hidden from tourist recommendations.`, danger: true });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await routeAdminApi.deactivateRoute(id);
      await fetchRoutesAndDestinations();
    } catch (err: unknown) {
      await alertDialog({ title: 'Deactivate Failed', message: err instanceof Error ? err.message : 'Failed to deactivate route.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (id: string, label: string) => {
    const ok = await confirm({ title: 'Delete Route', message: `PERMANENTLY delete route "${label}"? This action cannot be undone.`, danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await routeAdminApi.deleteRoute(id);
      await fetchRoutesAndDestinations();
    } catch (err: unknown) {
      await alertDialog({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Failed to delete route.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const formatDuration = (mins: number) => {
    if (mins < 60) return `${mins} mins`;
    const hrs = Math.floor(mins / 60);
    const remainder = mins % 60;
    return remainder > 0 ? `${hrs}h ${remainder}m` : `${hrs} hrs`;
  };

  const getSafetyBadge = (status: SafetyStatus) => {
    if (status === 'safe') return <span className="badge badge-success"><ShieldCheck size={12} /> Safe</span>;
    if (status === 'caution') return <span className="badge badge-warning"><AlertTriangle size={12} /> Caution</span>;
    return <span className="badge badge-danger">Hazard</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      {/* Header Title & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Routes Management & Step Sequences
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Manage multi-modal transit routes feeding the BiliRoute recommendation engine.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchRoutesAndDestinations}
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
            Add Multi-Step Route
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Status Chips */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Status Filter:</span>
        {[
          { key: 'all', label: `All Routes (${routes.length})` },
          { key: 'active', label: `Active (${routes.filter((r) => r.isActive).length})` },
          { key: 'inactive', label: `Inactive (${routes.filter((r) => !r.isActive).length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedStatus(chip.key)}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '9999px',
              fontSize: '0.75rem',
              fontWeight: 600,
              border: selectedStatus === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: selectedStatus === chip.key ? 'var(--navy-blue)' : '#FFFFFF',
              color: selectedStatus === chip.key ? '#FFFFFF' : 'var(--text-primary)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Search & Destination Filter */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search routes by label, origin, or destination..."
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
          value={selectedDestination}
          onChange={(e) => setSelectedDestination(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Destinations</option>
          {destinations.map((d) => (
            <option key={d._id} value={d._id}>{d.name}</option>
          ))}
        </select>
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Route Identifier & Label</th>
              <th>Origin → Destination</th>
              <th>Steps Summary</th>
              <th>Total Fare</th>
              <th>Duration</th>
              <th>Safety</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && routes.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading BiliRoute transport routes...
                </td>
              </tr>
            ) : filteredRoutes.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No routes match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((r) => {
                const isActionLoading = actionLoadingId === r._id;
                const stepsSummary = r.steps?.map((s) => `${s.fromName} → ${s.toName} (${s.transportMode})`).join('  |  ');

                return (
                  <tr key={r._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{r.label}</strong>
                      <code style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{r.routeId}</code>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{r.originName} → {r.destinationName}</div>
                      <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>{r.routeType}</span>
                    </td>
                    <td style={{ maxWidth: '280px' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {stepsSummary || 'No steps'}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--status-success)', fontSize: '0.9rem' }}>
                        ₱{r.totalFarePHP}
                      </div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {r.numberOfTransfers} {r.numberOfTransfers === 1 ? 'transfer' : 'transfers'}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{formatDuration(r.totalDurationMinutes)}</span>
                    </td>
                    <td>{getSafetyBadge(r.safetyStatus)}</td>
                    <td>
                      {r.isActive ? (
                        <span className="badge badge-success"><CheckCircle2 size={12} /> Active</span>
                      ) : (
                        <span className="badge badge-neutral">Inactive</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(r)}
                          disabled={isActionLoading}
                          title="Edit multi-step route"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>

                        {r.isActive && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(r._id, r.label)}
                            disabled={isActionLoading}
                            title="Deactivate route"
                            style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #F59E0B', backgroundColor: '#FFFBEB', cursor: 'pointer' }}
                          >
                            <PauseCircle size={15} style={{ color: '#D97706' }} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDelete(r._id, r.label)}
                          disabled={isActionLoading}
                          title="Delete route"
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
        totalItems={filteredRoutes.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Route Builder Modal */}
      <RouteFormModal
        isOpen={isModalOpen}
        route={editingRoute}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </div>
  );
};
