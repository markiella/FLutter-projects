import React, { useState, useEffect, useCallback } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  MapPin,
  ClipboardCheck,
  Navigation,
  Bus,
  Calendar,
  AlertTriangle,
  Sliders,
  FileText,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Activity,
  User as UserIcon,
  UserCog,
  FileCheck,
  MapPinned,
  PartyPopper,
  Star,
  LifeBuoy,
  Flag,
  Anchor,
  Waypoints,
  HeartPulse,
  Receipt,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../api/client';
import { NotificationBell } from '../components/notifications/NotificationBell';
import { LogoLoop } from '../components/common/LogoLoop';

interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} /> },
  { path: '/destinations', label: 'Destinations', icon: <MapPin size={20} /> },
  { path: '/field-surveys', label: 'Field Surveys', icon: <ClipboardCheck size={20} /> },
  { path: '/stakeholders', label: 'Stakeholders', icon: <UserCog size={20} /> },
  { path: '/destination-review', label: 'Destination Review', icon: <FileCheck size={20} /> },
  { path: '/routes', label: 'Routes', icon: <Navigation size={20} /> },
  { path: '/sea-lanes', label: 'Sea Lanes', icon: <Anchor size={20} /> },
  { path: '/road-network', label: 'Road Network', icon: <Waypoints size={20} /> },
  { path: '/starting-points', label: 'Starting Points', icon: <MapPinned size={20} /> },
  { path: '/fares', label: 'Fares', icon: <Receipt size={20} /> },
  { path: '/providers', label: 'Transport Providers', icon: <Bus size={20} /> },
  { path: '/schedules', label: 'Schedules', icon: <Calendar size={20} /> },
  { path: '/advisories', label: 'Advisories', icon: <AlertTriangle size={20} /> },
  { path: '/events', label: 'Events', icon: <PartyPopper size={20} /> },
  { path: '/reviews', label: 'Reviews', icon: <Star size={20} /> },
  { path: '/support-content', label: 'Support Content', icon: <LifeBuoy size={20} /> },
  { path: '/issue-reports', label: 'Issue Reports', icon: <Flag size={20} /> },
  { path: '/recommendation-settings', label: 'Recommendation Weights', icon: <Sliders size={20} /> },
  { path: '/data-health', label: 'Data Health', icon: <HeartPulse size={20} /> },
  { path: '/audit-logs', label: 'Audit Logs', icon: <FileText size={20} /> },
];

