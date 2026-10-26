import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { AlertTriangle, Plus, Search, RefreshCw, Edit2, PauseCircle, CheckCircle2, XCircle, Clock, AlertCircle } from 'lucide-react';
import { advisoryAdminApi } from '../api/advisoryAdmin.api';
import { AdvisoryFormModal } from '../components/advisories/AdvisoryFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { Advisory, AdvisorySeverity } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

export const AdvisoriesPage: React.FC = () => {
  const [advisories, setAdvisories] = useState<Advisory[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingAdvisory, setEditingAdvisory] = useState<Advisory | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchAdvisories = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await advisoryAdminApi.getAllAdvisoriesAdmin();
      setAdvisories(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch travel advisories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdvisories();
  }, [fetchAdvisories]);

  const filteredAdvisories = useMemo(() => {
    const now = new Date();

    return advisories.filter((a) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const titleMatch = a.title?.toLowerCase().includes(q);
        const msgMatch = a.message?.toLowerCase().includes(q);
        const areaMatch = a.affectedAreas?.some((ar) => ar.toLowerCase().includes(q));
        if (!titleMatch && !msgMatch && !areaMatch) return false;
      }

      if (selectedCategory !== 'all' && a.category !== selectedCategory) {
        return false;
      }

      if (selectedSeverity !== 'all' && a.severity !== selectedSeverity) {
        return false;
      }

      const isExpired = new Date(a.expiresAt) <= now;

      if (selectedStatus === 'active' && (!a.isActive || isExpired)) return false;
      if (selectedStatus === 'expired' && !isExpired) return false;
      if (selectedStatus === 'inactive' && a.isActive) return false;

      return true;
    });
  }, [advisories, searchQuery, selectedCategory, selectedSeverity, selectedStatus]);

  useEffect(() => setPage(1), [searchQuery, selectedCategory, selectedSeverity, selectedStatus]);

  const pageItems = useMemo(
    () => filteredAdvisories.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredAdvisories, page],
  );

  const handleOpenAddModal = () => {
    setEditingAdvisory(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (a: Advisory) => {
    setEditingAdvisory(a);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: Partial<Advisory>) => {
    if (editingAdvisory) {
      await advisoryAdminApi.updateAdvisory(editingAdvisory._id, data);
    } else {
      await advisoryAdminApi.createAdvisory(data);
    }
    await fetchAdvisories();
  };

  const handleDeactivate = async (id: string, title: string) => {
    const ok = await confirm({ title: 'Deactivate Advisory', message: `Deactivate travel advisory "${title}"? It will no longer impact route scoring.`, danger: true });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await advisoryAdminApi.deactivateAdvisory(id);
      await fetchAdvisories();
    } catch (err: unknown) {
      await alertDialog({ title: 'Deactivate Failed', message: err instanceof Error ? err.message : 'Failed to deactivate advisory.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const getSeverityBadge = (severity: AdvisorySeverity) => {
    if (severity === 'Critical') return <span className="badge badge-danger"><AlertTriangle size={12} /> CRITICAL</span>;
    if (severity === 'Warning') return <span className="badge badge-warning"><AlertTriangle size={12} /> Warning</span>;
    if (severity === 'Caution') return <span className="badge badge-warning" style={{ backgroundColor: '#FFFBEB', color: '#D97706' }}><Clock size={12} /> Caution</span>;
    return <span className="badge badge-info">Info</span>;
  };

  const getExpirationBadge = (a: Advisory) => {
    const isExpired = new Date(a.expiresAt) <= new Date();

    if (isExpired) {
      return <span className="badge badge-danger"><XCircle size={12} /> Expired</span>;
    }
    if (!a.isActive) {
      return <span className="badge badge-neutral">Inactive</span>;
    }
    return <span className="badge badge-success"><CheckCircle2 size={12} /> Active Bulletin</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      {/* Header Title & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Travel Advisories & Bulletins
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Issue weather, sea condition, and road hazard warnings that automatically restrict affected routes.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchAdvisories}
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
            Publish Advisory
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
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Bulletin Status:</span>
        {[
          { key: 'all', label: `All Advisories (${advisories.length})` },
          { key: 'active', label: `Active (${advisories.filter((a) => a.isActive && new Date(a.expiresAt) > new Date()).length})` },
          { key: 'expired', label: `Expired (${advisories.filter((a) => new Date(a.expiresAt) <= new Date()).length})` },
          { key: 'inactive', label: `Deactivated (${advisories.filter((a) => !a.isActive).length})` },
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
              border: selectedStatus === chip.key ? '1px solid var(--status-warning)' : '1px solid var(--card-border)',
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

      {/* Search & Category/Severity Filters */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search advisories by title, message, or affected areas..."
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
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Categories</option>
          <option value="Weather">Weather</option>
          <option value="Sea Condition">Sea Condition</option>
          <option value="Road Condition">Road Condition</option>
          <option value="Transport Disruption">Transport Disruption</option>
          <option value="Safety">Safety</option>
          <option value="General Tourism">General Tourism</option>
        </select>

        <select
          value={selectedSeverity}
          onChange={(e) => setSelectedSeverity(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Severities</option>
          <option value="Info">Info</option>
          <option value="Caution">Caution</option>
          <option value="Warning">Warning</option>
          <option value="Critical">Critical</option>
        </select>
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Advisory Title</th>
              <th>Category</th>
              <th>Severity</th>
              <th>Effective Window</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && advisories.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading travel advisories...
                </td>
              </tr>
            ) : filteredAdvisories.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No travel advisories match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((a) => {
                const isActionLoading = actionLoadingId === a._id;
                const effDateStr = a.effectiveFrom ? new Date(a.effectiveFrom).toLocaleDateString() : 'N/A';
                const expDateStr = a.expiresAt ? new Date(a.expiresAt).toLocaleDateString() : 'Indefinite';

                return (
                  <tr key={a._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{a.title}</strong>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {a.message}
                      </span>
                    </td>
                    <td>
                      <span className="badge badge-info">{a.category}</span>
                    </td>
                    <td>{getSeverityBadge(a.severity)}</td>
                    <td>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>{effDateStr} → {expDateStr}</div>
                    </td>
                    <td>{getExpirationBadge(a)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(a)}
                          disabled={isActionLoading}
                          title="Edit advisory"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>

                        {a.isActive && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(a._id, a.title)}
                            disabled={isActionLoading}
                            title="Deactivate advisory"
                            style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #F59E0B', backgroundColor: '#FFFBEB', cursor: 'pointer' }}
                          >
                            <PauseCircle size={15} style={{ color: '#D97706' }} />
                          </button>
                        )}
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
        totalItems={filteredAdvisories.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Advisory Form Modal */}
      <AdvisoryFormModal
        isOpen={isModalOpen}
        advisory={editingAdvisory}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </div>
  );
};
