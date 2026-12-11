import { useState, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Moon, Sun, ArrowRight, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getSystemHealth } from '../api/auth';
import { FixsemblyWordmark } from '../assets/logo';

const publicLinks = [
  { name: 'How it works', to: '/#how-it-works', hash: '#how-it-works' },
  { name: 'Features', to: '/#features', hash: '#features' },
  { name: 'Docs', to: '/docs', hash: null },
  { name: 'Health', to: '/health', hash: null },
];

export default function Navbar({
  onOpenAuthModal,
  mobileNavOpen = false,
  onToggleMobileNav = null,
  showSidebar = false,
}) {
  const { user, isGuest, guestName, logout, clearGuest } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [backendOnline, setBackendOnline] = useState(false);
  const [publicMenuOpen, setPublicMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const check = () => {
      getSystemHealth()
        .then((h) => {
          if (active) setBackendOnline(h.status === 'ok');
        })
        .catch(() => {
          if (active) setBackendOnline(false);
        });
    };

    check();
    const interval = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    setPublicMenuOpen(false);
  }, [location.pathname, location.hash]);

  const handlePublicSectionClick = (e, item) => {
    if (!item.hash) return;
    setPublicMenuOpen(false);
    if (location.pathname === '/') {
      e.preventDefault();
      const target = document.getElementById(item.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      navigate(`/${item.hash}`, { replace: true });
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b111e] transition-colors duration-150">
      <div className="flex h-14 items-center justify-between px-4 sm:px-6 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onToggleMobileNav ? (
            <button
              type="button"
              onClick={onToggleMobileNav}
              className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition"
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          ) : (
            !showSidebar && (
              <button
                type="button"
                onClick={() => setPublicMenuOpen((prev) => !prev)}
                className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition"
                aria-label={publicMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={publicMenuOpen}
              >
                {publicMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            )
          )}

          <Link to="/" className="shrink-0">
            <FixsemblyWordmark showTagline={false} />
          </Link>
        </div>

        {/* Public landing header links when sidebar is not mounted */}
        {!showSidebar && (
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {publicLinks.map((item) =>
              item.hash ? (
                <Link
                  key={item.name}
                  to={item.to}
                  onClick={(e) => handlePublicSectionClick(e, item)}
                  className={`text-xs font-sans font-medium tracking-wide transition ${
                    location.pathname === '/' && location.hash === item.hash
                      ? 'text-brand-600 dark:text-brand-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {item.name}
                </Link>
              ) : (
                <NavLink
                  key={item.name}
                  to={item.to}
                  className={({ isActive }) =>
                    `text-xs font-sans font-medium tracking-wide transition ${
                      isActive
                        ? 'text-brand-600 dark:text-brand-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`
                  }
                >
                  {item.name}
                </NavLink>
              )
            )}
          </nav>
        )}

        {/* Right utility actions */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <div
            className={`inline-flex items-center gap-1.5 text-[11px] font-sans font-medium px-2.5 py-1 rounded-md border ${
              backendOnline
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-600/30 dark:border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-600/30 dark:border-rose-500/30'
            }`}
            title={backendOnline ? 'FastAPI engine reachable' : 'Waiting for backend /health response'}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${backendOnline ? 'bg-emerald-500' : 'bg-rose-500'}`}
              aria-hidden="true"
            />
            <span className="sm:hidden">{backendOnline ? 'Online' : 'Offline'}</span>
            <span className="hidden sm:inline">{backendOnline ? 'Engine Online' : 'Engine Offline'}</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700 transition"
            title={isDark ? 'Switch to light laboratory mode' : 'Switch to dark-field mode'}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-700" />}
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              {!showSidebar && (
                <Link
                  to="/overview"
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white px-3.5 py-2 rounded-md transition min-h-[36px] whitespace-nowrap"
                >
                  <span>Launch Studio</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2 py-1">
                <div className="h-6 w-6 rounded bg-brand-600 text-white flex items-center justify-center text-xs font-semibold">
                  {user.nickname?.[0]?.toUpperCase() || user.email[0].toUpperCase()}
                </div>
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[110px] truncate hidden sm:inline">
                  {user.nickname || user.email}
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="p-1 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : isGuest ? (
            <div className="flex items-center gap-2">
              {!showSidebar && (
                <Link
                  to="/overview"
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white px-3.5 py-2 rounded-md transition min-h-[36px] whitespace-nowrap"
                >
                  <span>Launch Studio</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1">
                <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-brand-500/15 text-brand-700 dark:text-brand-300 font-semibold">
                  Guest
                </span>
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[100px] truncate hidden sm:inline">
                  {guestName}
                </span>
                <button
                  type="button"
                  onClick={clearGuest}
                  className="text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition text-xs font-medium ml-1"
                  title="Exit guest session"
                >
                  Exit
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuthModal?.('/overview')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white px-3.5 py-2 rounded-md transition min-h-[36px] whitespace-nowrap"
            >
              <span>Launch Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile navigation dropdown when public landing navbar is active */}
      {!showSidebar && publicMenuOpen && (
        <nav
          aria-label="Mobile public navigation"
          className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b111e] px-4 py-3 flex flex-col gap-1"
        >
          {publicLinks.map((item) =>
            item.hash ? (
              <Link
                key={item.name}
                to={item.to}
                onClick={(e) => handlePublicSectionClick(e, item)}
                className="px-3 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition"
              >
                {item.name}
              </Link>
            ) : (
              <NavLink
                key={item.name}
                to={item.to}
                onClick={() => setPublicMenuOpen(false)}
                className={({ isActive }) =>
                  `px-3 py-2 rounded-md text-xs font-medium transition ${
                    isActive
                      ? 'bg-brand-600/10 text-brand-700 dark:text-brand-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`
                }
              >
                {item.name}
              </NavLink>
            )
          )}
        </nav>
      )}
    </header>
  );
}