export const AdminLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Test backend connectivity periodically, plus immediately whenever the tab regains focus
  // (e.g. the admin switched back after restarting the backend) or the status pill is clicked.
  useEffect(() => {
    let isMounted = true;
    const checkHealth = async () => {
      try {
        await apiClient.get('/health');
        if (isMounted) setApiConnected(true);
      } catch {
        if (isMounted) setApiConnected(false);
      }
    };

    checkHealth();
    const interval = setInterval(checkHealth, 10000);
    const onFocus = () => checkHealth();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  const recheckHealth = useCallback(() => {
    setApiConnected(null);
    apiClient
      .get('/health')
      .then(() => setApiConnected(true))
      .catch(() => setApiConnected(false));
  }, []);

  const activeNavItem = navItems.find((item) => location.pathname.startsWith(item.path));
  const currentPageTitle = activeNavItem ? activeNavItem.label : 'BiliRoute Admin';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden' }}>
      {/* ─── Sidebar ───────────────────────────────────────────────────────── */}
      <aside
        className="no-print"
        style={{
          width: collapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)',
          backgroundColor: 'var(--navy-blue)',
          color: 'var(--text-on-dark)',
          display: 'flex',
          flexDirection: 'column',
          transition: 'width 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          zIndex: 30,
          borderRight: '1px solid rgba(255, 255, 255, 0.08)',
          flexShrink: 0,
        }}
      >
        {/* Brand Header */}
        <div
          style={{
            height: 'var(--header-height)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            padding: collapsed ? '0' : '0 1.25rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          {!collapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <LogoLoop
                size={34}
                fallback={<ShieldCheck size={20} color="var(--teal)" />}
              />
              <div>
                <h1 style={{ fontSize: '1rem', fontWeight: 700, color: '#FFFFFF', lineHeight: 1.1 }}>
                  BiliRoute
                </h1>
                <span style={{ fontSize: '0.675rem', color: 'var(--teal)', letterSpacing: '0.05em', textTransform: 'uppercase', fontWeight: 600 }}>
                  Admin Portal
                </span>
              </div>
            </div>
          )}

          {collapsed && (
            <LogoLoop
              size={36}
              fallback={<ShieldCheck size={22} color="var(--teal)" />}
            />
          )}

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-sidebar)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.375rem',
              borderRadius: '6px',
              transition: 'background-color 0.2s',
            }}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        {/* Navigation Items List */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: '1rem 0.5rem' }}>
          <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {navItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  style={({ isActive }) => ({
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.875rem',
                    padding: collapsed ? '0.75rem 0' : '0.675rem 0.875rem',
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    borderRadius: '8px',
                    color: isActive ? '#FFFFFF' : 'var(--text-sidebar)',
                    backgroundColor: isActive ? 'var(--navy-active)' : 'transparent',
                    textDecoration: 'none',
                    fontSize: '0.875rem',
                    fontWeight: isActive ? 600 : 400,
                    transition: 'all 0.15s ease',
                    borderLeft: isActive ? '3px solid var(--teal)' : '3px solid transparent',
                  })}
                  title={collapsed ? item.label : undefined}
                >
                  <span style={{ color: location.pathname.startsWith(item.path) ? 'var(--teal)' : 'inherit', display: 'flex' }}>
                    {item.icon}
                  </span>
                  {!collapsed && <span style={{ whiteSpace: 'nowrap' }}>{item.label}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* Sidebar Footer User Info */}
        <div
          style={{
            padding: collapsed ? '0.75rem 0' : '1rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            backgroundColor: 'rgba(0, 0, 0, 0.15)',
          }}
        >
          {!collapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', overflow: 'hidden' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--royal-blue)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  flexShrink: 0,
                }}
              >
                <UserIcon size={16} />
              </div>
              <div style={{ overflow: 'hidden' }}>
                <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#FFFFFF', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user?.fullName || 'Administrator'}
                </p>
                <p style={{ fontSize: '0.7rem', color: 'var(--teal)', margin: 0, whiteSpace: 'nowrap', textTransform: 'capitalize' }}>
                  {user?.role || 'admin'}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#EF4444',
              cursor: 'pointer',
              padding: '0.5rem',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      {/* ─── Main Content Wrapper ────────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Top Header Bar */}
        <header
          className="no-print"
          style={{
            height: 'var(--header-height)',
            backgroundColor: 'var(--card-bg)',
            borderBottom: '1px solid var(--card-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 2rem',
            flexShrink: 0,
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.02)',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {currentPageTitle}
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Biliran Tourism Office Management System
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <NotificationBell />
            {/* Backend API Connection Status Indicator — click to force an immediate recheck */}
            <button
              type="button"
              onClick={recheckHealth}
              title="Click to recheck connection"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                backgroundColor: apiConnected ? 'var(--status-success-bg)' : apiConnected === false ? 'var(--status-danger-bg)' : 'var(--status-warning-bg)',
                color: apiConnected ? 'var(--status-success)' : apiConnected === false ? 'var(--status-danger)' : 'var(--status-warning)',
                border: `1px solid ${apiConnected ? 'rgba(16, 185, 129, 0.25)' : apiConnected === false ? 'rgba(239, 68, 68, 0.25)' : 'rgba(245, 158, 11, 0.25)'}`,
                cursor: 'pointer',
              }}
            >
              <Activity size={14} className={apiConnected === null ? 'fade-in' : undefined} />
              <span>
                {apiConnected ? 'System Online' : apiConnected === false ? 'System Offline' : 'Connecting...'}
              </span>
            </button>
          </div>
        </header>

        {/* Scrollable View Area */}
        <main style={{ flex: 1, overflowY: 'auto', padding: '2rem', backgroundColor: 'var(--content-bg)' }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
};
