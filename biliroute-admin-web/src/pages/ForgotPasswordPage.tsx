import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { authApi } from '../api/auth.api';
import { LogoLoop } from '../components/common/LogoLoop';
import { AuthShell, authCardStyle, authInputStyle } from '../components/auth/AuthShell';

type Step = 'email' | 'reset' | 'done';

// Uses the same role-agnostic password-reset OTP flow the stakeholder portal uses
// (POST /auth/forgot-password → /auth/reset-password) — see auth.api.ts.
export const ForgotPasswordPage: React.FC = () => {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const guarded = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const sendCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Enter your administrator email address.');
      return;
    }
    void guarded(async () => {
      await authApi.forgotPassword(email);
      setStep('reset');
    });
  };

  const resendCode = () => {
    void guarded(async () => {
      await authApi.forgotPassword(email);
      setOtp('');
      setNotice('A new code was sent. Older codes no longer work.');
    });
  };

  const reset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (pw.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (pw !== pw2) {
      setError('Passwords do not match.');
      return;
    }
    void guarded(async () => {
      await authApi.resetPassword(email, otp, pw);
      setPw('');
      setPw2('');
      setOtp('');
      setStep('done');
    });
  };

  return (
    <AuthShell>
      <div className="fade-in" style={authCardStyle}>
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem' }}>
            <LogoLoop size={44} fallback={<ShieldCheck size={22} color="#0F2C5C" />} />
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.1 }}>BiliRoute</div>
              <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.12em', color: '#1458D4' }}>ADMIN PORTAL</div>
            </div>
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0F172A', margin: '0 0 0.35rem' }}>Reset Password</h2>
          <p style={{ fontSize: '0.85rem', color: '#64748B', margin: 0, lineHeight: 1.5 }}>
            {step === 'email' && "Enter your administrator email. We'll send a 6-digit code."}
            {step === 'reset' && 'Enter the code and choose a new password.'}
            {step === 'done' && 'Your password has been updated.'}
          </p>
        </div>

        {error && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', padding: '0.875rem', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', backgroundColor: '#ECFDF5', border: '1px solid #6EE7B7', color: '#065F46', borderRadius: '8px', padding: '0.875rem', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{notice}</span>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={sendCode} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label htmlFor="email" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                Email Address
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@biliroute.com"
                  disabled={busy}
                  style={authInputStyle}
                />
              </div>
            </div>
            <button type="submit" disabled={busy} style={submitBtnStyle(busy)}>
              {busy ? 'Sending…' : 'Send Code'}
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={reset} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label htmlFor="otp" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                6-digit code
              </label>
              <div style={{ position: 'relative' }}>
                <KeyRound size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input
                  id="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  disabled={busy}
                  style={authInputStyle}
                />
              </div>
            </div>
            <div>
              <label htmlFor="pw" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                New password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input
                  id="pw"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  disabled={busy}
                  style={{ ...authInputStyle, paddingRight: '2.75rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 0, cursor: 'pointer', color: '#64748B', display: 'flex', padding: '0.35rem' }}
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>At least 6 characters.</span>
            </div>
            <div>
              <label htmlFor="pw2" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                Confirm new password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input
                  id="pw2"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={pw2}
                  onChange={(e) => setPw2(e.target.value)}
                  disabled={busy}
                  style={authInputStyle}
                />
              </div>
            </div>
            <button type="submit" disabled={busy} style={submitBtnStyle(busy)}>
              {busy ? 'Saving…' : 'Set Password'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
              <button type="button" onClick={resendCode} disabled={busy} style={linkBtnStyle}>Send a new code</button>
              <button type="button" onClick={() => { setStep('email'); setError(null); }} disabled={busy} style={linkBtnStyle}>Back</button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', backgroundColor: '#ECFDF5', border: '1px solid #6EE7B7', color: '#065F46', borderRadius: '8px', padding: '0.875rem', fontSize: '0.85rem' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>Your password was updated. <Link to="/login" style={{ color: '#065F46', fontWeight: 700 }}>Log in</Link></span>
          </div>
        )}

        {step !== 'done' && (
          <p style={{ fontSize: '0.82rem', color: '#64748B', marginTop: '1.1rem', textAlign: 'center' }}>
            <Link to="/login" style={{ color: '#1458D4', fontWeight: 600 }}>Back to log in</Link>
          </p>
        )}
      </div>
    </AuthShell>
  );
};

function submitBtnStyle(busy: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    backgroundColor: '#1458D4',
    color: '#FFFFFF',
    border: 'none',
    borderRadius: '8px',
    padding: '0.875rem',
    fontSize: '0.95rem',
    fontWeight: 600,
    cursor: busy ? 'not-allowed' : 'pointer',
    opacity: busy ? 0.75 : 1,
  };
}

const linkBtnStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: '#1458D4',
  fontWeight: 600,
  cursor: 'pointer',
  padding: 0,
};
