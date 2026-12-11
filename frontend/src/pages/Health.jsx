import { useState, useEffect } from 'react';
import { HeartPulse, XCircle, Database, RefreshCw, Zap } from 'lucide-react';
import { getSystemHealth } from '../api/auth';

export default function Health() {
  const [health, setHealth] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const checkHealth = async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await getSystemHealth();
      setHealth(data);
    } catch (err) {
      setError(err.message || 'Backend connection refused.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const isHealthy = health?.status === 'ok';
  const dbConnected = health?.database === 'connected';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50 flex items-center gap-2.5">
            <HeartPulse className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <span>System Health & Telemetry</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Liveness and readiness diagnostics for FastAPI, SQLAlchemy storage, and LLM provider settings.
          </p>
        </div>

        <button
          type="button"
          onClick={checkHealth}
          disabled={isLoading}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-sans font-medium text-slate-700 dark:text-slate-200 transition disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Ping Engine</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-3"
        >
          <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Backend Engine Unreachable</p>
            <p className="text-rose-800 dark:text-rose-300 leading-relaxed">
              Start the FastAPI backend (<code className="font-mono">uvicorn backend.main:app --port 8000</code>) or verify your API proxy configuration, then click Ping Engine.
            </p>
            <p className="font-mono text-[11px] text-rose-700 dark:text-rose-400">
              Diagnostic: {error}
            </p>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-brand-600 dark:text-brand-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono">
                Engine Status
              </span>
            </div>
            <span
              className={`h-2.5 w-2.5 rounded-full ${isHealthy ? 'bg-emerald-500' : 'bg-rose-500'}`}
              aria-hidden="true"
            />
          </div>
          <div className="font-display text-2xl font-bold text-slate-950 dark:text-slate-50 capitalize mb-1">
            {health?.status || 'Offline'}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            {health?.app_name || 'Fixsembly'} v{health?.version || '2.0.0'}
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono">
                Database
              </span>
            </div>
            <span
              className={`h-2.5 w-2.5 rounded-full ${dbConnected ? 'bg-emerald-500' : 'bg-rose-500'}`}
              aria-hidden="true"
            />
          </div>
          <div className="font-display text-2xl font-bold text-slate-950 dark:text-slate-50 capitalize mb-1">
            {health?.database || 'Disconnected'}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            SQLAlchemy ORM (SQLite / PostgreSQL)
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider font-mono text-slate-700 dark:text-slate-300">
          Subsystem Diagnostics
        </h2>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
          <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">LLM Provider Mode</span>
            <span className="text-brand-700 dark:text-brand-300 font-semibold">
              {health?.llm_provider || 'Not reported'}
            </span>
          </div>

          <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">Execution Backend</span>
            <span className={health?.execution_ready ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-300 font-semibold'}>
              {health?.execution_backend ? health.execution_backend.toUpperCase() : 'Not reported'}
              {health?.execution_ready ? ' · Ready' : ' · Disabled'}
            </span>
          </div>

          <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-400">Orchestration Graph</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">LangGraph StateGraph</span>
          </div>

          <div className="py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span className="text-slate-600 dark:text-slate-400">Last Telemetry Check</span>
            <span className="text-slate-600 dark:text-slate-300">
              {health?.timestamp ? new Date(health.timestamp).toLocaleTimeString() : 'Never'}
            </span>
          </div>
        </div>
        {health?.execution_message && (
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            {health.execution_message}
          </p>
        )}
      </div>
    </div>
  );
}
