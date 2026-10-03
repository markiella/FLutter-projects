import { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ConfirmDialog, StatusBadge } from '../components/common/ui.tsx';
import { fmtDate } from '../lib/format.ts';

export default function AccountPage() {
  const { user, logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  if (!user) return null;
  const initials = user.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('');
  return (
    <div className="stack fade-in">
      <div className="hero">
        <div className="row" style={{ gap: '1rem', flexWrap: 'nowrap' }}>
          <span className="avatar" style={{ width: 56, height: 56, fontSize: '1.1rem', background: 'rgba(255,255,255,.18)' }} aria-hidden="true">{initials}</span>
          <div>
            <h1>{user.fullName}</h1>
            <p className="muted" style={{ margin: '.15rem 0 0' }}>{user.email}</p>
          </div>
        </div>
        <StatusBadge status={user.accountStatus} />
      </div>

      <div className="grid two">
        <section className="card">
          <h2>Account details</h2>
          <dl className="kv">
            <dt>Name</dt><dd>{user.fullName}</dd>
            <dt>Email</dt><dd>{user.email}</dd>
            <dt>Role</dt><dd style={{ textTransform: 'capitalize' }}>{user.role}</dd>
            <dt>Status</dt><dd><StatusBadge status={user.accountStatus} /></dd>
            <dt>Account created</dt><dd>{fmtDate(user.createdAt)}</dd>
          </dl>
        </section>

        <section className="card">
          <h2 className="row" style={{ gap: '.5rem' }}><KeyRound size={18} aria-hidden="true" /> Password</h2>
          <p className="muted" style={{ margin: 0 }}>There is no in-session password change yet. To change your password, log out and use “Set or reset your password” on the log-in page; a code is emailed to you.</p>
        </section>
      </div>

      <div><button type="button" className="btn secondary" onClick={() => setConfirm(true)}><LogOut size={16} aria-hidden="true" /> Log out</button></div>
      {confirm && (
        <ConfirmDialog title="Log out?" confirmLabel="Log out" onConfirm={logout} onCancel={() => setConfirm(false)}>
          <p>You will need to log in again to continue.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
