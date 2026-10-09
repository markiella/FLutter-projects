import React from 'react';
import { createPortal } from 'react-dom';
import { X, FileText, User, Calendar, ShieldCheck, HardDrive } from 'lucide-react';
import type { AuditLog } from '../../types';

interface AuditLogDetailModalProps {
  log: AuditLog | null;
  isOpen: boolean;
  onClose: () => void;
}

const SENSITIVE_KEYS_REGEX = /password|passwordhash|hash|secret|token|jwt|otp|credential|auth/i;

/**
 * Recursively sanitize sensitive keys in object snapshots before rendering
 */

function sanitizeObject(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;

  if (Array.isArray(obj)) {
    return obj.map(sanitizeObject);
  }

  if (typeof obj === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (SENSITIVE_KEYS_REGEX.test(key)) {
        sanitized[key] = '[REDACTED_SECRET]';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = sanitizeObject(value);
      } else {
        sanitized[key] = value;
      }
    }
    return sanitized;
  }

  return obj;
}

export const AuditLogDetailModal: React.FC<AuditLogDetailModalProps> = ({
  log,
  isOpen,
  onClose,
}) => {
  if (!isOpen || !log) return null;

  const actorObj = typeof log.actorId === 'object' && log.actorId !== null ? log.actorId : null;
  const actorName = log.actorName || actorObj?.fullName || 'System Administrator';
  const actorEmail = actorObj?.email || 'N/A';
  const actorRole = actorObj?.role || 'admin';

  const sanitizedPrev = log.previousValue ? sanitizeObject(log.previousValue) : null;
  const sanitizedNew = log.newValue ? sanitizeObject(log.newValue) : null;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(10, 46, 115, 0.5)',
        backdropFilter: 'blur(4px)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        className="fade-in"
        style={{
          width: '100%',
          maxWidth: '780px',
          maxHeight: '90vh',
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--card-border)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            backgroundColor: 'var(--navy-blue)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <FileText size={22} style={{ color: 'var(--teal)' }} />
            <div>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
                Audit Log Record Details
              </h2>
              <code style={{ fontSize: '0.7rem', color: 'var(--text-sidebar)' }}>ID: {log._id}</code>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-sidebar)',
              cursor: 'pointer',
              padding: '0.25rem',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Metadata Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            {/* Actor Info */}
            <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', color: 'var(--royal-blue)', fontWeight: 600, fontSize: '0.85rem' }}>
                <User size={16} /> Actor Information
              </div>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>{actorName}</strong>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{actorEmail}</div>
              <span className="badge badge-neutral" style={{ marginTop: '0.35rem', fontSize: '0.7rem' }}>Role: {actorRole}</span>
            </div>

            {/* Event Info */}
            <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', color: 'var(--royal-blue)', fontWeight: 600, fontSize: '0.85rem' }}>
                <ShieldCheck size={16} /> Action & Target
              </div>
              <span className="badge badge-info" style={{ marginBottom: '0.35rem' }}>{log.action}</span>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Target: <strong>{log.entityLabel || 'N/A'}</strong> ({log.entityType})
              </div>
              <code style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Entity ID: {log.entityId}</code>
            </div>

            {/* Timestamp & IP */}
            <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', color: 'var(--royal-blue)', fontWeight: 600, fontSize: '0.85rem' }}>
                <Calendar size={16} /> Timestamp & IP
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{new Date(log.timestamp).toLocaleString()}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <HardDrive size={12} /> IP: {log.ipAddress || '127.0.0.1'}
              </div>
            </div>
          </div>

          {/* JSON Diff Inspection Section */}
          <div>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
              Snapshot Diff Inspection (Sanitized)
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              {/* Previous Value */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Previous Value Snapshot
                </label>
                <pre
                  style={{
                    backgroundColor: '#0F172A',
                    color: '#94A3B8',
                    padding: '0.875rem',
                    borderRadius: '8px',
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                    maxHeight: '260px',
                    overflowY: 'auto',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    margin: 0,
                  }}
                >
                  {sanitizedPrev ? JSON.stringify(sanitizedPrev, null, 2) : 'No previous state (New Document)'}
                </pre>
              </div>

              {/* New Value */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  New Value Snapshot
                </label>
                <pre
                  style={{
                    backgroundColor: '#0F172A',
                    color: '#38BDF8',
                    padding: '0.875rem',
                    borderRadius: '8px',
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                    maxHeight: '260px',
                    overflowY: 'auto',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    margin: 0,
                  }}
                >
                  {sanitizedNew ? JSON.stringify(sanitizedNew, null, 2) : 'No new state (Deleted Document)'}
                </pre>
              </div>
            </div>
          </div>

          {/* Footer Close Button */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #E2E8F0', paddingTop: '1rem', marginTop: 'auto' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '0.625rem 1.25rem',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.875rem',
                cursor: 'pointer',
              }}
            >
              Close Record
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
