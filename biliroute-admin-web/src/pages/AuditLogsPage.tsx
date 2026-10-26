import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, Eye, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import { auditLogApi } from '../api/auditLog.api';
import { AuditLogDetailModal } from '../components/audit/AuditLogDetailModal';
import type { AuditLog } from '../types';

const AUDIT_ACTIONS = [
  'created_destination',
  'edited_destination',
  'verified_destination',
  'published_destination',
  'archived_destination',
  'created_provider',
  'verified_provider',
  'edited_provider',
  'modified_route',
  'created_route',
  'deleted_route',
  'modified_schedule',
  'created_schedule',
  'deleted_schedule',
  'published_advisory',
  'deactivated_advisory',
  'approved_field_survey',
  'rejected_field_survey',
  'submitted_field_survey',
  'modified_recommendation_weights',
  'modified_algorithm_parameters',
  // Stakeholder workflow
  'created_stakeholder',
  'assigned_destination',
  'revoked_destination_assignment',
  'suspended_user',
  'reactivated_user',
  'submitted_destination_submission',
  'approved_destination_submission',
  'rejected_destination_submission',
];

const ENTITY_TYPES = ['destination', 'provider', 'route', 'schedule', 'advisory', 'field_survey', 'settings', 'user', 'destination_submission'];

export const AuditLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Pagination & Filter States
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);

  const [totalRecords, setTotalRecords] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Modal State
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const fetchAuditLogs = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params: Record<string, unknown> = {
        page,
        limit,
      };

      if (actionFilter !== 'all') params.action = actionFilter;
      if (entityFilter !== 'all') params.entityType = entityFilter;

      const res = await auditLogApi.getAuditLogs(params);
      setLogs(res.data);
      setTotalRecords(res.total || res.data.length);
      setTotalPages(res.pages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch audit logs.');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, entityFilter, page, limit]);

  useEffect(() => {
    fetchAuditLogs();
  }, [fetchAuditLogs]);

  const handleActionChange = (val: string) => {
    setActionFilter(val);
    setPage(1);
  };

  const handleEntityChange = (val: string) => {
    setEntityFilter(val);
    setPage(1);
  };

  const handleLimitChange = (val: number) => {
    setLimit(val);
    setPage(1);
  };

  const getActionBadgeClass = (action: string) => {
    if (action.includes('created') || action.includes('published') || action.includes('approved')) return 'badge-success';
    if (action.includes('edited') || action.includes('modified') || action.includes('verified')) return 'badge-info';
    if (action.includes('deactivated') || action.includes('rejected')) return 'badge-warning';
    if (action.includes('deleted') || action.includes('archived')) return 'badge-danger';
    return 'badge-neutral';
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Title & Refresh */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Audit Logs & System Trail
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Immutable administrative activity logs, entity modifications, and IP audit trails.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchAuditLogs}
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
          Refresh Logs
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Controls Bar */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Filter by Action
          </label>
          <select
            value={actionFilter}
            onChange={(e) => handleActionChange(e.target.value)}
            style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
          >
            <option value="all">All Actions ({AUDIT_ACTIONS.length})</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Filter by Entity Type
          </label>
          <select
            value={entityFilter}
            onChange={(e) => handleEntityChange(e.target.value)}
            style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
          >
            <option value="all">All Entity Types</option>
            {ENTITY_TYPES.map((et) => (
              <option key={et} value={et}>{et}</option>
            ))}
          </select>
        </div>

        <div style={{ marginLeft: 'auto' }}>
          <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Per Page
          </label>
          <select
            value={limit}
            onChange={(e) => handleLimitChange(Number(e.target.value))}
            style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.85rem', backgroundColor: '#FFFFFF' }}
          >
            <option value={10}>10 per page</option>
            <option value={20}>20 per page</option>
            <option value={50}>50 per page</option>
            <option value={100}>100 per page</option>
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Target Entity</th>
              <th>IP Address</th>
              <th style={{ textAlign: 'right' }}>Inspection</th>
            </tr>
          </thead>
          <tbody>
            {loading && logs.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading audit log trails...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No audit log entries match your filter criteria.
                </td>
              </tr>
            ) : (
              logs.map((l) => {
                const actorObj = typeof l.actorId === 'object' && l.actorId !== null ? l.actorId : null;
                const actorName = l.actorName || actorObj?.fullName || 'Admin User';
                const actorEmail = actorObj?.email || '';

                return (
                  <tr key={l._id}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{new Date(l.timestamp).toLocaleDateString()}</div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{new Date(l.timestamp).toLocaleTimeString()}</span>
                    </td>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)', fontSize: '0.85rem' }}>{actorName}</strong>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{actorEmail}</span>
                    </td>
                    <td>
                      <span className={`badge ${getActionBadgeClass(l.action)}`} style={{ fontSize: '0.75rem' }}>
                        {l.action}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{l.entityLabel || 'N/A'}</div>
                      <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>{l.entityType}</span>
                    </td>
                    <td>
                      <code style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{l.ipAddress || '127.0.0.1'}</code>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedLog(l)}
                        title="Inspect snapshot diff"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.35rem 0.65rem',
                          borderRadius: '6px',
                          border: '1px solid #CBD5E1',
                          backgroundColor: '#FFFFFF',
                          color: 'var(--text-primary)',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Eye size={14} /> Diff
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Backend Pagination Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', paddingTop: '0.5rem' }}>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Showing Page <strong>{page}</strong> of <strong>{totalPages}</strong> (Total <strong>{totalRecords}</strong> audit logs)
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: '0.4rem 0.85rem',
              borderRadius: '6px',
              border: '1px solid #CBD5E1',
              backgroundColor: '#FFFFFF',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: page <= 1 || loading ? 'not-allowed' : 'pointer',
              opacity: page <= 1 ? 0.5 : 1,
            }}
          >
            <ChevronLeft size={16} /> Previous
          </button>

          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages || loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: '0.4rem 0.85rem',
              borderRadius: '6px',
              border: '1px solid #CBD5E1',
              backgroundColor: '#FFFFFF',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: page >= totalPages || loading ? 'not-allowed' : 'pointer',
              opacity: page >= totalPages ? 0.5 : 1,
            }}
          >
            Next <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Audit Log Detail Inspection Modal */}
      <AuditLogDetailModal
        log={selectedLog}
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
      />
    </div>
  );
};
