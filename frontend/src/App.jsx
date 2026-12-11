import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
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
  const { user, isGuest } = useAuth();
  const location = useLocation();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const hasWorkspace = Boolean(user || isGuest);
  const isLandingRoute = location.pathname === '/' && !hasWorkspace;
  const showSidebar = !isLandingRoute;

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6fa] dark:bg-[#090d16] text-slate-900 dark:text-slate-100 transition-colors duration-150">
      <Navbar
        onOpenAuthModal={() => setAuthModalOpen(true)}
        mobileNavOpen={mobileNavOpen}
        onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
        showSidebar={showSidebar}
      />

      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          showDesktop={showSidebar}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <main className={`flex-1 overflow-y-auto ${showSidebar ? 'p-4 sm:p-6 lg:p-8' : ''}`}>
          <Routes>
            <Route
              path="/"
              element={
                hasWorkspace ? (
                  <Overview />
                ) : (
                  <Landing onOpenAuthModal={() => setAuthModalOpen(true)} />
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
        </main>
      </div>

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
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
