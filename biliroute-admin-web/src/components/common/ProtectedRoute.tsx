import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldCheck, AlertOctagon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading, user, logout } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          width: '100vw',
          backgroundColor: '#0A2E73',
          color: '#FFFFFF',
          fontFamily: 'var(--font-family, system-ui, sans-serif)',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '14px',
            backgroundColor: 'rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#15C6D9',
            marginBottom: '1.25rem',
            boxShadow: '0 0 20px rgba(21, 198, 217, 0.25)',
          }}
        >
          <ShieldCheck size={32} />
        </div>
        <div
          style={{
            width: '36px',
            height: '36px',
            border: '3px solid rgba(255, 255, 255, 0.2)',
            borderTopColor: '#15C6D9',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
            marginBottom: '1rem',
          }}
        />
        <p style={{ fontWeight: 600, fontSize: '0.95rem', color: '#CBD5E1', margin: 0 }}>
          Authenticating BiliRoute Admin Session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user && user.role !== 'admin') {
    logout();
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          backgroundColor: '#F0F4F8',
          padding: '2rem',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: '#FEF2F2',
            color: '#EF4444',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1rem',
          }}
        >
          <AlertOctagon size={32} />
        </div>
        <h2 style={{ color: '#0F172A', fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem' }}>
          Access Denied
        </h2>
        <p style={{ color: '#64748B', maxWidth: '440px', margin: '0 0 1.5rem', fontSize: '0.9rem' }}>
          Administrator access required. Your account does not have access to the BiliRoute Admin Portal.
        </p>
        <a
          href="/login"
          style={{
            backgroundColor: '#1458D4',
            color: '#FFFFFF',
            borderRadius: '8px',
            padding: '0.625rem 1.25rem',
            fontWeight: 600,
            textDecoration: 'none',
            fontSize: '0.875rem',
          }}
        >
          Back to Sign In
        </a>
      </div>
    );
  }

  return <>{children}</>;
};
