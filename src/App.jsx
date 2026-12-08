import React, { useEffect, useState } from 'react';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ApplicationProvider } from './context/ApplicationContext';

import './index.css';
import './styles/components.css';
import './styles/portal.css';

import PublicNavbar from './components/layouts/PublicNavbar';
import PublicFooter from './components/layouts/PublicFooter';

import LandingPage from './pages/public/LandingPage';
import AboutPage from './pages/public/AboutPage';
import HallInfoPage from './pages/public/HallInfoPage';
import HowItWorksPage from './pages/public/HowItWorksPage';
import FaqPage from './pages/public/FaqPage';
import ContactPage from './pages/public/ContactPage';
import LoginPage from './pages/public/LoginPage';
import RegisterPage from './pages/public/RegisterPage';
import StudentPortal from './pages/portal/StudentPortal';

const ADMIN_APP_URL = import.meta.env.VITE_ADMIN_URL || 'http://localhost:5174';

function parseLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path.startsWith('/student')) {
    return { viewMode: 'portal', page: 'home' };
  }
  const page = path === '/' ? 'home' : path.slice(1);
  return { viewMode: 'public', page };
}

function MainAppContent() {
  const { isAuthenticated, currentUser } = useAuth();
  const initial = parseLocation();
  const [currentPage, setCurrentPage] = useState(initial.page);
  const [viewMode, setViewMode] = useState(initial.viewMode);

  useEffect(() => {
    const onPopState = () => {
      const next = parseLocation();
      setViewMode(next.viewMode);
      setCurrentPage(next.page);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = (page) => {
    setViewMode('public');
    setCurrentPage(page);
    const targetPath = page === 'home' ? '/' : `/${page}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openPortal = (user) => {
    const role = user?.role || currentUser?.role;
    if (role && role !== 'student') {
      window.location.href = `${ADMIN_APP_URL}/admin/overview`;
      return;
    }
    setViewMode('portal');
    if (!window.location.pathname.startsWith('/student')) {
      window.history.pushState({}, '', '/student/overview');
    }
  };

  if (isAuthenticated && viewMode === 'portal') {
    if (currentUser?.role && currentUser.role !== 'student') {
      window.location.href = `${ADMIN_APP_URL}/admin/overview`;
      return null;
    }
    return <StudentPortal onGoPublic={() => handleNavigate('home')} />;
  }

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'home':
        return (
          <LandingPage
            onNavigate={handleNavigate}
            onOpenLogin={() => handleNavigate('login')}
            onOpenRegister={() => handleNavigate('register')}
          />
        );
      case 'about':
        return <AboutPage onNavigate={handleNavigate} />;
      case 'halls':
        return <HallInfoPage onOpenRegister={() => handleNavigate('register')} />;
      case 'how-it-works':
        return <HowItWorksPage onOpenRegister={() => handleNavigate('register')} />;
      case 'faq':
        return <FaqPage />;
      case 'contact':
        return <ContactPage />;
      case 'login':
        return (
          <LoginPage
            onSuccess={(user) => openPortal(user)}
            onSwitchToRegister={() => handleNavigate('register')}
          />
        );
      case 'register':
        return (
          <RegisterPage
            onSuccess={(user) => openPortal(user)}
            onSwitchToLogin={() => handleNavigate('login')}
          />
        );
      default:
        return (
          <LandingPage
            onNavigate={handleNavigate}
            onOpenLogin={() => handleNavigate('login')}
            onOpenRegister={() => handleNavigate('register')}
          />
        );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--diu-bg)' }}>
      <PublicNavbar
        activePage={currentPage}
        isAuthenticated={isAuthenticated}
        userName={currentUser?.name}
        onOpenPortal={() => openPortal()}
        onNavigate={handleNavigate}
        onOpenLogin={() => handleNavigate('login')}
        onOpenRegister={() => handleNavigate('register')}
      />

      <main style={{ flex: 1 }}>
        {renderCurrentPage()}
      </main>

      <PublicFooter onNavigate={handleNavigate} />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ApplicationProvider>
          <MainAppContent />
        </ApplicationProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
