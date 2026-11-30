import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../api/client';
import { LogIn, ShieldCheck, KeyRound } from 'lucide-react';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import HumanCheck from '../../components/common/HumanCheck';

export default function LoginPage({ onSuccess, onSwitchToRegister }) {
  const { showToast } = useToast();
  const { login, logout } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isHumanVerified, setIsHumanVerified] = useState(false);
  const [humanResetCount, setHumanResetCount] = useState(0);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpSentInfo, setOtpSentInfo] = useState('');

  const handleStandardLogin = async (e) => {
    e.preventDefault();
    if (!isHumanVerified) {
      showToast('Please solve the math check correctly to verify you are human.', 'warning', 'Human Check Required');
      setHumanResetCount((c) => c + 1);
      return;
    }
    setIsSubmitting(true);
    try {
      const user = await login(identifier, password);
      if (user.role !== 'student') {
        logout();
        showToast('Staff and authorities must sign in via the Admin Portal.', 'danger', 'Use Admin Portal');
        return;
      }
      showToast(`Signed in as ${user.name}`, 'success', 'Welcome to DIU Nest');
      if (onSuccess) onSuccess(user);
    } catch (err) {
      showToast(err.message || 'Invalid credentials', 'danger', 'Authentication Failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    try {
      const res = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: resetIdentifier })
      });
      setOtpSentInfo(`${res.message} (Demo OTP: ${res.demoOtp})`);
      showToast('6-digit OTP sent to your DIU email.', 'success', 'OTP Dispatched');
    } catch (err) {
      showToast(err.message || 'Unable to send OTP', 'danger');
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: resetIdentifier, otp: resetOtp, newPassword })
      });
      showToast(res.message, 'success', 'Password Updated');
      setResetOpen(false);
      setOtpSentInfo('');
      setResetOtp('');
      setNewPassword('');
    } catch (err) {
      showToast(err.message || 'Password reset failed', 'danger');
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '3rem auto', padding: '0 1rem' }}>
      <div className="card" style={{ padding: '2.25rem', boxShadow: 'var(--shadow-xl)' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div className="brand-emblem" style={{ margin: '0 auto 1rem', width: 54, height: 54, padding: 4 }}>
            <img src="/diu-logo.png" alt="Daffodil International University Logo" />
          </div>
          <h2 style={{ fontSize: '1.6rem', color: 'var(--diu-navy)' }}>
            Sign In to DIU Nest
          </h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--diu-text-secondary)', marginTop: '0.25rem' }}>
            Official Residential Hall Portal · Daffodil International University
          </p>
        </div>

        <form onSubmit={handleStandardLogin}>
          <div className="form-group">
            <label className="form-label">DIU Student ID or Email</label>
            <input
              type="text"
              className="form-control"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. 221-15-5001"
              required
            />
          </div>

          
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label">Password</label>
              <a
                href="#forgot"
                onClick={(e) => {
                  e.preventDefault();
                  setResetIdentifier(identifier);
                  setResetOpen(true);
                }}
                style={{ fontSize: '0.75rem' }}
              >
                Forgot password?
              </a>
            </div>
            <input
              type="password"
              className="form-control"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <HumanCheck onVerifiedChange={setIsHumanVerified} resetSignal={humanResetCount} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '1rem 0', fontSize: '0.78rem', color: 'var(--diu-text-muted)' }}>
            <ShieldCheck size={16} color="var(--diu-primary)" />
            <span>Secured via DIU Single Sign-On (SSO) authentication & lockout protection.</span>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            icon={LogIn}
            disabled={isSubmitting}
            style={{ width: '100%', marginTop: '0.25rem' }}
          >
            {isSubmitting ? 'Signing In...' : 'Sign In to Account'}
          </Button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--diu-border)', fontSize: '0.85rem', color: 'var(--diu-text-secondary)' }}>
          Need to apply for a hall seat?{' '}
          <a
            href="#register"
            onClick={(e) => {
              e.preventDefault();
              onSwitchToRegister();
            }}
            style={{ fontWeight: 600, color: 'var(--diu-primary)' }}
          >
            Student Registration →
          </a>
        </div>
      </div>

      <Modal isOpen={resetOpen} onClose={() => setResetOpen(false)} title="Reset Account Password (OTP)" size="sm">
        <form onSubmit={handleConfirmReset} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="form-group">
            <label className="form-label">DIU Student ID or Email</label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                className="form-control"
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                required
              />
              <Button type="button" variant="outline" size="sm" onClick={handleRequestOtp}>
                Send OTP
              </Button>
            </div>
          </div>

          {otpSentInfo && (
            <div style={{ padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: 'var(--diu-info-subtle)', color: 'var(--diu-info-text)', fontSize: '0.8rem' }}>
              {otpSentInfo}
            </div>
          )}

          <div className="form-group">
            <label className="form-label">6-Digit OTP</label>
            <input
              type="text"
              className="form-control"
              placeholder="123456"
              value={resetOtp}
              onChange={(e) => setResetOtp(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">New Password</label>
            <input
              type="password"
              className="form-control"
              placeholder="Minimum 6 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <Button type="submit" variant="primary" icon={KeyRound}>
            Reset Password
          </Button>
        </form>
      </Modal>
    </div>
  );
}
