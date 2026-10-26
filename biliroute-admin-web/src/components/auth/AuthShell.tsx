import React from 'react';
import { MapPin, ShieldCheck } from 'lucide-react';
import { LogoLoop } from '../common/LogoLoop';

/**
 * Shared chrome for every admin auth screen (login, forgot password): the Sambawan Island photo
 * background, readability scrim, top brand bar, left marketing panel, bottom-left location badge,
 * and a centered card slot. Keeps every auth screen visually identical without duplicating this
 * markup per page.
 */
export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100vw',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        backgroundImage: "url('/sambawan.jpg')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        overflow: 'hidden',
      }}
    >
      {/* Readability scrim */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(10,46,115,0.70) 0%, rgba(10,46,115,0.45) 45%, rgba(10,46,115,0.65) 100%)',
        }}
      />

      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '1.75rem 2.5rem 0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <LogoLoop size={44} fallback={<ShieldCheck size={24} color="#15C6D9" />} />
          <div>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#FFFFFF', lineHeight: 1.1 }}>BiliRoute</div>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.75)' }}>Biliran Tourism Office</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '1.5rem', fontSize: '0.72rem', letterSpacing: '0.12em', color: 'rgba(255,255,255,0.7)', fontWeight: 600, textTransform: 'uppercase' }}>
          <span>Explore</span>
          <span>/</span>
          <span>Connect</span>
          <span>/</span>
          <span>Support</span>
        </div>
      </div>

      {/* ── Main content — card centered, marketing panel floats independently ── */}
      <div style={{ position: 'relative', zIndex: 1, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem 2.5rem' }}>
        <div className="auth-marketing-panel" style={{ position: 'absolute', left: '2.5rem', top: '50%', transform: 'translateY(-50%)', maxWidth: '420px', color: '#FFFFFF' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.18em', color: '#5EEAD4', marginBottom: '0.75rem' }}>
            ADMIN PORTAL
          </div>
          <h1 style={{ fontSize: '2.5rem', fontWeight: 800, lineHeight: 1.1, margin: 0 }}>
            Together for a<br />
            <span style={{ fontStyle: 'italic', color: '#5EEAD4' }}>Stronger Biliran</span>
          </h1>
          <p style={{ fontSize: '0.95rem', color: 'rgba(255,255,255,0.85)', marginTop: '1.25rem', lineHeight: 1.6 }}>
            Manage destinations, routes, and tourism data. Keep Biliran's information accurate for
            every traveler.
          </p>
          <div style={{ width: '40px', height: '2px', backgroundColor: '#15C6D9', marginTop: '1.5rem' }} />
        </div>

        {children}
      </div>

      {/* ── Bottom-left location badge ──────────────────────────────────── */}
      <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0 2.5rem 1.75rem', color: '#FFFFFF' }}>
        <MapPin size={16} color="rgba(255,255,255,0.8)" />
        <div style={{ lineHeight: 1.3 }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>Sambawan Island</div>
          <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.75)' }}>Biliran, Philippines</div>
        </div>
      </div>
    </div>
  );
};

export const authCardStyle: React.CSSProperties = {
  maxWidth: '420px',
  width: '100%',
  backgroundColor: 'rgba(255,255,255,0.92)',
  backdropFilter: 'blur(14px)',
  borderRadius: '18px',
  boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
  padding: '2.25rem',
};

export const authInputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.75rem 1rem 0.75rem 2.75rem',
  borderRadius: '8px',
  border: '1px solid #CBD5E1',
  fontSize: '0.9rem',
  outline: 'none',
  backgroundColor: '#F8FAFC',
};
