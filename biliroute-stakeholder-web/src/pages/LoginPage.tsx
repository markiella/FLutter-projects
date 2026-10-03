import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { MapPinned } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ApiError, isSuspendedError } from '../lib/errors.ts';
import PasswordInput from '../components/common/PasswordInput.tsx';
import { ErrorBanner } from '../components/common/ui.tsx';

export default function LoginPage() {
  const { user, login, notice, clearNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (lock.current) return;
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    lock.current = true; setBusy(true); setError(null); clearNotice();
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (isSuspendedError(err)) setError('This account has been suspended. Please contact the Tourism Office.');
      else if (err instanceof ApiError && err.status === 401) setError('Incorrect email or password.');
      else setError(err instanceof ApiError ? err.message : 'Login failed.');
    } finally { lock.current = false; setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-head">
          <div className="brand-mark"><MapPinned size={32} aria-hidden="true" /></div>
          <h1>BiliRoute Stakeholder</h1>
          <p>Manage your destination. Changes are reviewed by the Tourism Office before they are published.</p>
        </div>
        {notice === 'expired' && <div className="banner warn" role="status" style={{ marginBottom: '1rem' }}>Your session expired. Please log in again.</div>}
        {notice === 'suspended' && <div className="banner error" role="alert" style={{ marginBottom: '1rem' }}>This account has been suspended. Please contact the Tourism Office.</div>}
        {error && <div style={{ marginBottom: '1rem' }}><ErrorBanner message={error} /></div>}
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center' }}>{busy ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="small" style={{ marginTop: '1rem' }}>
          First time here, or forgot your password? <Link to="/set-password">Set or reset your password</Link>
        </p>
      </div>
    </div>
  );
}
