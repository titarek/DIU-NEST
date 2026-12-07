import React, { useState } from 'react';
import { ShieldCheck, LogIn, ExternalLink } from 'lucide-react';
import { ToastProvider, useToast } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ApplicationProvider } from './context/ApplicationContext';
import AdminPortal from './pages/portal/AdminPortal';
import Button from './components/common/Button';
import HumanCheck from './components/common/HumanCheck';

import './index.css';
import './styles/components.css';
import './styles/portal.css';

const PUBLIC_APP_URL = import.meta.env.VITE_PUBLIC_URL || 'http://localhost:5173';

const ADMIN_PRESETS = [
  { label: 'Warden', email: 'farhana231-29-2206@diu.edu.bd' },
  { label: 'Provost', email: 'jannat232-15-4408@diu.edu.bd' },
  { label: 'Verification', email: 'sajid232-11-3307@diu.edu.bd' },
  { label: 'Super Admin', email: 'sabrina241-35-8610@diu.edu.bd' }
];

function AdminLoginScreen() {
  const { showToast } = useToast();
  const { login, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isHumanVerified, setIsHumanVerified] = useState(false);
  const [humanResetCount, setHumanResetCount] = useState(0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isHumanVerified) {
      showToast('Please solve the math check correctly to verify you are human.', 'warning', 'Human Check Required');
      setHumanResetCount((c) => c + 1);
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(email, password);
      if (user.role === 'student') {
        logout();
        showToast('Students must sign in on the Student Portal.', 'danger', 'Access Denied');
        return;
      }
      showToast(`Signed in to Admin Portal as ${user.name}`, 'success', 'Welcome');
    } catch (err) {
      showToast(err.message || 'Invalid authority credentials.', 'danger', 'Authentication Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--diu-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
      <div className="card" style={{ maxWidth: 460, width: '100%', padding: '2.25rem', boxShadow: 'var(--shadow-xl)' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div className="brand-emblem" style={{ margin: '0 auto 0.9rem', width: 54, height: 54, padding: 4 }}>
            <img src="/diu-logo.png" alt="Daffodil International University Logo" />
          </div>
          <h2 style={{ fontSize: '1.45rem', color: 'var(--diu-navy)' }}>
            DIU Nest — Authority Portal
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--diu-text-secondary)', marginTop: '0.25rem' }}>
            Hall Administration, Verification & Provost Workspace
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Official Authority Email</label>
            <input
              type="email"
              className="form-control"
              placeholder="e.g. warden@diu.edu.bd"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              className="form-control"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--diu-text-muted)', marginBottom: '0.45rem' }}>
              Quick Authority Presets (Password: diu@2026)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {ADMIN_PRESETS.map((p) => (
                <button
                  key={p.email}
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                  onClick={() => {
                    setEmail(p.email);
                    setPassword('diu@2026');
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <HumanCheck onVerifiedChange={setIsHumanVerified} resetSignal={humanResetCount} />

          <Button type="submit" variant="primary" fullWidth icon={LogIn} disabled={submitting}>
            {submitting ? 'Signing In...' : 'Sign In to Authority Portal'}
          </Button>
        </form>

        <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--diu-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: 'var(--diu-text-muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <ShieldCheck size={14} /> Staff / Admin Only
          </span>
          <a href={PUBLIC_APP_URL} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: 'var(--diu-primary)', fontWeight: 600 }}>
            Student & Public Site <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}

function AdminAppContent() {
  const { isAuthenticated, currentUser } = useAuth();

  if (!isAuthenticated || currentUser?.role === 'student') {
    return <AdminLoginScreen />;
  }

  return (
    <AdminPortal
      onGoPublic={() => {
        window.location.href = PUBLIC_APP_URL;
      }}
    />
  );
}

export default function AdminApp() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ApplicationProvider>
          <AdminAppContent />
        </ApplicationProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
