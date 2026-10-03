import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  Navigation,
  Bus,
  ClipboardCheck,
  AlertTriangle,
  Users,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Activity,
  AlertCircle,
  Calendar,
  FileText,
  Sliders,
} from 'lucide-react';
import { adminApi } from '../api/admin.api';
import type { AdminStats, AuditLog } from '../types';

export const DashboardPage: React.FC = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [statsData, logsData] = await Promise.all([
        adminApi.getAdminStats(),
        adminApi.getRecentAuditLogs(5).catch(() => []),
      ]);

      setStats(statsData);
      setRecentLogs(logsData);
      setLastUpdated(new Date());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const formatActionName = (action: string): string => {
    return action
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());
  };

  const formatDate = (isoString: string): string => {
    try {
      const date = new Date(isoString);
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Top Title & Refresh Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            System Dashboard
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Real-time overview of Biliran Province tourism data and field operations.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          {lastUpdated && !loading && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={fetchDashboardData}
            disabled={loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#FFFFFF',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              padding: '0.5rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
              cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: 'var(--card-shadow)',
              transition: 'background-color 0.2s',
            }}
          >
            <RefreshCw size={16} className={loading ? 'fade-in' : undefined} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            {loading ? 'Refreshing...' : 'Refresh Stats'}
          </button>
        </div>
      </div>

      {/* Error Alert View with Retry Button */}
      {error && (
        <div
          style={{
            padding: '1.25rem',
            backgroundColor: 'var(--status-danger-bg)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '12px',
            color: '#991B1B',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertCircle size={22} style={{ color: 'var(--status-danger)', flexShrink: 0 }} />
            <div>
              <strong style={{ display: 'block', fontSize: '0.95rem' }}>Unable to load dashboard statistics</strong>
              <span style={{ fontSize: '0.85rem', color: '#7F1D1D' }}>{error}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchDashboardData}
            style={{
              backgroundColor: 'var(--status-danger)',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '0.5rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Retry Connection
          </button>
        </div>
      )}

      {/* Loading Skeletons vs KPI Cards Grid */}
      {loading && !stats ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="admin-card" style={{ height: '120px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ width: '40%', height: '14px', backgroundColor: '#E2E8F0', borderRadius: '4px' }} />
              <div style={{ width: '60%', height: '32px', backgroundColor: '#CBD5E1', borderRadius: '6px' }} />
              <div style={{ width: '80%', height: '12px', backgroundColor: '#E2E8F0', borderRadius: '4px' }} />
            </div>
          ))}
        </div>
      ) : (
        stats && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
            {/* 1. Destinations Card */}
            <div className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Destinations
                  </span>
                  <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                    {stats.destinations.total}
                  </h2>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: 'rgba(21, 198, 217, 0.12)', color: 'var(--teal)', borderRadius: '12px' }}>
                  <MapPin size={24} />
                </div>
              </div>
              <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="badge badge-success">{stats.destinations.published} Published</span>
                <span className="badge badge-info">{stats.destinations.fieldVerified} Verified</span>
              </div>
            </div>

            {/* 2. Active Routes Card */}
            <div className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Active Routes
                  </span>
                  <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                    {stats.routes.active}
                  </h2>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: 'rgba(20, 88, 212, 0.12)', color: 'var(--royal-blue)', borderRadius: '12px' }}>
                  <Navigation size={24} />
                </div>
              </div>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Multi-modal land & sea transit options
              </p>
            </div>

            {/* 3. Verified Transport Providers Card */}
            <div className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Verified Providers
                  </span>
                  <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                    {stats.providers.verified}
                  </h2>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: 'rgba(16, 185, 129, 0.12)', color: 'var(--status-success)', borderRadius: '12px' }}>
                  <Bus size={24} />
                </div>
              </div>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Boat charters, vans & Habal-Habal operators
              </p>
            </div>

            {/* 4. Pending Field Surveys Card */}
            <div className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Pending Surveys
                  </span>
                  <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                    {stats.fieldSurveys.pendingReview}
                  </h2>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: 'rgba(139, 92, 246, 0.12)', color: '#8B5CF6', borderRadius: '12px' }}>
                  <ClipboardCheck size={24} />
                </div>
              </div>
              <div style={{ marginTop: '0.75rem' }}>
                <span className="badge badge-warning">Requires Review</span>
              </div>
            </div>

            {/* 5. Active Advisories Card */}
            <div className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Active Advisories
                  </span>
                  <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                    {stats.advisories.active}
                  </h2>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: 'rgba(245, 158, 11, 0.12)', color: 'var(--status-warning)', borderRadius: '12px' }}>
                  <AlertTriangle size={24} />
                </div>
              </div>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Active weather & travel hazard alerts
              </p>
            </div>

            {/* 6. Registered Tourists Card */}
            <div className="admin-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Registered Tourists
                  </span>
                  <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                    {stats.users.tourists}
                  </h2>
                </div>
                <div style={{ padding: '0.75rem', backgroundColor: 'rgba(6, 182, 212, 0.12)', color: '#06B6D4', borderRadius: '12px' }}>
                  <Users size={24} />
                </div>
              </div>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Mobile tourist app accounts
              </p>
            </div>
          </div>
        )
      )}

      {/* Verification Pipeline Visualizer */}
      {stats && (
        <div className="admin-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Destination Field Verification Pipeline
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
                Audit workflow status from primary research to public mobile app release.
              </p>
            </div>
            <Link
              to="/destinations"
              style={{
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--royal-blue)',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '0.25rem',
              }}
            >
              Manage Destinations <ArrowRight size={14} />
            </Link>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            {/* Stage 1 */}
            <div
              style={{
                padding: '1rem',
                backgroundColor: '#F8FAFC',
                borderRadius: '10px',
                border: '1px solid var(--card-border)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.875rem',
              }}
            >
              <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: 'rgba(100, 116, 139, 0.15)', color: '#64748B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <MapPin size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Total Registered</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>{stats.destinations.total}</p>
              </div>
            </div>

            {/* Stage 2 */}
            <div
              style={{
                padding: '1rem',
                backgroundColor: 'var(--status-warning-bg)',
                borderRadius: '10px',
                border: '1px solid rgba(245, 158, 11, 0.25)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.875rem',
              }}
            >
              <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: 'rgba(245, 158, 11, 0.2)', color: 'var(--status-warning)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Clock size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: '#B45309', fontWeight: 600, textTransform: 'uppercase' }}>Pending Review</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: '#92400E', margin: 0 }}>{stats.fieldSurveys.pendingReview}</p>
              </div>
            </div>

            {/* Stage 3 */}
            <div
              style={{
                padding: '1rem',
                backgroundColor: 'var(--status-info-bg)',
                borderRadius: '10px',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.875rem',
              }}
            >
              <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: 'rgba(59, 130, 246, 0.2)', color: 'var(--status-info)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ShieldCheck size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: '#1D4ED8', fontWeight: 600, textTransform: 'uppercase' }}>Field Verified</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: '#1E40AF', margin: 0 }}>{stats.destinations.fieldVerified}</p>
              </div>
            </div>

            {/* Stage 4 */}
            <div
              style={{
                padding: '1rem',
                backgroundColor: 'var(--status-success-bg)',
                borderRadius: '10px',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.875rem',
              }}
            >
              <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: 'rgba(16, 185, 129, 0.2)', color: 'var(--status-success)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle2 size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: '#047857', fontWeight: 600, textTransform: 'uppercase' }}>Published Mobile</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: '#065F46', margin: 0 }}>{stats.destinations.published}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Grid: Quick Actions & Recent Activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
        {/* Quick Module Navigation Actions */}
        <div className="admin-card">
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 1rem' }}>
            Quick Admin Navigation
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
            <Link
              to="/destinations"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <MapPin size={18} style={{ color: 'var(--teal)' }} />
              Destinations
            </Link>

            <Link
              to="/field-surveys"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <ClipboardCheck size={18} style={{ color: '#8B5CF6' }} />
              Field Surveys
            </Link>

            <Link
              to="/routes"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <Navigation size={18} style={{ color: 'var(--royal-blue)' }} />
              Routes
            </Link>

            <Link
              to="/providers"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <Bus size={18} style={{ color: 'var(--status-success)' }} />
              Providers
            </Link>

            <Link
              to="/schedules"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <Calendar size={18} style={{ color: 'var(--status-info)' }} />
              Schedules
            </Link>

            <Link
              to="/advisories"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <AlertTriangle size={18} style={{ color: 'var(--status-warning)' }} />
              Advisories
            </Link>

            <Link
              to="/recommendation-settings"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <Sliders size={18} style={{ color: 'var(--teal)' }} />
              Rec. Weights
            </Link>

            <Link
              to="/audit-logs"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid var(--card-border)',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
            >
              <FileText size={18} style={{ color: '#64748B' }} />
              Audit Logs
            </Link>
          </div>
        </div>

        {/* Recent Activity Preview */}
        <div className="admin-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Recent Activity Trail
            </h3>
            <Link
              to="/audit-logs"
              style={{
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--royal-blue)',
                textDecoration: 'none',
              }}
            >
              View All Logs
            </Link>
          </div>

          {recentLogs.length === 0 ? (
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center', padding: '2rem 0' }}>
              No recent audit trail entries recorded.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {recentLogs.map((log) => (
                <li
                  key={log._id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                    paddingBottom: '0.75rem',
                    borderBottom: '1px solid var(--card-border)',
                  }}
                >
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      backgroundColor: 'rgba(20, 88, 212, 0.1)',
                      color: 'var(--royal-blue)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '2px',
                    }}
                  >
                    <Activity size={14} />
                  </div>
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span style={{ fontSize: '0.825rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {formatActionName(log.action)}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                        {formatDate(log.timestamp)}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.775rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0' }}>
                      {log.entityLabel ? `${log.entityLabel} • ` : ''}By {log.actorName}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
