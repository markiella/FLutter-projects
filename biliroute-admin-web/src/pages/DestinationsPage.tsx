import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  Edit2,
  Globe,
  Archive,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Filter,
} from 'lucide-react';
import { destinationAdminApi } from '../api/destinationAdmin.api';
import { DestinationFormModal } from '../components/destinations/DestinationFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import { CATEGORY_BY_LISTING_TYPE, ALL_CATEGORIES, LISTING_TYPES } from '../constants/destinationCategories';
import type { Destination, ListingType, PublicationStatus, VerificationStatus } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  Go: 'Where to Go',
  Eat: 'Where to Eat',
  Stay: 'Where to Stay',
};
const LISTING_TYPE_BADGE_CLASS: Record<ListingType, string> = {
  Go: 'badge-info',
  Eat: 'badge-warning',
  Stay: 'badge-success',
};

export const DestinationsPage: React.FC = () => {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedListingType, setSelectedListingType] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedVerification, setSelectedVerification] = useState<string>('all');
  const [selectedPublication, setSelectedPublication] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingDestination, setEditingDestination] = useState<Destination | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchDestinations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await destinationAdminApi.getAllDestinations();
      setDestinations(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch destinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDestinations();
  }, [fetchDestinations]);

  // Client-side Filter Calculation
  const filteredDestinations = useMemo(() => {
    return destinations.filter((dest) => {
      // Search term
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = dest.name.toLowerCase().includes(q);
        const munMatch = dest.location?.municipality?.toLowerCase().includes(q);
        const descMatch = dest.description?.toLowerCase().includes(q);
        if (!nameMatch && !munMatch && !descMatch) return false;
      }

      // Listing type
      if (selectedListingType !== 'all' && dest.listingType !== selectedListingType) {
        return false;
      }

      // Category
      if (selectedCategory !== 'all' && dest.category.toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }

      // Verification Status
      if (selectedVerification !== 'all' && dest.verificationStatus !== selectedVerification) {
        return false;
      }

      // Publication Status
      if (selectedPublication !== 'all' && dest.publicationStatus !== selectedPublication) {
        return false;
      }

      return true;
    });
  }, [destinations, searchQuery, selectedListingType, selectedCategory, selectedVerification, selectedPublication]);

  useEffect(() => setPage(1), [searchQuery, selectedListingType, selectedCategory, selectedVerification, selectedPublication]);

  const pageItems = useMemo(
    () => filteredDestinations.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredDestinations, page],
  );

  const handleOpenAddModal = () => {
    setEditingDestination(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (dest: Destination) => {
    setEditingDestination(dest);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: Partial<Destination>) => {
    if (editingDestination) {
      await destinationAdminApi.updateDestination(editingDestination._id, data);
    } else {
      await destinationAdminApi.createDestination(data);
    }
    await fetchDestinations();
  };

  const handlePublish = async (id: string, name: string) => {
    const ok = await confirm({ title: 'Publish Destination', message: `Publish destination "${name}" for mobile app users?` });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await destinationAdminApi.publishDestination(id);
      await fetchDestinations();
    } catch (err: unknown) {
      await alertDialog({ title: 'Publish Failed', message: err instanceof Error ? err.message : 'Failed to publish destination.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleArchive = async (id: string, name: string) => {
    const ok = await confirm({ title: 'Archive Destination', message: `Archive destination "${name}"? It will be unlisted from public view.`, danger: true });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await destinationAdminApi.archiveDestination(id);
      await fetchDestinations();
    } catch (err: unknown) {
      await alertDialog({ title: 'Archive Failed', message: err instanceof Error ? err.message : 'Failed to archive destination.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    const ok = await confirm({ title: 'Delete Destination', message: `PERMANENTLY delete destination "${name}"? This action cannot be undone.`, danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await destinationAdminApi.deleteDestination(id);
      await fetchDestinations();
    } catch (err: unknown) {
      await alertDialog({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Failed to delete destination.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Helper status renderers
  const getVerificationBadge = (status: VerificationStatus, isVerified: boolean) => {
    if (status === 'published' || status === 'verified' || isVerified) {
      return <span className="badge badge-success"><ShieldCheck size={13} /> Verified</span>;
    } else if (status === 'fieldSurveyed') {
      return <span className="badge badge-info"><CheckCircle2 size={13} /> Field Surveyed</span>;
    } else if (status === 'archived') {
      return <span className="badge badge-neutral">Archived</span>;
    }
    return <span className="badge badge-warning"><Clock size={13} /> Pending</span>;
  };

  const getPublicationBadge = (status: PublicationStatus) => {
    if (status === 'published') {
      return <span className="badge badge-success"><Globe size={13} /> Published</span>;
    } else if (status === 'archived') {
      return <span className="badge badge-danger">Archived</span>;
    }
    return <span className="badge badge-neutral">Draft</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      {/* Title & Header Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Destinations Management
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Manage Biliran tourist attractions, GeoJSON coordinates, fees, and publishing workflows.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchDestinations}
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
            Add Destination
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Verification Status Chips */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Filter Verification:</span>
        {[
          { key: 'all', label: `All (${destinations.length})` },
          { key: 'pending', label: `Pending (${destinations.filter((d) => d.verificationStatus === 'pending').length})` },
          { key: 'fieldSurveyed', label: `Field Surveyed (${destinations.filter((d) => d.verificationStatus === 'fieldSurveyed').length})` },
          { key: 'verified', label: `Verified (${destinations.filter((d) => d.verificationStatus === 'verified' || d.isFieldVerified).length})` },
          { key: 'published', label: `Published (${destinations.filter((d) => d.verificationStatus === 'published').length})` },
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
              border: selectedVerification === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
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

      {/* Search & Secondary Filters */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search destinations by name, municipality, or description..."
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Filter size={16} style={{ color: 'var(--text-secondary)' }} />
          <select
            value={selectedListingType}
            onChange={(e) => { setSelectedListingType(e.target.value); setSelectedCategory('all'); }}
            style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
          >
            <option value="all">All Listing Types</option>
            {LISTING_TYPES.map((lt) => (
              <option key={lt} value={lt}>{LISTING_TYPE_LABELS[lt]}</option>
            ))}
          </select>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
          >
            <option value="all">All Categories</option>
            {(selectedListingType === 'all' ? ALL_CATEGORIES : CATEGORY_BY_LISTING_TYPE[selectedListingType as ListingType]).map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            value={selectedPublication}
            onChange={(e) => setSelectedPublication(e.target.value)}
            style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
          >
            <option value="all">All Publication States</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Destination Name</th>
              <th>Listing Type</th>
              <th>Category</th>
              <th>Location</th>
              <th>GeoJSON Coordinates [lng, lat]</th>
              <th>Verification</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && destinations.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading BiliRoute destinations...
                </td>
              </tr>
            ) : filteredDestinations.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No destinations match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((dest) => {
                const lng = dest.geoJson?.coordinates?.[0] ?? 'N/A';
                const lat = dest.geoJson?.coordinates?.[1] ?? 'N/A';
                const isActionLoading = actionLoadingId === dest._id;

                return (
                  <tr key={dest._id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{dest.name}</span>
                        {dest.isFieldVerified && (
                          <span title="Field Verified via Primary Survey" style={{ color: 'var(--status-success)', display: 'flex' }}>
                            <ShieldCheck size={16} />
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>/{dest.slug}</span>
                    </td>
                    <td>
                      <span className={`badge ${LISTING_TYPE_BADGE_CLASS[dest.listingType || 'Go']}`}>{LISTING_TYPE_LABELS[dest.listingType || 'Go']}</span>
                    </td>
                    <td>
                      <span className="badge badge-info">{dest.category}</span>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem' }}>{dest.location?.municipality}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{dest.location?.barangay || dest.location?.province}</div>
                    </td>
                    <td>
                      <code style={{ fontSize: '0.75rem', color: '#1E40AF', backgroundColor: '#EFF6FF', padding: '0.2rem 0.4rem', borderRadius: '4px' }}>
                        [{lng}, {lat}]
                      </code>
                    </td>
                    <td>{getVerificationBadge(dest.verificationStatus, dest.isFieldVerified)}</td>
                    <td>{getPublicationBadge(dest.publicationStatus)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(dest)}
                          disabled={isActionLoading}
                          title="Edit destination details"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>

                        {dest.publicationStatus !== 'published' && (
                          <button
                            type="button"
                            onClick={() => handlePublish(dest._id, dest.name)}
                            disabled={isActionLoading}
                            title="Publish destination to Mobile App"
                            style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #10B981', backgroundColor: '#ECFDF5', cursor: 'pointer' }}
                          >
                            <Globe size={15} style={{ color: '#10B981' }} />
                          </button>
                        )}

                        {dest.publicationStatus !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => handleArchive(dest._id, dest.name)}
                            disabled={isActionLoading}
                            title="Archive destination"
                            style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                          >
                            <Archive size={15} style={{ color: '#F59E0B' }} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDelete(dest._id, dest.name)}
                          disabled={isActionLoading}
                          title="Delete destination"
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
        totalItems={filteredDestinations.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Destination Add/Edit Modal */}
      <DestinationFormModal
        isOpen={isModalOpen}
        destination={editingDestination}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
        allDestinations={destinations}
      />
    </div>
  );
};
