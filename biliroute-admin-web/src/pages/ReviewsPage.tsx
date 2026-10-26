import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Star, Search, RefreshCw, EyeOff, Eye, Flag, AlertCircle } from 'lucide-react';
import { reviewAdminApi } from '../api/reviewAdmin.api';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { Destination, Review, ReviewStatus, User } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

function userName(u: Review['userId']): string {
  if (!u) return 'Unknown';
  return typeof u === 'string' ? u : (u as User).fullName;
}

function destName(d: Review['destinationId']): string {
  if (!d) return 'Unknown destination';
  return typeof d === 'string' ? d : (d as Destination).name;
}

export const ReviewsPage: React.FC = () => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<'all' | ReviewStatus>('all');
  const [page, setPage] = useState(1);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchReviews = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await reviewAdminApi.getAllReviewsAdmin();
      setReviews(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch reviews.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const commentMatch = r.comment?.toLowerCase().includes(q);
        const nameMatch = userName(r.userId).toLowerCase().includes(q);
        const destMatch = destName(r.destinationId).toLowerCase().includes(q);
        if (!commentMatch && !nameMatch && !destMatch) return false;
      }
      if (selectedStatus !== 'all' && r.status !== selectedStatus) return false;
      return true;
    });
  }, [reviews, searchQuery, selectedStatus]);

  useEffect(() => setPage(1), [searchQuery, selectedStatus]);

  const pageItems = useMemo(
    () => filteredReviews.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredReviews, page],
  );

  const handleHide = async (id: string) => {
    const ok = await confirm({ title: 'Hide Review', message: 'Hide this review from the public? It will no longer appear on the tourist app.', danger: true });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await reviewAdminApi.hideReview(id);
      await fetchReviews();
    } catch (err: unknown) {
      await alertDialog({ title: 'Hide Failed', message: err instanceof Error ? err.message : 'Failed to hide review.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUnhide = async (id: string) => {
    try {
      setActionLoadingId(id);
      await reviewAdminApi.unhideReview(id);
      await fetchReviews();
    } catch (err: unknown) {
      await alertDialog({ title: 'Restore Failed', message: err instanceof Error ? err.message : 'Failed to restore review.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const getStatusBadge = (status: ReviewStatus) => {
    if (status === 'reported') return <span className="badge badge-warning"><Flag size={12} /> Reported</span>;
    if (status === 'hidden') return <span className="badge badge-neutral"><EyeOff size={12} /> Hidden</span>;
    return <span className="badge badge-success"><Eye size={12} /> Visible</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Tourist Reviews
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Moderate ratings and comments left by tourists on destinations.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchReviews}
          disabled={loading}
          style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px',
            padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer',
          }}
        >
          <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          Refresh
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Status:</span>
        {[
          { key: 'all' as const, label: `All (${reviews.length})` },
          { key: 'reported' as const, label: `Reported (${reviews.filter((r) => r.status === 'reported').length})` },
          { key: 'visible' as const, label: `Visible (${reviews.filter((r) => r.status === 'visible').length})` },
          { key: 'hidden' as const, label: `Hidden (${reviews.filter((r) => r.status === 'hidden').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedStatus(chip.key)}
            style={{
              padding: '0.35rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600,
              border: selectedStatus === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: selectedStatus === chip.key ? 'var(--navy-blue)' : '#FFFFFF',
              color: selectedStatus === chip.key ? '#FFFFFF' : 'var(--text-primary)',
              cursor: 'pointer', transition: 'all 0.15s ease',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div style={{ position: 'relative', maxWidth: '420px' }}>
        <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by reviewer, destination, or comment..."
          style={{ width: '100%', padding: '0.625rem 1rem 0.625rem 2.5rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        />
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Reviewer</th>
              <th>Destination</th>
              <th>Rating</th>
              <th>Comment</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && reviews.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading reviews...
                </td>
              </tr>
            ) : filteredReviews.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No reviews match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((r) => {
                const isActionLoading = actionLoadingId === r._id;
                return (
                  <tr key={r._id}>
                    <td style={{ fontSize: '0.85rem', fontWeight: 600 }}>{userName(r.userId)}</td>
                    <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{destName(r.destinationId)}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.15rem' }}>
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            size={13}
                            fill={i < r.rating ? 'var(--status-warning)' : 'none'}
                            color="var(--status-warning)"
                          />
                        ))}
                      </div>
                    </td>
                    <td style={{ maxWidth: '280px' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-primary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {r.comment || <em style={{ color: 'var(--text-muted)' }}>No comment</em>}
                      </span>
                    </td>
                    <td>{getStatusBadge(r.status)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {r.status === 'hidden' ? (
                        <button
                          type="button"
                          onClick={() => handleUnhide(r._id)}
                          disabled={isActionLoading}
                          title="Restore review"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Eye size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleHide(r._id)}
                          disabled={isActionLoading}
                          title="Hide review"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', cursor: 'pointer' }}
                        >
                          <EyeOff size={15} style={{ color: 'var(--status-danger)' }} />
                        </button>
                      )}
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
        totalItems={filteredReviews.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />
    </div>
  );
};
