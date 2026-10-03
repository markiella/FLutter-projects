import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapPinned } from 'lucide-react';
import { services } from '../api/api.ts';
import { ApiError } from '../lib/errors.ts';
import PasswordInput from '../components/common/PasswordInput.tsx';
import { ErrorBanner } from '../components/common/ui.tsx';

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

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-head">
          <div className="brand-mark"><MapPinned size={32} aria-hidden="true" /></div>
          <h1>Set or reset password</h1>
          <p>BiliRoute Stakeholder Portal</p>
        </div>
        {error && <div style={{ marginBottom: '1rem' }}><ErrorBanner message={error} /></div>}
        {notice && <div className="banner ok" role="status" style={{ marginBottom: '1rem' }}>{notice}</div>}

        {step === 'email' && (
          <form onSubmit={sendCode} noValidate>
            <p className="muted">Enter the email the Tourism Office registered for you. We will email a 6-digit code.</p>
            <div className="field">
              <label htmlFor="e">Email</label>
              <input id="e" type="email" autoComplete="username" value={email} onChange={(ev) => setEmail(ev.target.value)} />
            </div>
            <div className="row">
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
              <button className="btn secondary" type="button" disabled={busy} onClick={useExisting}>I already have a code</button>
            </div>
            <p className="hint muted small" style={{ marginTop: '.75rem' }}>
              Just registered by the Tourism Office? Your setup email already contains a code — choose “I already have a code” instead of requesting another one (a new code replaces the old one).
            </p>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={reset} noValidate>
            <p className="muted">If that email belongs to an account, a code was sent. Enter it with your new password.</p>
            <div className="field">
              <label htmlFor="otp">6-digit code</label>
              <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(ev) => setOtp(ev.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="p1">New password</label>
              <PasswordInput id="p1" autoComplete="new-password" value={pw} onChange={(ev) => setPw(ev.target.value)} />
              <span className="hint">At least 6 characters.</span>
            </div>
            <div className="field">
              <label htmlFor="p2">Confirm new password</label>
              <PasswordInput id="p2" autoComplete="new-password" value={pw2} onChange={(ev) => setPw2(ev.target.value)} />
            </div>
            <div className="row">
              <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'}</button>
              <button className="btn secondary" type="button" disabled={busy} onClick={() => void guarded(async () => { await services.forgotPassword(email.trim()); setOtp(''); setNotice('A new code was sent. Older codes no longer work.'); })}>Send a new code</button>
              <button className="btn secondary" type="button" disabled={busy} onClick={() => { setStep('email'); setError(null); }}>Back</button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div className="banner ok" role="status">Your password was updated. <Link to="/login">Log in</Link></div>
        )}
        {step !== 'done' && <p className="small" style={{ marginTop: '1rem' }}><Link to="/login">Back to log in</Link></p>}
      </div>
    </div>
  );
}
