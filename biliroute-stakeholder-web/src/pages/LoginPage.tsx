import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ApiError, isSuspendedError } from '../lib/errors.ts';
import PasswordInput from '../components/common/PasswordInput.tsx';
import { ErrorBanner } from '../components/common/ui.tsx';
import { LogoLoop } from '../components/common/LogoLoop.tsx';
import { AuthShell, authCardStyle, authInputStyle } from '../components/auth/AuthShell.tsx';

const REMEMBER_EMAIL_KEY = 'biliroute_stakeholder_remembered_email';

export default function LoginPage() {
  const { user, login, notice, clearNotice } = useAuth();
  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_EMAIL_KEY) || '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (remember) localStorage.setItem(REMEMBER_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBER_EMAIL_KEY);
  }, [remember, email]);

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
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0F172A', margin: '0 0 0.35rem' }}>Welcome Back</h2>
          <p style={{ fontSize: '0.85rem', color: '#64748B', margin: 0, lineHeight: 1.5 }}>
            Sign in to manage your destination information and submissions. Changes are reviewed
            by the Tourism Office before they are published.
          </p>
        </div>

        {notice === 'expired' && <div className="banner warn" role="status" style={{ marginBottom: '1.1rem' }}>Your session expired. Please log in again.</div>}
        {notice === 'suspended' && <div className="banner error" role="alert" style={{ marginBottom: '1.1rem' }}>This account has been suspended. Please contact the Tourism Office.</div>}
        {error && <div style={{ marginBottom: '1.1rem' }}><ErrorBanner message={error} /></div>}

        <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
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
                placeholder="Enter your registered email"
                style={authInputStyle}
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#0F172A', marginBottom: '0.5rem' }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', zIndex: 1 }} />
              <PasswordInput
                id="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                style={{ ...authInputStyle, paddingRight: '2.75rem' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                style={{ accentColor: '#1458D4' }}
              />
              Remember me
            </label>
            <Link to="/set-password" style={{ fontSize: '0.85rem', color: '#1458D4', fontWeight: 600 }}>
              Forgot password?
            </Link>
          </div>

          <button className="btn" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center', padding: '0.875rem', fontSize: '0.95rem' }}>
            {busy ? 'Logging in…' : 'Log In'}
          </button>
        </form>

        <div style={{ marginTop: '1.5rem', display: 'flex', alignItems: 'flex-start', gap: '0.5rem', borderTop: '1px solid #F1F5F9', paddingTop: '1.1rem' }}>
          <ShieldCheck size={14} style={{ color: '#94A3B8', flexShrink: 0, marginTop: '1px' }} />
          <p style={{ fontSize: '0.72rem', color: '#94A3B8', margin: 0, lineHeight: 1.4 }}>
            Destination updates are reviewed by the Biliran Tourism Office.
          </p>
        </div>
      </div>
    </AuthShell>
  );
}
