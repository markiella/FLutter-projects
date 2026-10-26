import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { RefreshCw, Search, UserPlus, MapPin, Ban, RotateCcw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { stakeholderApi } from '../api/stakeholder.api';
import { StakeholderFormModal } from '../components/stakeholders/StakeholderFormModal';
import { AssignDestinationModal } from '../components/stakeholders/AssignDestinationModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { User } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

/** Name to display, from the backend-provided assignment fields (never inferred from a populated ref). */
function destinationLabel(s: User): string | null {
  if (s.assignedDestination) return s.assignedDestination.name;
  if (s.assignedDestinationMissing) return 'Destination no longer exists';
  return null;
}

export const StakeholdersPage: React.FC = () => {
  const [stakeholders, setStakeholders] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [page, setPage] = useState(1);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<User | null>(null);

  const { confirm, dialog } = useConfirmDialog();

  const fetchStakeholders = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await stakeholderApi.getStakeholders();
      setStakeholders(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch stakeholder accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStakeholders();
  }, [fetchStakeholders]);

  const filtered = useMemo(() => {
    return stakeholders.filter((s) => {
      if (statusFilter !== 'all' && s.accountStatus !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const destName = destinationLabel(s)?.toLowerCase() ?? '';
        if (!s.fullName.toLowerCase().includes(q) && !s.email.toLowerCase().includes(q) && !destName.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [stakeholders, searchQuery, statusFilter]);

  useEffect(() => setPage(1), [searchQuery, statusFilter]);

  const pageItems = useMemo(
    () => filtered.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filtered, page],
  );

  const runAction = async (action: () => Promise<unknown>) => {
    try {
      setActionError(null);
      await action();
      await fetchStakeholders();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Stakeholder Accounts
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Create and manage accounts for verified destination owners. Each stakeholder manages exactly one
            assigned destination.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchStakeholders}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px', padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}
          >
            <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--royal-blue)', border: 'none', borderRadius: '8px', padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, color: '#FFFFFF', cursor: 'pointer' }}
          >
            <UserPlus size={16} />
            Create Stakeholder
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}
      {actionError && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{actionError}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Filter Status:</span>
        {[
          { key: 'all', label: `All (${stakeholders.length})` },
          { key: 'active', label: `Active (${stakeholders.filter((s) => s.accountStatus === 'active').length})` },
          { key: 'suspended', label: `Suspended (${stakeholders.filter((s) => s.accountStatus === 'suspended').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setStatusFilter(chip.key as typeof statusFilter)}
            style={{
              padding: '0.35rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600,
              border: statusFilter === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: statusFilter === chip.key ? 'var(--royal-blue)' : '#FFFFFF',
              color: statusFilter === chip.key ? '#FFFFFF' : 'var(--text-primary)', cursor: 'pointer',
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
          placeholder="Search by name, email, or assigned destination..."
          style={{ width: '100%', padding: '0.625rem 1rem 0.625rem 2.5rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        />
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Stakeholder</th>
              <th>Assigned Destination</th>
              <th>Account Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && stakeholders.length === 0 ? (
              <tr><td colSpan={4} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading stakeholder accounts...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={4} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No stakeholder accounts match your search or filter.</td></tr>
            ) : (
              pageItems.map((s) => {
                const destName = destinationLabel(s);
                const hasAssignment = Boolean(s.hasAssignment);
                const suspended = s.accountStatus === 'suspended';
                return (
                  <tr key={s._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{s.fullName}</strong>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{s.email}</span>
                    </td>
                    <td>
                      {hasAssignment ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem', color: s.assignedDestinationMissing ? '#B45309' : undefined }}>
                          {s.assignedDestinationMissing ? <AlertCircle size={14} /> : <MapPin size={14} style={{ color: 'var(--royal-blue)' }} />} {destName}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No destination assigned</span>
                      )}
                    </td>
                    <td>
                      {suspended ? (
                        <span className="badge badge-danger">Suspended</span>
                      ) : (
                        <span className="badge badge-success"><CheckCircle2 size={13} /> Active</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {hasAssignment ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: 'Revoke Assignment',
                                message: `Revoke the destination assignment from ${s.fullName}? Their pending submissions stay in the review queue.`,
                                danger: true,
                              });
                              if (ok) runAction(() => stakeholderApi.revokeDestination(s._id));
                            }}
                            style={{ padding: '0.4rem 0.7rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}
                          >
                            Revoke
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAssignTarget(s)}
                            style={{ padding: '0.4rem 0.7rem', borderRadius: '6px', border: '1px solid var(--royal-blue)', backgroundColor: '#EFF6FF', fontSize: '0.78rem', fontWeight: 600, color: 'var(--royal-blue)', cursor: 'pointer' }}
                          >
                            Assign Destination
                          </button>
                        )}
                        {suspended ? (
                          <button
                            type="button"
                            onClick={() => runAction(() => stakeholderApi.reactivateStakeholder(s._id))}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.4rem 0.7rem', borderRadius: '6px', border: '1px solid #10B981', backgroundColor: '#ECFDF5', fontSize: '0.78rem', fontWeight: 600, color: '#047857', cursor: 'pointer' }}
                          >
                            <RotateCcw size={12} /> Reactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: 'Suspend Account',
                                message: `Suspend ${s.fullName}'s account? They will be signed out of API access immediately.`,
                                danger: true,
                              });
                              if (ok) runAction(() => stakeholderApi.suspendStakeholder(s._id));
                            }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.4rem 0.7rem', borderRadius: '6px', border: '1px solid #EF4444', backgroundColor: '#FEF2F2', fontSize: '0.78rem', fontWeight: 600, color: '#991B1B', cursor: 'pointer' }}
                          >
                            <Ban size={12} /> Suspend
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
        totalItems={filtered.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      <StakeholderFormModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={fetchStakeholders}
      />
      <AssignDestinationModal
        isOpen={Boolean(assignTarget)}
        stakeholder={assignTarget}
        allStakeholders={stakeholders}
        onClose={() => setAssignTarget(null)}
        onAssigned={fetchStakeholders}
      />
    </div>
  );
};
