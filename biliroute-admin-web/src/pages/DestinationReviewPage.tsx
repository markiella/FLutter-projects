import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Search, CheckCircle2, XCircle, Clock, Eye, AlertCircle, PlusCircle, Pencil } from 'lucide-react';
import { destinationSubmissionApi } from '../api/destinationSubmission.api';
import { SubmissionReviewModal } from '../components/destinationReview/SubmissionReviewModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { Destination, DestinationSubmission, DestinationSubmissionStatus, User } from '../types';

function destinationLabel(d: DestinationSubmission['destinationId']): string {
  if (!d) return '—';
  if (typeof d === 'string') return d;
  return (d as Destination).name;
}

function submitterLabel(s: DestinationSubmission['submittedBy']): string {
  if (!s) return 'Deleted User';
  if (typeof s === 'string') return s;
  return (s as User).fullName;
}

export const DestinationReviewPage: React.FC = () => {
  const [submissions, setSubmissions] = useState<DestinationSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<'all' | DestinationSubmissionStatus>('all');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<DestinationSubmission | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null); // row whose detail is loading
  const [openError, setOpenError] = useState<string | null>(null);

  const fetchSubmissions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await destinationSubmissionApi.getSubmissions();
      setSubmissions(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch destination submissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubmissions();
  }, [fetchSubmissions]);

  const filtered = useMemo(() => {
    return submissions.filter((s) => {
      if (selectedStatus !== 'all' && s.status !== selectedStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const destMatch = destinationLabel(s.destinationId).toLowerCase().includes(q);
        const submitterMatch = submitterLabel(s.submittedBy).toLowerCase().includes(q);
        const nameMatch = (s.proposedData.name ?? '').toLowerCase().includes(q);
        if (!destMatch && !submitterMatch && !nameMatch) return false;
      }
      return true;
    });
  }, [submissions, searchQuery, selectedStatus]);

  useEffect(() => setPage(1), [searchQuery, selectedStatus]);

  const pageItems = useMemo(
    () => filtered.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filtered, page],
  );

  // The list payload only carries a slim destination (_id, slug, name, status),
  // so a diff built from it would show every "current" value as missing. Fetch
  // the full submission (with the complete current destination) before opening.
  const handleOpenReview = useCallback(async (submission: Pick<DestinationSubmission, '_id'>) => {
    try {
      setOpeningId(submission._id);
      setOpenError(null);
      const detail = await destinationSubmissionApi.getSubmissionById(submission._id);
      setSelected(detail);
      setIsModalOpen(true);
    } catch (err: unknown) {
      setOpenError(err instanceof Error ? err.message : 'Failed to load the submission details.');
    } finally {
      setOpeningId(null);
    }
  }, []);

  // Deep link from a notification: /destination-review?submission=<id> opens that submission's review modal.
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkId = searchParams.get('submission');
  useEffect(() => {
    if (!deepLinkId) return;
    setSearchParams({}, { replace: true }); // consume it so a refresh does not re-open the modal
    void handleOpenReview({ _id: deepLinkId });
  }, [deepLinkId, handleOpenReview, setSearchParams]);

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelected(null); // also remounts the modal (keyed below), resetting its notes/error state
  };

  const handleApprove = async (id: string, reviewNotes: string) => {
    await destinationSubmissionApi.approveSubmission(id, reviewNotes);
    await fetchSubmissions();
  };

  const handleReject = async (id: string, reviewNotes: string) => {
    await destinationSubmissionApi.rejectSubmission(id, reviewNotes);
    await fetchSubmissions();
  };

  const getStatusBadge = (status: DestinationSubmissionStatus) => {
    if (status === 'approved') return <span className="badge badge-success"><CheckCircle2 size={13} /> Approved</span>;
    if (status === 'rejected') return <span className="badge badge-danger"><XCircle size={13} /> Rejected</span>;
    return <span className="badge badge-warning"><Clock size={13} /> Pending Review</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Destination Change Review
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Review destination edits and new-destination proposals submitted by stakeholders before they go
            public.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchSubmissions}
          disabled={loading}
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}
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

      {openError && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{openError}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Filter Status:</span>
        {[
          { key: 'all', label: `All (${submissions.length})` },
          { key: 'pending', label: `Pending (${submissions.filter((s) => s.status === 'pending').length})` },
          { key: 'approved', label: `Approved (${submissions.filter((s) => s.status === 'approved').length})` },
          { key: 'rejected', label: `Rejected (${submissions.filter((s) => s.status === 'rejected').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedStatus(chip.key as typeof selectedStatus)}
            style={{
              padding: '0.35rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600,
              border: selectedStatus === chip.key ? '1px solid #8B5CF6' : '1px solid var(--card-border)',
              backgroundColor: selectedStatus === chip.key ? '#8B5CF6' : '#FFFFFF',
              color: selectedStatus === chip.key ? '#FFFFFF' : 'var(--text-primary)', cursor: 'pointer',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div style={{ position: 'relative', maxWidth: '480px' }}>
        <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by destination or submitter..."
          style={{ width: '100%', padding: '0.625rem 1rem 0.625rem 2.5rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        />
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Destination</th>
              <th>Submitted By</th>
              <th>Type</th>
              <th>Submitted</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && submissions.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading submissions...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No submissions match your search or filter.</td></tr>
            ) : (
              pageItems.map((s) => (
                <tr key={s._id}>
                  <td>
                    <strong style={{ display: 'block', color: 'var(--text-primary)' }}>
                      {s.submissionType === 'create' ? s.proposedData.name || 'New destination' : destinationLabel(s.destinationId)}
                    </strong>
                  </td>
                  <td><span style={{ fontSize: '0.85rem' }}>{submitterLabel(s.submittedBy)}</span></td>
                  <td>
                    {s.submissionType === 'create' ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem', color: 'var(--status-success)' }}>
                        <PlusCircle size={13} /> New
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem', color: 'var(--royal-blue)' }}>
                        <Pencil size={13} /> Edit
                      </span>
                    )}
                  </td>
                  <td><span style={{ fontSize: '0.85rem' }}>{new Date(s.createdAt).toLocaleDateString()}</span></td>
                  <td>{getStatusBadge(s.status)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => handleOpenReview(s)}
                      disabled={openingId === s._id}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)', cursor: openingId === s._id ? 'wait' : 'pointer', opacity: openingId === s._id ? 0.6 : 1 }}
                    >
                      <Eye size={14} style={{ color: 'var(--royal-blue)' }} />
                      {openingId === s._id ? 'Loading...' : 'Review'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={page}
        totalItems={filtered.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      <SubmissionReviewModal
        key={selected?._id ?? 'closed'}
        isOpen={isModalOpen}
        submission={selected}
        onClose={handleCloseModal}
        onApprove={handleApprove}
        onReject={handleReject}
      />
    </div>
  );
};
