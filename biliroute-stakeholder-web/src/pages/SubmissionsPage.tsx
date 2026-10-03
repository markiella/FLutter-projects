import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { services } from '../api/api.ts';
import { useAsync } from '../lib/useAsync.ts';
import { displayValue, flattenProposal, pathLabel } from '../lib/proposal.ts';
import { FileText } from 'lucide-react';
import { CardSkeleton, EmptyState, ErrorBanner, StatusBadge } from '../components/common/ui.tsx';
import { fmtDate, submissionName } from '../lib/format.ts';
import type { SubmissionStatus } from '../types/index.ts';

const FILTERS: Array<'all' | SubmissionStatus> = ['all', 'pending', 'approved', 'rejected'];

export default function SubmissionsPage() {
  const flash = (useLocation().state as { flash?: string } | null)?.flash;
  const load = useCallback(() => services.mySubmissions(), []);
  const { data, error, loading, reload } = useAsync(load);
  const [filter, setFilter] = useState<'all' | SubmissionStatus>('all');
  const [searchParams] = useSearchParams();
  const targetId = searchParams.get('open'); // set by a notification / dashboard link
  const [open, setOpen] = useState<string | null>(targetId);

  // Bring the linked submission (from a notification) into view once the list has loaded.
  useEffect(() => {
    if (data && targetId) document.getElementById(`sub-${targetId}`)?.scrollIntoView({ block: 'center' });
  }, [data, targetId]);

  const rows = (data ?? []).filter((s) => filter === 'all' || s.status === filter)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  return (
    <div className="stack">
      <div className="row between">
        <div><h1>Submissions</h1><p className="muted">Everything you have sent to the Tourism Office, newest first.</p></div>
        <button type="button" className="btn secondary" onClick={reload} disabled={loading}>Refresh</button>
      </div>
      {flash && <div className="banner ok" role="status">{flash}</div>}

      <div className="chip-row" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)} style={{ textTransform: 'capitalize' }}>{f}</button>
        ))}
      </div>

      {loading && <CardSkeleton rows={4} label="Loading submissions" />}
      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {data && rows.length === 0 && <EmptyState title={filter === 'all' ? 'No submissions yet' : `No ${filter} submissions`} icon={<FileText size={28} aria-hidden="true" />}>Submissions you create will show up here.</EmptyState>}

      {rows.map((s) => {
        const isOpen = open === s._id;
        const fields = flattenProposal(s.proposedData ?? {});
        return (
          <article className={`card sub-card${s._id === targetId ? ' highlight' : ''}`} key={s._id} id={`sub-${s._id}`} aria-labelledby={`t-${s._id}`}>
            <div className="row between">
              <div>
                <h2 id={`t-${s._id}`} style={{ marginBottom: 0 }}>{submissionName(s)}</h2>
                <span className="muted small">{s.submissionType === 'create' ? 'New destination' : 'Edit'} · submitted {fmtDate(s.createdAt)}</span>
              </div>
              <StatusBadge status={s.status} />
            </div>
            {s.status === 'pending' && <p className="small muted" style={{ marginTop: '.5rem' }}>Waiting for Tourism Office review. Not live yet.</p>}
            {s.status === 'approved' && <p className="small" style={{ marginTop: '.5rem' }}>Approved {fmtDate(s.reviewedAt)}. {s.submissionType === 'create' ? 'The destination was created as a draft; the Tourism Office decides when it is published.' : 'The changes were applied.'}</p>}
            {s.status === 'rejected' && (
              <div className="banner warn" style={{ marginTop: '.5rem' }}>
                <strong>Rejected {fmtDate(s.reviewedAt)}.</strong> {s.reviewNotes ?? 'No reviewer notes were left.'}
              </div>
            )}
            <div className="row" style={{ marginTop: '.75rem' }}>
              <button type="button" className="btn small secondary" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s._id)}>
                {isOpen ? 'Hide' : 'Show'} proposed data
              </button>
              {s.status === 'rejected' && <Link className="btn small" to={`/submissions/${s._id}/resubmit`}>Correct and resubmit</Link>}
            </div>
            {isOpen && (
              <div className="table-wrap" style={{ marginTop: '.75rem' }}>
                <table>
                  <thead><tr><th scope="col">Field</th><th scope="col">Proposed value</th></tr></thead>
                  <tbody>{fields.map(([p, v]) => <tr key={p}><td>{pathLabel(p)}</td><td>{displayValue(v)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
