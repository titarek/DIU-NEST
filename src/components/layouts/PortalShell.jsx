import React, { useState } from 'react';
import { LogOut, Globe, Menu, X } from 'lucide-react';
import { ROLE_LABELS } from '../../data/mockUsers';
import Button from '../common/Button';

export default function PortalShell({
  user,
  navItems,
  activeTab,
  onSelectTab,
  onGoPublic,
  onLogout,
  children
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const roleLabel = ROLE_LABELS[user?.role] || user?.role || 'Member';

  const formatShortName = (fullName) => {
    const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'Member';
    if (parts.length > 1 && /^(md\.?|dr\.?|mr\.?|mrs\.?|ms\.?|prof\.?)$/i.test(parts[0])) {
      return `${parts[0]} ${parts[1]}`;
    }
    return parts[0];
  };

  return (
    <div className="portal-container">
      {mobileNavOpen && (
        <div
          className="portal-sidebar-backdrop"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`portal-sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="portal-sidebar-brand">
          <div className="brand-emblem" style={{ background: '#FFFFFF' }}>
            <img src="/diu-logo.png" alt="Daffodil International University Logo" />
          </div>
          <div className="brand-text">
            <div className="brand-title">
              DIU <span style={{ color: 'var(--diu-accent)' }}>Nest</span>
            </div>
            <div className="brand-subtitle" style={{ color: '#94A3B8' }}>Residential Portal</div>
          </div>
        </div>

        <div className="portal-sidebar-role">
          <span className="role-indicator">Signed In</span>
          <span className="role-badge-pill">{roleLabel}</span>
        </div>

        <nav className="portal-nav-section">
          <div className="portal-nav-group-title">Workspace</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`portal-nav-item ${isActive ? 'active' : ''}`}
                style={{ border: 'none', background: isActive ? undefined : 'transparent', textAlign: 'left', width: '100%' }}
                onClick={() => {
                  onSelectTab(item.key);
                  setMobileNavOpen(false);
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  {Icon && <Icon size={17} />}
                  <span className="portal-nav-label">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge !== null && (
                  <span className="portal-nav-badge">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div style={{ padding: '1rem', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#F8FAFC' }}>
            {user?.name}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94A3B8', wordBreak: 'break-all' }}>
            {user?.studentId || user?.staffId || user?.officerId || user?.email}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
            <Button variant="outline" size="sm" icon={Globe} onClick={onGoPublic} style={{ flex: 1, color: '#E2E8F0', borderColor: 'rgba(255,255,255,0.2)' }}>
              Public Site
            </Button>
            <Button variant="ghost" size="sm" icon={LogOut} onClick={onLogout} style={{ color: '#FCA5A5' }}>
              Sign Out
            </Button>
          </div>
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-sm portal-mobile-toggle"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              aria-label="Toggle Menu"
              style={{ padding: '0.4rem' }}
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0F172A', letterSpacing: '-0.015em', lineHeight: 1.2 }}>
                {navItems.find((n) => n.key === activeTab)?.label || 'Dashboard'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>
                Daffodil International University · {roleLabel}
              </div>
            </div>
          </div>

          <div className="topbar-right">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.3rem 0.75rem 0.3rem 0.35rem', borderRadius: '9999px', border: '1px solid var(--diu-border)', background: '#F8FAFC' }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--diu-navy)', color: '#FFF', fontSize: '0.72rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {(user?.name || 'U').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
              </div>
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap' }}>
                {formatShortName(user?.name)}
              </span>
            </div>
          </div>
        </header>

        <main className="portal-content" style={{ maxWidth: '1320px', width: '100%', margin: '0 auto' }}>
          {children}
        </main>
      </div>
    </div>
  );
}
