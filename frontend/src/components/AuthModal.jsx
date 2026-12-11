import { useState, useEffect, useCallback, useRef } from 'react';
import { X, Lock, Mail, User, ShieldCheck, ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSystemHealth } from '../api/auth';

const WAKEUP_SECONDS = 45;

function formatCountdown(totalSeconds) {
  const s = Math.max(0, Number(totalSeconds) || 0);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AuthModal({ isOpen, onClose, onSuccess }) {
  const [tab, setTab] = useState('guest');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [guestNameInput, setGuestNameInput] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [engineStatus, setEngineStatus] = useState('waking');
  const [executionReady, setExecutionReady] = useState(true);
  const [executionMessage, setExecutionMessage] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(WAKEUP_SECONDS);
  const [isProbing, setIsProbing] = useState(false);
  const probeLockRef = useRef(false);

  const { login, register, enterAsGuest } = useAuth();

  const pingBackend = useCallback(async () => {
    if (probeLockRef.current) return false;
    probeLockRef.current = true;
    setIsProbing(true);
    try {
      const h = await getSystemHealth();
      if (h?.status === 'ok') {
        setExecutionReady(h.execution_ready !== false);
        setExecutionMessage(h.execution_message || '');
        setEngineStatus('ready');
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      probeLockRef.current = false;
      setIsProbing(false);
    }
  }, []);

  const handleRestartWakeup = useCallback(() => {
    setEngineStatus('waking');
    setSecondsLeft(WAKEUP_SECONDS);
    pingBackend();
  }, [pingBackend]);

  useEffect(() => {
    if (!isOpen) return undefined;
    handleRestartWakeup();
    return undefined;
  }, [isOpen, handleRestartWakeup]);

  useEffect(() => {
    if (!isOpen || engineStatus !== 'waking') return undefined;

    const tick = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setEngineStatus('offline');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const poll = setInterval(() => {
      pingBackend();
    }, 3000);

    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [isOpen, engineStatus, pingBackend]);

  const completeAuthentication = () => {
    if (onSuccess) onSuccess();
    else onClose();
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleGuestSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      await enterAsGuest(guestNameInput.trim() || 'Guest Engineer');
      completeAuthentication();
    } catch (err) {
      setError(err.message || 'Failed to enter as guest');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      await login(email, password);
      completeAuthentication();
    } catch (err) {
      setError(err.message || 'Invalid email or password');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      await register({
        email,
        password,
        confirmPassword,
        nickname: nickname.trim() || undefined,
      });
      await login(email, password);
      completeAuthentication();
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass =
    'w-full bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 transition';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] shadow-2xl overflow-hidden relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          aria-label="Close portal dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-6 pb-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111e]">
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="h-8 w-8 rounded-md bg-brand-500/15 border border-brand-500/30 flex items-center justify-center text-brand-600 dark:text-brand-400">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <h3 id="auth-modal-title" className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
              Fixsembly Studio Access
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Enter immediately as a guest engineer or sign in to preserve run history across sessions.
          </p>

          {engineStatus === 'ready' ? (
            <div className={`mt-3.5 rounded-md border px-3 py-2 gap-2 text-xs ${
              executionReady
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : 'border-amber-500/35 bg-amber-500/10'
            }`}>
              <div className="flex items-center justify-between">
                <div className={`flex items-center gap-2 font-medium ${
                  executionReady
                    ? 'text-emerald-800 dark:text-emerald-200'
                    : 'text-amber-800 dark:text-amber-200'
                }`}>
                  <span className={`h-2 w-2 rounded-full shrink-0 ${executionReady ? 'bg-emerald-500' : 'bg-amber-500'}`} aria-hidden="true" />
                  <span>Backend engine online</span>
                </div>
                <span className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  executionReady
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}>
                  {executionReady ? 'Repairs ready' : 'Repairs disabled'}
                </span>
              </div>
              {!executionReady && executionMessage && (
                <p className="mt-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                  {executionMessage}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-3.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#090d16] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                  {engineStatus === 'waking' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600 dark:text-brand-400 shrink-0" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {engineStatus === 'waking'
                      ? `Waking up backend — ${secondsLeft}s left`
                      : 'Backend did not respond'}
                  </span>
                </div>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatCountdown(secondsLeft)}
                </span>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {engineStatus === 'waking'
                  ? 'Connecting to FastAPI backend...'
                  : 'Server may still be waking from cold start. Click Retry to probe again.'}
              </p>

              <button
                type="button"
                onClick={handleRestartWakeup}
                disabled={isProbing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0f172a] hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition disabled:opacity-55 disabled:cursor-not-allowed"
              >
                <RefreshCw className={`h-3 w-3 ${isProbing ? 'animate-spin' : ''}`} />
                <span>Wake up / Retry connection</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1 bg-slate-200/70 dark:bg-[#090d16] p-1 rounded-md border border-slate-200 dark:border-slate-800 mt-4 text-xs font-medium" role="tablist">
            {[
              { id: 'guest', label: 'Guest Access' },
              { id: 'login', label: 'Sign In' },
              { id: 'register', label: 'Register' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => {
                  setTab(item.id);
                  setError('');
                }}
                className={`py-1.5 rounded transition ${
                  tab === item.id
                    ? 'bg-brand-600 text-white font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs" role="alert">
              {error}
            </div>
          )}

          {tab === 'guest' && (
            <form onSubmit={handleGuestSubmit} className="space-y-4">
              <div>
                <label htmlFor="guest-call-sign" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Engineer Call Sign
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="guest-call-sign"
                    type="text"
                    placeholder="Guest Engineer"
                    value={guestNameInput}
                    onChange={(e) => setGuestNameInput(e.target.value)}
                    className={`${inputClass} pl-9`}
                  />
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5">
                  No password required. Creates an isolated guest workspace session.
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-500 text-white font-semibold py-2.5 rounded-md text-xs transition disabled:opacity-50"
              >
                <span>{isLoading ? 'Entering...' : 'Enter Repair Studio'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          )}

          {tab === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Email
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="login-password"
                    type="password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] bg-brand-600 hover:bg-brand-500 text-white font-semibold py-2.5 rounded-md text-xs transition disabled:opacity-50"
              >
                {isLoading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div>
                <label htmlFor="reg-nickname" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Name / Handle
                </label>
                <input
                  id="reg-nickname"
                  type="text"
                  minLength={2}
                  placeholder="Taylor Developer"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Password
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    placeholder="Min 8 chars"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="reg-confirm-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Confirm Password
                  </label>
                  <input
                    id="reg-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] bg-brand-600 hover:bg-brand-500 text-white font-semibold py-2.5 rounded-md text-xs transition disabled:opacity-50 mt-1"
              >
                {isLoading ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
