import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import AuthModal from './components/AuthModal';

import Landing from './pages/Landing';
import Overview from './pages/Overview';
import NewRepair from './pages/NewRepair';
import RepairStudio from './pages/RepairStudio';
import History from './pages/History';
import Health from './pages/Health';
import Docs from './pages/Docs';

function AppLayout() {
  const { user, isGuest, isLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pendingDestination, setPendingDestination] = useState('/overview');

  const hasWorkspace = Boolean(user || isGuest);
  const isProtectedPath = location.pathname !== '/';
  const showSidebar = hasWorkspace;

  const openAuthModal = (destination = '/overview') => {
    setPendingDestination(destination);
    setAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setAuthModalOpen(false);
    setPendingDestination('/overview');
  };

  const completeAuthentication = () => {
    const destination = pendingDestination || '/overview';
    setAuthModalOpen(false);
    setPendingDestination('/overview');
    navigate(destination, { replace: true });
  };

  useEffect(() => {
    if (isLoading || hasWorkspace || !isProtectedPath) return;

    setPendingDestination(`${location.pathname}${location.search}${location.hash}`);
    setAuthModalOpen(true);
    navigate('/', { replace: true });
  }, [
    hasWorkspace,
    isLoading,
    isProtectedPath,
    location.pathname,
    location.search,
    location.hash,
    navigate,
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6fa] dark:bg-[#090d16] text-slate-900 dark:text-slate-100 transition-colors duration-150">
      <Navbar
        onOpenAuthModal={openAuthModal}
        mobileNavOpen={mobileNavOpen}
        onToggleMobileNav={showSidebar ? () => setMobileNavOpen((prev) => !prev) : null}
        showSidebar={showSidebar}
      />

      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          showDesktop={showSidebar}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <main className={`flex-1 overflow-y-auto ${showSidebar ? 'p-4 sm:p-6 lg:p-8' : ''}`}>
          {!hasWorkspace && isProtectedPath ? (
            <Landing onOpenAuthModal={openAuthModal} />
          ) : (
          <Routes>
            <Route
              path="/"
              element={
                hasWorkspace ? (
                  <Overview />
                ) : (
                  <Landing onOpenAuthModal={openAuthModal} />
                )
              }
            />
            <Route path="/overview" element={<Overview />} />
            <Route path="/repair/new" element={<NewRepair />} />
            <Route path="/repair/active" element={<Overview />} />
            <Route path="/repair/:runId" element={<RepairStudio />} />
            <Route path="/history" element={<History />} />
            <Route path="/health" element={<Health />} />
            <Route path="/docs" element={<Docs />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          )}
        </main>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        onClose={closeAuthModal}
        onSuccess={completeAuthentication}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppLayout />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
