import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit2, RefreshCw, Trash2, Waves } from 'lucide-react';
import { seaLaneAdminApi } from '../api/seaLaneAdmin.api';
import { PathTracerModal, type TracerAnchor } from '../components/routes/PathTracerModal';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import type { SeaLaneLeg } from '../types';

const legKey = (l: SeaLaneLeg) => `${l.fromName}\u0000${l.toName}`;

/**
 * Every boat crossing the routes use, with the one lane drawn for it. A crossing can be on hundreds
 * of routes (Maripipi Port → Kawayan Port is on 182); saving a lane here writes it onto all of them,
 * so there is a single place to fix a wrongly placed sea line.
 */
export const SeaLanesPage: React.FC = () => {
  const [legs, setLegs] = useState<SeaLaneLeg[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<SeaLaneLeg | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchLegs = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setLegs(await seaLaneAdminApi.getSeaLanes());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sea lanes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLegs();
  }, [fetchLegs]);

  const anchorsFor = (leg: SeaLaneLeg): TracerAnchor[] => [
    ...(leg.from ? [{ label: leg.fromName, coordinate: leg.from, role: 'start' as const }] : []),
    ...(leg.to ? [{ label: leg.toName, coordinate: leg.to, role: 'end' as const }] : []),
  ];

  const handleApply = async (coordinates: [number, number][], mirrorReverse: boolean) => {
    if (!editing) return;
    try {
      setSaving(true);
      const result = await seaLaneAdminApi.saveSeaLane({
        fromName: editing.fromName,
        toName: editing.toName,
        coordinates,
        mirrorReverse,
      });
      const total = result.routesUpdated + result.reverseRoutesUpdated;
      setNotice(
        `Saved ${editing.fromName} → ${editing.toName}: ${result.routesUpdated} route${result.routesUpdated === 1 ? '' : 's'} updated` +
          (result.reverseRoutesUpdated > 0 ? `, plus ${result.reverseRoutesUpdated} on the way back (${total} in all).` : '.'),
      );
      setEditing(null);
      await fetchLegs();
    } catch (err: unknown) {
      await alertDialog({ title: 'Save Failed', message: err instanceof Error ? err.message : 'Failed to save the sea lane.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (leg: SeaLaneLeg) => {
    const ok = await confirm({
      title: 'Remove Sea Lane',
      message: `Remove the lane for ${leg.fromName} → ${leg.toName}? The ${leg.routes} route${leg.routes === 1 ? '' : 's'} using it will draw a straight line until a lane is traced again.`,
      danger: true,
    });
    if (!ok) return;
    try {
      const result = await seaLaneAdminApi.saveSeaLane({ fromName: leg.fromName, toName: leg.toName, coordinates: null });
      setNotice(`Removed the lane for ${leg.fromName} → ${leg.toName} (${result.routesUpdated} route${result.routesUpdated === 1 ? '' : 's'} cleared).`);
      await fetchLegs();
    } catch (err: unknown) {
      await alertDialog({ title: 'Remove Failed', message: err instanceof Error ? err.message : 'Failed to remove the sea lane.' });
    }
  };

  const withoutLane = useMemo(() => legs.filter((l) => !l.hasLane && l.routes > 0).length, [legs]);

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Sea Lanes</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0', maxWidth: '46rem' }}>
            The line drawn on the map for each boat crossing. Edit a lane once here and it is written onto every route
            that uses the crossing — there is no need to open the routes one by one.
          </p>
        </div>
        <button
          type="button" onClick={fetchLegs} disabled={loading}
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

      {notice && (
        <div style={{ padding: '0.875rem 1rem', backgroundColor: 'var(--status-success-bg)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#065F46', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </div>
      )}

      {!loading && withoutLane > 0 && (
        <div style={{ padding: '0.875rem 1rem', backgroundColor: 'var(--status-warning-bg)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#92400E', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
          <AlertCircle size={18} />
          <span>{withoutLane} crossing{withoutLane === 1 ? ' has' : 's have'} no lane yet and draw{withoutLane === 1 ? 's' : ''} a straight line on the map.</span>
        </div>
      )}

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Crossing</th>
              <th>Mode</th>
              <th>Routes</th>
              <th>Lane</th>
              <th>Status</th>
              <th>Last edited</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && legs.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading sea lanes...</td></tr>
            ) : legs.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>No route uses a boat leg yet.</td></tr>
            ) : (
              legs.map((leg) => (
                <tr key={legKey(leg)}>
                  <td>
                    <strong style={{ color: 'var(--text-primary)' }}>{leg.fromName} → {leg.toName}</strong>
                    {(!leg.from || !leg.to) && (
                      <div style={{ fontSize: '0.72rem', color: '#B45309' }}>
                        No position known for {!leg.from ? leg.fromName : leg.toName}, so its pin is not shown in the tracer.
                      </div>
                    )}
                  </td>
                  <td><span className="badge badge-info">{leg.transportMode}</span></td>
                  <td>
                    {leg.routes}
                    {leg.routes !== leg.activeRoutes && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}> ({leg.activeRoutes} active)</span>
                    )}
                  </td>
                  <td>
                    {leg.hasLane ? (
                      <span style={{ fontSize: '0.82rem' }}>
                        {leg.points} points
                        {leg.laneIsReversed && <span style={{ color: 'var(--text-muted)' }}> (from the way back, reversed)</span>}
                      </span>
                    ) : (
                      <span className="badge badge-warning">No lane yet</span>
                    )}
                  </td>
                  <td>
                    {leg.outOfSync > 0 ? (
                      <span className="badge badge-danger">{leg.outOfSync} out of sync</span>
                    ) : leg.unmanagedCopies > 0 ? (
                      <span className="badge badge-warning">{leg.unmanagedCopies} unmanaged cop{leg.unmanagedCopies === 1 ? 'y' : 'ies'}</span>
                    ) : leg.hasLane ? (
                      <span className="badge badge-success">In sync</span>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {leg.lastEdited ? new Date(leg.lastEdited).toLocaleString() : '—'}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                      <button
                        type="button" onClick={() => { setNotice(null); setEditing(leg); }}
                        title="Edit lane on the map"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.7rem', borderRadius: '6px', border: '1px solid var(--royal-blue)', backgroundColor: '#FFFFFF', color: 'var(--royal-blue)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {leg.hasLane ? <Edit2 size={14} /> : <Waves size={14} />}
                        {leg.hasLane ? 'Edit lane' : 'Trace lane'}
                      </button>
                      {leg.hasLane && !leg.laneIsReversed && (
                        <button
                          type="button" onClick={() => handleRemove(leg)}
                          title="Remove lane"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', cursor: 'pointer' }}
                        >
                          <Trash2 size={15} style={{ color: '#EF4444' }} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <PathTracerModal
          title={`${editing.fromName} → ${editing.toName}`}
          initial={editing.coordinates ?? []}
          anchors={anchorsFor(editing)}
          mirrorLabel={`Also save ${editing.toName} → ${editing.fromName} (same line, reversed)`}
          busy={saving}
          onClose={() => setEditing(null)}
          onApply={(coordinates, { mirrorReverse }) => handleApply(coordinates, mirrorReverse)}
        />
      )}
    </div>
  );
};
