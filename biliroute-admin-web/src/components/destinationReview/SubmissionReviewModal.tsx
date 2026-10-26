import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, XCircle, ClipboardList, UserCheck, ArrowRight, AlertTriangle } from 'lucide-react';
import type { Destination, DestinationSubmission, User } from '../../types';

interface SubmissionReviewModalProps {
  submission: DestinationSubmission | null;
  isOpen: boolean;
  onClose: () => void;
  onApprove: (id: string, reviewNotes: string) => Promise<void>;
  onReject: (id: string, reviewNotes: string) => Promise<void>;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  category: 'Category',
  description: 'Description',
  location: 'Location',
  geoJson: 'GPS Coordinates',
  fees: 'Fees',
  travelInfo: 'Travel Info',
  content: 'Content',
  packages: 'Packages',
  gallery: 'Gallery',
};

function display(value: unknown): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Flattens a proposal into dot-paths, exactly like the backend applies it
 * (arrays and geoJson are leaf values), so the diff shows only what will change.
 */
function flattenProposal(obj: Record<string, unknown>, prefix = ''): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (path !== 'geoJson' && isPlainObject(value)) out.push(...flattenProposal(value, path));
    else out.push([path, value]);
  }
  return out;
}

function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => (isPlainObject(acc) ? acc[key] : undefined), obj);
}

function pathLabel(path: string): string {
  const [head, ...rest] = path.split('.');
  const label = FIELD_LABELS[head] ?? head;
  return rest.length ? `${label} › ${rest.join(' › ')}` : label;
}

function submitterName(submittedBy: DestinationSubmission['submittedBy']): string {
  if (!submittedBy) return 'Deleted User';
  if (typeof submittedBy === 'string') return submittedBy;
  return (submittedBy as User).fullName;
}

function reviewerName(reviewedBy: DestinationSubmission['reviewedBy']): string | null {
  if (!reviewedBy) return null;
  if (typeof reviewedBy === 'string') return reviewedBy;
  return (reviewedBy as User).fullName;
}

