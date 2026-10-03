import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorFallbackProps {
  error?: Error | null;
  resetErrorBoundary?: () => void;
}

export const ErrorFallback: React.FC<ErrorFallbackProps> = ({ error, resetErrorBoundary }) => {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '80vh',
      padding: '2rem',
      backgroundColor: '#F0F4F8'
    }}>
      <div style={{
        maxWidth: '520px',
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: '12px',
        border: '1px solid #E2E8F0',
        boxShadow: '0 10px 25px -5px rgba(10, 46, 115, 0.08)',
        padding: '2.5rem',
        textAlign: 'center'
      }}>
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          backgroundColor: '#FEF2F2',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 1.25rem',
          color: '#EF4444'
        }}>
          <AlertTriangle size={28} />
        </div>

        <h2 style={{
          fontSize: '1.25rem',
          fontWeight: 700,
          color: '#0F172A',
          margin: '0 0 0.5rem'
        }}>
          An Unhandled Application Error Occurred
        </h2>

        <p style={{
          fontSize: '0.9rem',
          color: '#64748B',
          margin: '0 0 1.5rem',
          lineHeight: '1.5'
        }}>
          The BiliRoute Admin Portal encountered an unexpected UI exception.
          {error?.message && (
            <span style={{ display: 'block', marginTop: '0.5rem', fontWeight: 500, color: '#DC2626' }}>
              Error: {error.message}
            </span>
          )}
        </p>

        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={resetErrorBoundary || (() => window.location.reload())}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              backgroundColor: '#1458D4',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '0.625rem 1.25rem',
              fontWeight: 600,
              fontSize: '0.875rem',
              cursor: 'pointer',
              transition: 'background-color 0.2s'
            }}
          >
            <RefreshCw size={16} />
            Reload Portal
          </button>
        </div>
      </div>
    </div>
  );
};
