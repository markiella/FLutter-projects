import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Bell, ChevronLeft, ChevronRight, FileText, LayoutDashboard, LogOut, MapPin, MapPinned, Menu, UserCircle, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import NotificationBell from '../components/notifications/NotificationBell.tsx';
import { ConfirmDialog } from '../components/common/ui.tsx';
import { LogoLoop } from '../components/common/LogoLoop.tsx';

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/my-destination', label: 'My Destination', icon: MapPin, end: false },
  { to: '/submissions', label: 'Submissions', icon: FileText, end: false },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/account', label: 'Account', icon: UserCircle, end: false },
];

function pageTitle(pathname: string): string {
  if (pathname.startsWith('/my-destination/edit')) return 'Propose Changes';
  if (pathname.startsWith('/my-destination/new')) return 'Propose a Destination';
  if (pathname.startsWith('/my-destination')) return 'My Destination';
  if (/^\/submissions\/.+\/resubmit/.test(pathname)) return 'Correct & Resubmit';
  if (pathname.startsWith('/submissions')) return 'Submissions';
  if (pathname.startsWith('/notifications')) return 'Notifications';
  if (pathname.startsWith('/account')) return 'Account';
  return 'Dashboard';
}

const initials = (name?: string) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('');

export default function PortalLayout() {
  const { logout, user } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false); // desktop
  const [open, setOpen] = useState(false); // mobile drawer
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <div className={`backdrop${open ? ' show' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />

      <aside id="nav" className={`side${collapsed ? ' collapsed' : ''}${open ? ' open' : ''}`} aria-label="Sidebar">
        <div className="side-brand">
          <div className="side-logo">
            <LogoLoop
              size={34}
              fallback={<MapPinned size={20} aria-hidden="true" color="var(--teal)" />}
              style={{ flexShrink: 0 }}
            />
            <div><strong>BiliRoute</strong><span className="sub">Stakeholder Portal</span></div>
          </div>
          <button type="button" className="icon-btn collapse-btn" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>

        <nav className="side-nav" aria-label="Main">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="nav-link" title={collapsed ? label : undefined} onClick={() => setOpen(false)}>
              <Icon size={20} aria-hidden="true" /><span className="nav-text">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="side-foot">
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">{initials(user?.fullName)}</span>
            <div className="user-meta"><b>{user?.fullName}</b><small>{user?.role}</small></div>
          </div>
          <button type="button" className="icon-btn logout-btn" onClick={() => setConfirmLogout(true)} aria-label="Log out" title="Log out"><LogOut size={18} /></button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-header">
          <div className="row" style={{ gap: '.75rem', flexWrap: 'nowrap' }}>
            <button type="button" className="icon-btn menu-btn" style={{ color: 'var(--navy-blue)' }} onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="nav"><Menu size={22} /></button>
            <div>
              <h2>{pageTitle(pathname)}</h2>
              <span className="subtitle">Biliran Tourism Office · Stakeholder Portal</span>
            </div>
          </div>
          <div className="header-right">
            <NotificationBell />
            <span className="avatar header-user" aria-hidden="true" title={user?.fullName}>{initials(user?.fullName)}</span>
          </div>
        </header>
        <main id="main" className="app-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      {confirmLogout && (
        <ConfirmDialog title="Log out?" confirmLabel="Log out" onConfirm={logout} onCancel={() => setConfirmLogout(false)}>
          <p>You will need to log in again to continue.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
