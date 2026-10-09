import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, UserPlus } from 'lucide-react';
import { stakeholderApi, type CreateStakeholderPayload } from '../../api/stakeholder.api';

interface StakeholderFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export const StakeholderFormModal: React.FC<StakeholderFormModalProps> = ({ isOpen, onClose, onCreated }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successEmail, setSuccessEmail] = useState<string | null>(null);

  if (!isOpen) return null;

  const reset = () => {
    setFullName('');
    setEmail('');
    setPhoneNumber('');
    setError(null);
    setSuccessEmail(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      setError('Full name and email are required.');
      return;
    }
    try {
      setSubmitting(true);
      setError(null);
      const payload: CreateStakeholderPayload = { fullName: fullName.trim(), email: email.trim() };
      if (phoneNumber.trim()) payload.phoneNumber = phoneNumber.trim();
      await stakeholderApi.createStakeholder(payload);
      setSuccessEmail(email.trim());
      onCreated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create stakeholder account.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed', inset: 0, backgroundColor: 'rgba(10, 46, 115, 0.5)', backdropFilter: 'blur(4px)',
        zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem',
      }}
    >
      <div
        className="fade-in"
        style={{
          width: '100%', maxWidth: '480px', backgroundColor: '#FFFFFF', borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', overflow: 'hidden', border: '1px solid var(--card-border)',
        }}
      >
        <div
          style={{
            padding: '1.25rem 1.5rem', backgroundColor: 'var(--navy-blue)', color: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <UserPlus size={20} style={{ color: 'var(--teal)' }} />
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>New Stakeholder Account</h2>
          </div>
          <button type="button" onClick={handleClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-sidebar)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        {successEmail ? (
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ padding: '0.875rem', backgroundColor: 'var(--status-success-bg)', border: '1px solid rgba(16,185,129,0.3)', color: 'var(--status-success)', borderRadius: '8px', fontSize: '0.875rem' }}>
              Account created for <strong>{successEmail}</strong>. A password-setup code has been emailed to
              them — they will use it with "Forgot Password" to set their own password. No password was
              generated or displayed here.
            </div>
            <button
              type="button"
              onClick={handleClose}
              style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer', alignSelf: 'flex-end' }}
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Create this account only after verifying the stakeholder's identity and destination-related
              information in person at the Tourism Office.
            </p>

            {error && (
              <div style={{ padding: '0.75rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem' }}>
                {error}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-primary)' }}>Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Juan Dela Cruz"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.875rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-primary)' }}>Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="stakeholder@example.com"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.875rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-primary)' }}>Phone Number (optional)</label>
              <input
                type="text"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="09171234567"
                style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.875rem' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={handleClose}
                style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer' }}
              >
                {submitting ? 'Creating...' : 'Create Account'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
};
