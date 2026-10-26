import { useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { services } from '../api/api.ts';
import { ApiError } from '../lib/errors.ts';
import PasswordInput from '../components/common/PasswordInput.tsx';
import { ErrorBanner } from '../components/common/ui.tsx';
import { LogoLoop } from '../components/common/LogoLoop.tsx';
import { AuthShell, authCardStyle, authInputStyle } from '../components/auth/AuthShell.tsx';

// Uses the EXISTING password-reset OTP flow (POST /auth/forgot-password → /auth/reset-password).
// The OTP is never stored or logged; it lives only in this form's state.
export default function SetPasswordPage() {
  const [step, setStep] = useState<'email' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const guarded = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.fieldErrors[0]?.message ?? e.message : 'Something went wrong.'); }
    finally { lock.current = false; setBusy(false); }
  };

  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { setError('Enter the email address of your stakeholder account.'); return; }
    void guarded(async () => { await services.forgotPassword(email.trim()); setStep('reset'); });
  };

  // The onboarding email from the admin already carries a valid reset code; requesting another would replace it.
  const useExisting = () => {
    if (!email.trim()) { setError('Enter the email address of your stakeholder account.'); return; }
    setError(null); setStep('reset');
  };

  const reset = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) { setError('Enter the 6-digit code from your email.'); return; }
    if (pw.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (pw !== pw2) { setError('Passwords do not match.'); return; }
    void guarded(async () => { await services.resetPassword(email.trim(), otp.trim(), pw); setPw(''); setPw2(''); setOtp(''); setStep('done'); });
  };

  const linkBtnStyle: CSSProperties = { background: 'none', border: 'none', color: '#1458D4', fontWeight: 600, cursor: 'pointer', padding: 0, fontSize: '0.82rem' };

  return (
    <AuthShell>
      <div className="fade-in" style={authCardStyle}>
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem' }}>
            <LogoLoop size={44} fallback={<ShieldCheck size={22} color="#0F2C5C" />} />
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.1 }}>BiliRoute</div>
              <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.12em', color: '#1458D4' }}>STAKEHOLDER PORTAL</div>
            </div>
          </div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0F172A', margin: '0 0 0.35rem' }}>Set or Reset Password</h2>
          <p style={{ fontSize: '0.85rem', color: '#64748B', margin: 0, lineHeight: 1.5 }}>
            {step === 'email' && 'Enter the email the Tourism Office registered for you. We will email a 6-digit code.'}
            {step === 'reset' && 'Enter the code and choose a new password.'}
            {step === 'done' && 'Your password has been updated.'}
          </p>
        </div>

        {error && <div style={{ marginBottom: '1.1rem' }}><ErrorBanner message={error} /></div>}
        {notice && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', backgroundColor: '#ECFDF5', border: '1px solid #6EE7B7', color: '#065F46', borderRadius: '8px', padding: '0.875rem', fontSize: '0.85rem', marginBottom: '1.1rem' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{notice}</span>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={sendCode} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label htmlFor="e" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                Email
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input id="e" type="email" autoComplete="username" value={email} onChange={(ev) => setEmail(ev.target.value)} style={authInputStyle} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button className="btn" type="submit" disabled={busy} style={{ flex: 1 }}>{busy ? 'Sending…' : 'Send code'}</button>
              <button className="btn secondary" type="button" disabled={busy} onClick={useExisting} style={{ flex: 1 }}>I already have a code</button>
            </div>
            <p style={{ fontSize: '0.78rem', color: '#94A3B8', lineHeight: 1.5, margin: 0 }}>
              Just registered by the Tourism Office? Your setup email already contains a code — choose "I already have a code" instead of requesting another one (a new code replaces the old one).
            </p>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={reset} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <p style={{ fontSize: '0.8rem', color: '#64748B', margin: 0 }}>If that email belongs to an account, a code was sent. Enter it with your new password.</p>
            <div>
              <label htmlFor="otp" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                6-digit code
              </label>
              <div style={{ position: 'relative' }}>
                <KeyRound size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(ev) => setOtp(ev.target.value)} style={authInputStyle} />
              </div>
            </div>
            <div>
              <label htmlFor="p1" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                New password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', zIndex: 1 }} />
                <PasswordInput id="p1" autoComplete="new-password" value={pw} onChange={(ev) => setPw(ev.target.value)} style={{ ...authInputStyle, paddingRight: '2.75rem' }} />
              </div>
              <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>At least 6 characters.</span>
            </div>
            <div>
              <label htmlFor="p2" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
                Confirm new password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', zIndex: 1 }} />
                <PasswordInput id="p2" autoComplete="new-password" value={pw2} onChange={(ev) => setPw2(ev.target.value)} style={{ ...authInputStyle, paddingRight: '2.75rem' }} />
              </div>
            </div>
            <button className="btn" type="submit" disabled={busy} style={{ justifyContent: 'center', padding: '0.875rem', fontSize: '0.95rem' }}>
              {busy ? 'Saving…' : 'Set password'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button type="button" disabled={busy} onClick={() => void guarded(async () => { await services.forgotPassword(email.trim()); setOtp(''); setNotice('A new code was sent. Older codes no longer work.'); })} style={linkBtnStyle}>
                Send a new code
              </button>
              <button type="button" disabled={busy} onClick={() => { setStep('email'); setError(null); }} style={linkBtnStyle}>
                Back
              </button>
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
}
