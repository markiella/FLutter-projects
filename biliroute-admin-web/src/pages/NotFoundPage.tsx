import React from 'react';
import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';

export const NotFoundPage: React.FC = () => {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '80vh',
        padding: '2rem',
      }}
    >
      <div className="admin-card" style={{ textAlign: 'center', maxWidth: '440px', width: '100%', padding: '3rem 2rem' }}>
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: '#EFF6FF',
            color: '#1458D4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem',
          }}
        >
          <Compass size={32} />
        </div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0F172A', margin: '0 0 0.5rem' }}>
          404 - Page Not Found
        </h1>
        <p style={{ fontSize: '0.9rem', color: '#64748B', margin: '0 0 1.75rem' }}>
          The administrative route you requested does not exist or has been relocated.
        </p>
        <Link
          to="/dashboard"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            backgroundColor: '#1458D4',
            color: '#FFFFFF',
            borderRadius: '8px',
            padding: '0.625rem 1.25rem',
            fontSize: '0.875rem',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          <Home size={18} />
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
};
