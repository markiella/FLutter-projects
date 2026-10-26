import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Printer,
  BarChart3,
} from 'lucide-react';
import { adminApi } from '../api/admin.api';
import type { AdminAnalytics, AdminStats, AnalyticsCount } from '../types';
import { DestinationsMapCard } from '../components/dashboard/DestinationsMapCard';

export const DashboardPage: React.FC = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [statsData, analyticsData] = await Promise.all([
        adminApi.getAdminStats(),
        adminApi.getAdminAnalytics(),
      ]);

      setStats(statsData);
      setAnalytics(analyticsData);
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

        <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          {lastUpdated && !loading && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            disabled={loading || !analytics}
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
              cursor: loading || !analytics ? 'not-allowed' : 'pointer',
            }}
          >
            <Printer size={16} />
            Print Report
          </button>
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
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Destinations
              </span>
              <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                {stats.destinations.total}
              </h2>
              <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="badge badge-neutral">{stats.destinations.published} Published</span>
                <span className="badge badge-neutral">{stats.destinations.fieldVerified} Verified</span>
              </div>
            </div>

            {/* 2. Active Routes Card */}
            <div className="admin-card">
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Active Routes
              </span>
              <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                {stats.routes.active}
              </h2>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Multi-modal land & sea transit options
              </p>
            </div>

            {/* 3. Verified Transport Providers Card */}
            <div className="admin-card">
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Verified Providers
              </span>
              <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                {stats.providers.verified}
              </h2>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Boat charters, vans & Habal-Habal operators
              </p>
            </div>

            {/* 4. Pending Field Surveys Card */}
            <div className="admin-card">
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Pending Surveys
              </span>
              <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                {stats.fieldSurveys.pendingReview}
              </h2>
              <div style={{ marginTop: '0.75rem' }}>
                <span className="badge badge-neutral">Requires Review</span>
              </div>
            </div>

            {/* 5. Active Advisories Card */}
            <div className="admin-card">
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Active Advisories
              </span>
              <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                {stats.advisories.active}
              </h2>
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Active weather & travel hazard alerts
              </p>
            </div>

            {/* 6. Registered Tourists Card */}
            <div className="admin-card">
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Registered Tourists
              </span>
              <h2 style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.25rem 0' }}>
                {stats.users.tourists}
              </h2>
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
                backgroundColor: '#F8FAFC',
                borderRadius: '10px',
                border: '1px solid var(--card-border)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.875rem',
              }}
            >
              <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: 'rgba(100, 116, 139, 0.15)', color: '#64748B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Clock size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Pending Review</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>{stats.fieldSurveys.pendingReview}</p>
              </div>
            </div>

            {/* Stage 3 */}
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
                <ShieldCheck size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Field Verified</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>{stats.destinations.fieldVerified}</p>
              </div>
            </div>

            {/* Stage 4 */}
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
                <CheckCircle2 size={20} />
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Published Mobile</span>
                <p style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>{stats.destinations.published}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Analytics Report — printable, real aggregates only */}
      {analytics && (
        <div className="admin-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BarChart3 size={20} style={{ color: 'var(--royal-blue)' }} />
                Full Analytics Report
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
                Biliran Tourism Office — generated {new Date(analytics.generatedAt).toLocaleString()}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: 'var(--royal-blue)',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Printer size={16} />
              Print
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
            <ChartCard title="Destinations by Municipality">
              <BarChart rows={analytics.destinationsByMunicipality} />
            </ChartCard>
            <ChartCard title="Destinations by Category">
              <BarChart rows={analytics.destinationsByCategory} />
            </ChartCard>
            <ChartCard title="Transport Mode Usage">
              <BarChart rows={analytics.transportModeUsage} />
            </ChartCard>
            <ChartCard title="Route Searches, Last 7 Days">
              <BarChart rows={analytics.queriesLast7Days.map((r) => ({ label: r.date.slice(5), count: r.count }))} emptyLabel="No route searches logged yet." />
            </ChartCard>

            <ChartCard title="Routes by Type">
              <DonutChart rows={analytics.routesByType} />
            </ChartCard>
            <ChartCard title="Advisories by Severity">
              <DonutChart rows={analytics.advisoriesBySeverity} />
            </ChartCard>
            <ChartCard title="Users by Role">
              <DonutChart rows={analytics.usersByRole} />
            </ChartCard>
            <ChartCard title="Provider Verification">
              <DonutChart rows={analytics.providersByVerification} />
            </ChartCard>
            <ChartCard title="Route Searches by Type">
              <DonutChart rows={analytics.queriesByTransportType} />
            </ChartCard>

            <ChartCard title="Tourist Reviews">
              <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                <GaugeChart value={analytics.reviews.averageRating} max={5} />
                <div>
                  <p style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, lineHeight: 1 }}>
                    {analytics.reviews.averageRating || '—'}
                    {analytics.reviews.averageRating > 0 && <span style={{ fontSize: '1rem', color: 'var(--text-secondary)' }}> / 5</span>}
                  </p>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.35rem 0 0' }}>
                    Average across {analytics.reviews.totalReviews} visible review{analytics.reviews.totalReviews === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
            </ChartCard>
          </div>
        </div>
      )}

      {/* Destinations Map — filterable by listing type, category, and municipality */}
      <DestinationsMapCard />
    </div>
  );
};

