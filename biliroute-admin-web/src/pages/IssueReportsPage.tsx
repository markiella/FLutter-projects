import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, AlertCircle, Flag } from 'lucide-react';
import { supportAdminApi } from '../api/supportAdmin.api';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import { SupportModal, fieldStyle, labelStyle } from '../components/support/SupportModal';
import type { IssueReport, IssueReportStatus } from '../types';

const STATUS_LABEL: Record<IssueReportStatus, string> = {
  open: 'Open',
  reviewing: 'Reviewing',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

const STATUS_BADGE: Record<IssueReportStatus, string> = {
  open: 'badge-warning',
  reviewing: 'badge-info',
  resolved: 'badge-success',
  dismissed: 'badge-neutral',
};

const TARGET_LABEL: Record<string, string> = {
  destination: 'Destination',
  route: 'Route',
  starting_point: 'Starting point',
  app: 'The app',
  other: 'Other',
};

export const IssueReportsPage: React.FC = () => {
  const [reports, setReports] = useState<IssueReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | IssueReportStatus>('open');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<IssueReport | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setReports(await supportAdminApi.listReports());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => setPage(1), [filter]);

  const filtered = useMemo(
    () => (filter === 'all' ? reports : reports.filter((r) => r.status === filter)),
    [reports, filter],
  );
  const pageItems = useMemo(
    () => filtered.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filtered, page],
  );
  const count = (s: IssueReportStatus) => reports.filter((r) => r.status === s).length;

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Issue Reports</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Wrong or outdated information reported by tourists from the app's Profile → Report a problem.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFF', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}
        >
          <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} /> Refresh
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: '8px', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <AlertCircle size={18} /> <span>{error}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {([
          ['open', `Open (${count('open')})`],
          ['reviewing', `Reviewing (${count('reviewing')})`],
          ['resolved', `Resolved (${count('resolved')})`],
          ['dismissed', `Dismissed (${count('dismissed')})`],
          ['all', `All (${reports.length})`],
        ] as [typeof filter, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            style={{
              padding: '0.35rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
              border: filter === key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: filter === key ? 'var(--navy-blue)' : '#FFFFFF',
              color: filter === key ? '#FFFFFF' : 'var(--text-primary)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr><th>About</th><th>Report</th><th>From</th><th>Received</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {loading && reports.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No reports here.</td></tr>
            ) : pageItems.map((r) => (
              <tr key={r._id}>
                <td>
                  <span className="badge badge-info">{TARGET_LABEL[r.targetType] ?? r.targetType}</span>
                  {r.targetLabel && <strong style={{ display: 'block', marginTop: '0.25rem', fontSize: '0.85rem' }}>{r.targetLabel}</strong>}
                </td>
                <td style={{ maxWidth: '360px', fontSize: '0.85rem' }}>
                  <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.message}</span>
                </td>
                <td style={{ fontSize: '0.8rem' }}>
                  {r.reporterName || '—'}
                  {r.reporterEmail && <span style={{ display: 'block', color: 'var(--text-secondary)' }}>{r.reporterEmail}</span>}
                </td>
                <td style={{ fontSize: '0.8rem' }}>{new Date(r.createdAt).toLocaleDateString()}</td>
                <td><span className={`badge ${STATUS_BADGE[r.status]}`}>{STATUS_LABEL[r.status]}</span></td>
                <td style={{ textAlign: 'right' }}>
                  <button
                    type="button"
                    onClick={() => setSelected(r)}
                    style={{ padding: '0.4rem 0.9rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFF', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                  >
                    Review
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={page} totalItems={filtered.length} pageSize={DEFAULT_PAGE_SIZE} onPageChange={setPage} />

      {selected && (
        <ReviewForm
          report={selected}
          onClose={() => setSelected(null)}
          onSaved={async () => { setSelected(null); await load(); }}
        />
      )}
    </div>
  );
};

const ReviewForm: React.FC<{ report: IssueReport; onClose: () => void; onSaved: () => Promise<void> }> = ({ report, onClose, onSaved }) => {
  const [status, setStatus] = useState<IssueReportStatus>(report.status);
  const [adminNote, setAdminNote] = useState(report.adminNote ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await supportAdminApi.updateReport(report._id, { status, adminNote: adminNote.trim() });
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SupportModal
      title="Review Report"
      icon={<Flag size={22} />}
      error={error}
      submitting={submitting}
      submitLabel="Save"
      onClose={onClose}
      onSubmit={submit}
    >
      <div style={{ padding: '0.875rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
          {TARGET_LABEL[report.targetType] ?? report.targetType}
          {report.targetLabel ? ` · ${report.targetLabel}` : ''} · from {report.reporterName || 'a tourist'}
          {report.reporterEmail ? ` (${report.reporterEmail})` : ''}
        </div>
        <div style={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{report.message}</div>
      </div>

      <div>
        <label style={labelStyle}>Status</label>
        <select style={fieldStyle} value={status} onChange={(e) => setStatus(e.target.value as IssueReportStatus)}>
          {(Object.keys(STATUS_LABEL) as IssueReportStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
      </div>

      <div>
        <label style={labelStyle}>Internal note (optional)</label>
        <textarea style={fieldStyle} rows={3} maxLength={500} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} placeholder="What was done / why dismissed" />
      </div>
    </SupportModal>
  );
};