export const SubmissionReviewModal: React.FC<SubmissionReviewModalProps> = ({
  submission,
  isOpen,
  onClose,
  onApprove,
  onReject,
}) => {
  const [reviewNotes, setReviewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !submission) return null;

  const isPending = submission.status === 'pending';
  const isApproved = submission.status === 'approved';
  const isRejected = submission.status === 'rejected';
  const current: Destination | null =
    submission.destinationId && typeof submission.destinationId !== 'string' ? (submission.destinationId as Destination) : null;

  const handleApprove = async () => {
    try {
      setSubmitting(true);
      setError(null);
      await onApprove(submission._id, reviewNotes.trim());
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to approve submission.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!reviewNotes.trim()) {
      setError('A rejection reason is required.');
      return;
    }
    try {
      setSubmitting(true);
      setError(null);
      await onReject(submission._id, reviewNotes.trim());
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reject submission.');
    } finally {
      setSubmitting(false);
    }
  };

  const changedFields = flattenProposal(submission.proposedData as unknown as Record<string, unknown>);
  const isEdit = submission.submissionType === 'edit';
  const claim = submission.approvalClaim;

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
          width: '100%', maxWidth: '820px', maxHeight: '90vh', backgroundColor: '#FFFFFF', borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', display: 'flex', flexDirection: 'column',
          overflow: 'hidden', border: '1px solid var(--card-border)',
        }}
      >
        <div style={{ padding: '1.25rem 1.5rem', backgroundColor: 'var(--navy-blue)', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <ClipboardList size={22} style={{ color: 'var(--teal)' }} />
            <div>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
                {submission.submissionType === 'create' ? 'New Destination Proposal' : 'Destination Edit Submission'}
              </h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--teal)' }}>
                Submitted by {submitterName(submission.submittedBy)}
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-sidebar)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {error && (
            <div style={{ padding: '0.875rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem' }}>
              {error}
            </div>
          )}

          {isEdit && !current && (
            <div style={{ padding: '0.75rem', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', color: '#B45309', borderRadius: '8px', fontSize: '0.85rem' }}>
              The current destination could not be loaded (it may have been deleted), so current values are unavailable.
            </div>
          )}
          {isPending && claim && (
            <div style={{ padding: '0.75rem', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', color: '#B45309', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', gap: '0.5rem' }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                An earlier approval of this submission {claim.failedAt ? 'failed' : 'did not finish'} on{' '}
                {new Date(claim.failedAt ?? claim.at).toLocaleString()}
                {claim.failureMessage ? ` (${claim.failureMessage})` : ''}. Approving again resumes it safely without
                creating a duplicate. It cannot be rejected until it is completed.
              </span>
            </div>
          )}

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            {isApproved && <span className="badge badge-success"><CheckCircle2 size={13} /> Approved</span>}
            {isRejected && <span className="badge badge-danger"><XCircle size={13} /> Rejected</span>}
            {isPending && <span className="badge badge-warning">Pending Review</span>}
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Submitted {new Date(submission.createdAt).toLocaleString()}
            </span>
          </div>

          <div>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 0.75rem', color: 'var(--text-primary)' }}>
              {submission.submissionType === 'create' ? 'Proposed New Destination' : 'Current vs. Proposed'}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {changedFields.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No fields were proposed.</p>
              ) : (
                changedFields.map(([path, proposedValue]) => {
                  const currentValue = current ? getPath(current, path) : undefined;
                  const differs = !isEdit || display(currentValue) !== display(proposedValue);
                  return (
                    <div
                      key={path}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isEdit ? '150px 1fr 24px 1fr' : '150px 1fr',
                        gap: '0.75rem',
                        alignItems: 'start',
                        padding: '0.625rem 0.75rem',
                        borderRadius: '8px',
                        backgroundColor: differs ? '#FFFBEB' : '#F8FAFC',
                        border: differs ? '1px solid #FDE68A' : '1px solid #E2E8F0',
                      }}
                    >
                      <strong style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>{pathLabel(path)}</strong>
                      {isEdit && (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
                          {display(currentValue)}
                        </span>
                      )}
                      {isEdit && <ArrowRight size={16} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />}
                      <span style={{ fontSize: '0.8rem', color: differs ? '#B45309' : 'var(--text-primary)', fontWeight: differs ? 700 : 400, wordBreak: 'break-word' }}>
                        {display(proposedValue)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div style={{ borderTop: '2px solid #E2E8F0', paddingTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Reviewer Notes {isPending && '(required to reject)'}
            </label>
            <textarea
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder={isPending ? 'Explain your decision, especially if rejecting...' : 'Review notes recorded.'}
              disabled={!isPending || submitting}
              rows={3}
              style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.875rem', backgroundColor: isPending ? '#FFFFFF' : '#F8FAFC' }}
            />
            {submission.reviewedBy && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <UserCheck size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                Reviewed by <strong>{reviewerName(submission.reviewedBy)}</strong>
                {submission.reviewedAt ? ` on ${new Date(submission.reviewedAt).toLocaleString()}` : ''}
                {submission.reviewNotes ? ` — "${submission.reviewNotes}"` : ''}
              </span>
            )}
          </div>
        </div>

        <div style={{ padding: '1.25rem 1.5rem', backgroundColor: '#F8FAFC', borderTop: '1px solid var(--card-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}
          >
            Close
          </button>

          {isPending && (
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={handleReject}
                disabled={submitting || Boolean(claim)}
                title={claim ? 'Finish the interrupted approval first' : undefined}
                style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #EF4444', backgroundColor: '#FEF2F2', color: '#991B1B', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer' }}
              >
                Reject
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={submitting}
                style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: '#10B981', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer', boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.25)' }}
              >
                {submitting ? 'Processing...' : claim ? 'Resume approval' : submission.submissionType === 'create' ? 'Approve (creates as draft)' : 'Approve'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
