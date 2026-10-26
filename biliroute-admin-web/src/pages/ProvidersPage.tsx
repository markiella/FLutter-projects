import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, Search, RefreshCw, Edit2, ShieldCheck, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { providerAdminApi } from '../api/providerAdmin.api';
import { ProviderFormModal } from '../components/providers/ProviderFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { TransportProvider, ProviderVerificationStatus } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

export const ProvidersPage: React.FC = () => {
  const [providers, setProviders] = useState<TransportProvider[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedVerification, setSelectedVerification] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingProvider, setEditingProvider] = useState<TransportProvider | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchProviders = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await providerAdminApi.getAllProvidersAdmin();
      setProviders(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch transport providers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProviders();
  }, [fetchProviders]);

  const filteredProviders = useMemo(() => {
    return providers.filter((p) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = p.name?.toLowerCase().includes(q);
        const contactMatch = p.contactNumber?.toLowerCase().includes(q);
        const areaMatch = p.serviceArea?.some((sa) => sa.toLowerCase().includes(q));
        if (!nameMatch && !contactMatch && !areaMatch) return false;
      }

      if (selectedType !== 'all' && p.type !== selectedType) {
        return false;
      }

      if (selectedVerification !== 'all' && p.verificationStatus !== selectedVerification) {
        return false;
      }

      return true;
    });
  }, [providers, searchQuery, selectedType, selectedVerification]);

  useEffect(() => setPage(1), [searchQuery, selectedType, selectedVerification]);

  const pageItems = useMemo(
    () => filteredProviders.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredProviders, page],
  );

  const handleOpenAddModal = () => {
    setEditingProvider(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: TransportProvider) => {
    setEditingProvider(p);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: Partial<TransportProvider>) => {
    if (editingProvider) {
      await providerAdminApi.updateProvider(editingProvider._id, data);
    } else {
      await providerAdminApi.createProvider(data);
    }
    await fetchProviders();
  };

  const handleVerify = async (id: string, name: string) => {
    const ok = await confirm({ title: 'Verify Operator', message: `Verify operator "${name}"? Only verified operators appear in public tourist route results.` });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await providerAdminApi.verifyProvider(id);
      await fetchProviders();
    } catch (err: unknown) {
      await alertDialog({ title: 'Verify Failed', message: err instanceof Error ? err.message : 'Failed to verify provider.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const getVerificationBadge = (status: ProviderVerificationStatus) => {
    if (status === 'verified') return <span className="badge badge-success"><ShieldCheck size={12} /> Verified</span>;
    if (status === 'pending') return <span className="badge badge-warning"><Clock size={12} /> Pending</span>;
    return <span className="badge badge-neutral">Unverified</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      {/* Title & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Transport Providers Management
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Manage official boat charter associations, multicab co-ops, and Habal-Habal operators.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchProviders}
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
            Add Provider
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Verification Filter Chips */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Verification Filter:</span>
        {[
          { key: 'all', label: `All (${providers.length})` },
          { key: 'verified', label: `Verified (${providers.filter((p) => p.verificationStatus === 'verified').length})` },
          { key: 'pending', label: `Pending (${providers.filter((p) => p.verificationStatus === 'pending').length})` },
          { key: 'unverified', label: `Unverified (${providers.filter((p) => p.verificationStatus === 'unverified').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedVerification(chip.key)}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '9999px',
              fontSize: '0.75rem',
              fontWeight: 600,
              border: selectedVerification === chip.key ? '1px solid var(--status-success)' : '1px solid var(--card-border)',
              backgroundColor: selectedVerification === chip.key ? 'var(--navy-blue)' : '#FFFFFF',
              color: selectedVerification === chip.key ? '#FFFFFF' : 'var(--text-primary)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Search & Type Filter */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search provider by name, contact, or service area..."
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
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Provider Types</option>
          <option value="Habal-habal">Habal-habal</option>
          <option value="Multicab">Multicab</option>
          <option value="Van">Van</option>
          <option value="Boat">Boat</option>
          <option value="Ferry">Ferry</option>
          <option value="Tour Guide">Tour Guide</option>
          <option value="Jeepney">Jeepney</option>
          <option value="Tricycle">Tricycle</option>
          <option value="Bus">Bus</option>
        </select>
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Provider Name</th>
              <th>Type</th>
              <th>Contact Number</th>
              <th>Service Area</th>
              <th>Verification</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && providers.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading transport providers...
                </td>
              </tr>
            ) : filteredProviders.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No transport providers match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((p) => {
                const isActionLoading = actionLoadingId === p._id;

                return (
                  <tr key={p._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{p.name}</strong>
                    </td>
                    <td>
                      <span className="badge badge-info">{p.type}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.85rem' }}>{p.contactNumber || 'No contact specified'}</span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                        {p.serviceArea?.map((sa) => (
                          <span key={sa} className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>{sa}</span>
                        )) || 'All Biliran'}
                      </div>
                    </td>
                    <td>{getVerificationBadge(p.verificationStatus)}</td>
                    <td>
                      {p.isActive ? (
                        <span className="badge badge-success"><CheckCircle2 size={12} /> Active</span>
                      ) : (
                        <span className="badge badge-neutral">Inactive</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(p)}
                          disabled={isActionLoading}
                          title="Edit provider details"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>

                        {p.verificationStatus !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => handleVerify(p._id, p.name)}
                            disabled={isActionLoading}
                            title="Verify transport operator"
                            style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #10B981', backgroundColor: '#ECFDF5', cursor: 'pointer' }}
                          >
                            <ShieldCheck size={15} style={{ color: '#10B981' }} />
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
        totalItems={filteredProviders.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Provider Form Modal */}
      <ProviderFormModal
        isOpen={isModalOpen}
        provider={editingProvider}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </div>
  );
};
