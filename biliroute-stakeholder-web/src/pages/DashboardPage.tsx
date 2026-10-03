import { useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Bell, CheckCircle2, Clock, FilePlus2, FileText, MapPin, Pencil } from 'lucide-react';
import { services } from '../api/api.ts';
import { useAssignment } from '../lib/useAssignment.ts';
import { useAsync } from '../lib/useAsync.ts';
import { CardSkeleton, EmptyState, ErrorBanner, StatusBadge } from '../components/common/ui.tsx';
import NotificationItem from '../components/notifications/NotificationItem.tsx';
import { fmtDate, submissionName } from '../lib/format.ts';
import { NOTIFICATIONS_CHANGED_EVENT, notificationTarget } from '../lib/notifications.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import type { AppNotification } from '../types/index.ts';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const assignment = useAssignment();
  const loadSubs = useCallback(() => services.mySubmissions(), []);
  const subs = useAsync(loadSubs);
  const loadNotifs = useCallback(() => services.notifications({ limit: 4 }), []);
  const notifs = useAsync(loadNotifs);

  const list = subs.data ?? [];
  const pending = list.filter((s) => s.status === 'pending');
  const rejected = list.filter((s) => s.status === 'rejected');
  const approved = list.filter((s) => s.status === 'approved');
  const recent = [...list].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 5);
  const dest = assignment.data?.kind === 'assigned' ? assignment.data.destination : null;

  const openNotification = async (n: AppNotification) => {
    if (!n.readAt) {
      try { await services.markRead(n._id); window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT)); } catch { /* still navigate */ }
    }
    const target = notificationTarget(n);
    if (target) navigate(target);
  };

  return (
    <div className="stack fade-in">
      {/* Assigned destination summary */}
      {assignment.loading && <CardSkeleton rows={3} label="Loading your destination" />}
      {assignment.error && <ErrorBanner message={assignment.error.message} onRetry={assignment.reload} />}

      {dest && (
        <section className="hero" aria-label="Your destination">
          <div>
            <p className="muted small" style={{ margin: 0, textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>Welcome, {user?.fullName}</p>
            <h1 style={{ marginTop: '.35rem' }}>{dest.name}</h1>
            <p className="muted" style={{ margin: '.25rem 0 0' }}>{dest.location.municipality} · {dest.category}</p>
            <p style={{ margin: '.75rem 0 0' }}><StatusBadge status={dest.publicationStatus} /></p>
          </div>
          <div className="row">
            <Link className="btn" to="/my-destination/edit"><Pencil size={16} aria-hidden="true" /> Propose changes</Link>
            <Link className="btn secondary" to="/my-destination">View destination</Link>
          </div>
        </section>
      )}
      {assignment.data?.kind === 'unassigned' && (
        <section className="hero" aria-label="No destination assigned">
          <div>
            <p className="muted small" style={{ margin: 0, textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>Welcome, {user?.fullName}</p>
            <h1 style={{ marginTop: '.35rem' }}>No destination assigned yet</h1>
            <p className="muted" style={{ margin: '.25rem 0 0', maxWidth: 560 }}>Propose a new destination for Tourism Office review, or wait for an administrator to assign an existing one.</p>
          </div>
          <Link className="btn" to="/my-destination/new"><FilePlus2 size={16} aria-hidden="true" /> Propose a destination</Link>
        </section>
      )}
      {assignment.data?.kind === 'dangling' && (
        <div className="banner warn" role="alert">Your account was assigned a destination that no longer exists. Please contact the Tourism Office to have it reassigned.</div>
      )}

      {/* Submission status overview */}
      {subs.loading && <div className="kpi-grid">{[1, 2, 3].map((i) => <CardSkeleton key={i} rows={2} label="Loading submissions" />)}</div>}
      {subs.error && <ErrorBanner message={subs.error.message} onRetry={subs.reload} />}
      {subs.data && (
        <div className="kpi-grid">
          <div className="card kpi">
            <div><span className="kpi-label">Pending review</span><div className="kpi-value">{pending.length}</div><span className="kpi-sub">Waiting for the Tourism Office</span></div>
            <span className="tile amber"><Clock size={24} aria-hidden="true" /></span>
          </div>
          <div className="card kpi">
            <div><span className="kpi-label">Needs correction</span><div className="kpi-value">{rejected.length}</div><span className="kpi-sub">Rejected — edit and resubmit</span></div>
            <span className="tile red"><AlertTriangle size={24} aria-hidden="true" /></span>
          </div>
          <div className="card kpi">
            <div><span className="kpi-label">Approved</span><div className="kpi-value">{approved.length}</div><span className="kpi-sub">Applied by the Tourism Office</span></div>
            <span className="tile green"><CheckCircle2 size={24} aria-hidden="true" /></span>
          </div>
        </div>
      )}

      {rejected.length > 0 && (
        <div className="banner warn">
          <strong>Rejected submissions need your attention:</strong>
          <ul>
            {rejected.map((s) => (
              <li key={s._id}>{submissionName(s)} — {s.reviewNotes ?? 'no reviewer notes'} · <Link to={`/submissions/${s._id}/resubmit`}>Fix and resubmit</Link></li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        {/* Notification preview */}
        <section className="card flush" aria-labelledby="notif-h">
          <div className="section-title" style={{ padding: '1.25rem 1.5rem 0', marginBottom: '.5rem' }}>
            <h2 id="notif-h" className="row" style={{ gap: '.5rem' }}>
              <Bell size={18} aria-hidden="true" /> Notifications
              {(notifs.data?.unreadCount ?? 0) > 0 && <span className="badge pending">{notifs.data?.unreadCount} unread</span>}
            </h2>
            <Link to="/notifications" className="small">View all</Link>
          </div>
          {notifs.loading && <div style={{ padding: '0 1.5rem 1.25rem' }}><CardSkeleton rows={2} label="Loading notifications" /></div>}
          {notifs.error && <div style={{ padding: '0 1.5rem 1.25rem' }}><ErrorBanner message={notifs.error.message} onRetry={notifs.reload} /></div>}
          {notifs.data && notifs.data.items.length === 0 && (
            <div className="empty"><Bell size={28} aria-hidden="true" /><h3>No notifications yet</h3><p className="small" style={{ margin: 0 }}>Reviews and account updates will show up here.</p></div>
          )}
          {notifs.data?.items.map((n) => <NotificationItem key={n._id} notification={n} onSelect={openNotification} />)}
        </section>

        {/* Quick actions */}
        <section className="card" aria-labelledby="act-h">
          <h2 id="act-h">Quick actions</h2>
          <div style={{ display: 'grid', gap: '.6rem' }}>
            {dest && <Link className="btn secondary" to="/my-destination/edit" style={{ justifyContent: 'space-between' }}><span className="row" style={{ gap: '.5rem' }}><Pencil size={16} aria-hidden="true" /> Propose changes to {dest.name}</span><ArrowRight size={16} aria-hidden="true" /></Link>}
            {assignment.data?.kind === 'unassigned' && <Link className="btn secondary" to="/my-destination/new" style={{ justifyContent: 'space-between' }}><span className="row" style={{ gap: '.5rem' }}><FilePlus2 size={16} aria-hidden="true" /> Propose a new destination</span><ArrowRight size={16} aria-hidden="true" /></Link>}
            <Link className="btn secondary" to="/submissions" style={{ justifyContent: 'space-between' }}><span className="row" style={{ gap: '.5rem' }}><FileText size={16} aria-hidden="true" /> Submission history</span><ArrowRight size={16} aria-hidden="true" /></Link>
            {dest && <Link className="btn secondary" to="/my-destination" style={{ justifyContent: 'space-between' }}><span className="row" style={{ gap: '.5rem' }}><MapPin size={16} aria-hidden="true" /> View live destination</span><ArrowRight size={16} aria-hidden="true" /></Link>}
          </div>
        </section>
      </div>

      {/* Recent activity */}
      {subs.data && (
        <section aria-labelledby="recent-h">
          <div className="section-title"><h2 id="recent-h">Recent activity</h2><Link to="/submissions" className="small">View all</Link></div>
          {recent.length === 0 ? (
            <EmptyState title="No submissions yet" icon={<FileText size={28} aria-hidden="true" />}>Anything you submit will appear here with its review status.</EmptyState>
          ) : (
            <div className="card flush table-wrap">
              <table>
                <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Updated</th></tr></thead>
                <tbody>
                  {recent.map((s) => (
                    <tr key={s._id}><td><Link to={`/submissions?open=${s._id}`}>{submissionName(s)}</Link></td><td style={{ textTransform: 'capitalize' }}>{s.submissionType}</td><td><StatusBadge status={s.status} /></td><td>{fmtDate(s.updatedAt)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