const CHART_COLORS = ['#1458D4', '#15C6D9', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444', '#06B6D4', '#64748B', '#EC4899', '#84CC16'];

/** Titled wrapper shared by every chart in the Full Analytics Report. */
const ChartCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div>
    <h4 style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 1rem' }}>
      {title}
    </h4>
    {children}
  </div>
);

/** Vertical bar chart — plain divs (prints cleanly, no canvas/SVG rendering quirks). */
const BarChart: React.FC<{ rows: AnalyticsCount[]; emptyLabel?: string }> = ({ rows, emptyLabel = 'No data yet.' }) => {
  if (rows.length === 0) {
    return <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>{emptyLabel}</p>;
  }

  const max = rows.reduce((m, r) => Math.max(m, r.count), 0) || 1;

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.6rem', height: '170px' }}>
      {rows.map((row, i) => (
        <div key={row.label} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.3rem' }}>{row.count}</span>
          <div
            style={{
              width: '100%',
              maxWidth: '34px',
              height: `${Math.max((row.count / max) * 100, 3)}%`,
              backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
              borderRadius: '4px 4px 0 0',
            }}
          />
          <span
            style={{
              fontSize: '0.68rem',
              color: 'var(--text-secondary)',
              marginTop: '0.4rem',
              textAlign: 'center',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              width: '100%',
            }}
            title={row.label}
          >
            {row.label}
          </span>
        </div>
      ))}
    </div>
  );
};

/** Donut chart — plain SVG stroke segments (vector, prints at full fidelity). */
const DonutChart: React.FC<{ rows: AnalyticsCount[] }> = ({ rows }) => {
  if (rows.length === 0) {
    return <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>No data yet.</p>;
  }

  const total = rows.reduce((s, r) => s + r.count, 0) || 1;
  const radius = 15.915;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
      <svg viewBox="0 0 42 42" width={120} height={120} style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
        <circle cx="21" cy="21" r={radius} fill="transparent" stroke="#F1F5F9" strokeWidth="7" />
        {rows.map((row, i) => {
          const pct = (row.count / total) * 100;
          const dashArray = `${(pct / 100) * circumference} ${circumference}`;
          const dashOffset = -(cumulativePct / 100) * circumference;
          cumulativePct += pct;
          return (
            <circle
              key={row.label}
              cx="21"
              cy="21"
              r={radius}
              fill="transparent"
              stroke={CHART_COLORS[i % CHART_COLORS.length]}
              strokeWidth="7"
              strokeDasharray={dashArray}
              strokeDashoffset={dashOffset}
            />
          );
        })}
      </svg>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, minWidth: '120px' }}>
        {rows.map((row, i) => (
          <li key={row.label} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: CHART_COLORS[i % CHART_COLORS.length], flexShrink: 0 }} />
            <span style={{ color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.label}</span>
            <strong style={{ marginLeft: 'auto', flexShrink: 0 }}>{row.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Semicircular gauge for a single value-over-max metric (the review star average). */
const GaugeChart: React.FC<{ value: number; max: number }> = ({ value, max }) => {
  const pct = Math.max(0, Math.min(1, value / max));
  const radius = 15.915;
  const circumference = 2 * Math.PI * radius;
  const halfCircumference = circumference / 2;

  return (
    <svg viewBox="0 0 42 24" width={110} height={63} style={{ flexShrink: 0, overflow: 'visible' }}>
      <circle
        cx="21" cy="21" r={radius} fill="transparent" stroke="#F1F5F9" strokeWidth="5"
        strokeDasharray={`${halfCircumference} ${circumference}`}
        strokeDashoffset={0}
        transform="rotate(180 21 21)"
      />
      <circle
        cx="21" cy="21" r={radius} fill="transparent" stroke="var(--teal)" strokeWidth="5"
        strokeDasharray={`${pct * halfCircumference} ${circumference}`}
        strokeDashoffset={0}
        strokeLinecap="round"
        transform="rotate(180 21 21)"
      />
    </svg>
  );
};
