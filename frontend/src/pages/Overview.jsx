import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PlayCircle, ArrowRight, RefreshCw } from 'lucide-react';
import StatCard from '../components/StatCard';
import { listRuns, listActiveRuns } from '../api/runs';
import { useAuth } from '../context/AuthContext';
import { getRunStatusMeta, formatDuration } from '../utils/runStatus';

export default function Overview() {
  const { token, guestSessionId } = useAuth();
  const [runs, setRuns] = useState([]);
  const [activeRuns, setActiveRuns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [allRunsData, activeRunsData] = await Promise.all([
        listRuns(15, 0),
        listActiveRuns(),
      ]);
      setLoadError('');
      setRuns(allRunsData || []);
      setActiveRuns(activeRunsData || []);
    } catch (err) {
      setLoadError(err.message || 'Could not load repair metrics.');
      console.error('Failed to load overview data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, [token, guestSessionId]);

  const totalRuns = runs.length;
  const passedRuns = runs.filter(
    (r) => r.status === 'passed' || r.status === 'already_passing'
  ).length;
  const passRate = totalRuns > 0 ? `${Math.round((passedRuns / totalRuns) * 100)}%` : '—';
  const durations = runs.map((r) => r.duration).filter((d) => typeof d === 'number' && !Number.isNaN(d));
  const avgDuration =
    durations.length > 0
      ? `${Math.round(durations.reduce((acc, d) => acc + d, 0) / durations.length)}s`
      : '—';


  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
            Fixsembly Control Center
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time telemetry and multi-agent repair operations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchData}
            disabled={isLoading}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-sans font-medium text-slate-700 dark:text-slate-200 transition disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <Link
            to="/repair/new"
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-brand-600 hover:bg-brand-500 text-xs font-semibold text-white transition"
          >
            <PlayCircle className="h-4 w-4" />
            <span>New Repair Run</span>
          </Link>
        </div>
      </div>

      {activeRuns.length > 0 && (
        <div className="rounded-lg border border-brand-500/40 bg-brand-500/10 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 rounded-full bg-brand-500 animate-pulse shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-brand-900 dark:text-brand-200">
                {activeRuns.length} Active Autonomous Repair{activeRuns.length > 1 ? 's' : ''} in Progress
              </p>
              <p className="text-[11px] text-brand-800/80 dark:text-brand-300/80">
                Agents are analyzing tracebacks, patching source files, and running subprocess Pytest.
              </p>
            </div>
          </div>
          <Link
            to={`/repair/${activeRuns[0].run_id}`}
            className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-md bg-brand-600 text-white hover:bg-brand-500 transition"
          >
            <span>Open Studio</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Ruled Assay Telemetry Strip (Matches Landing Hairline Compartments) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <StatCard
          title="Recent Repairs"
          value={totalRuns}
          subtext={totalRuns > 0 ? 'Recorded repair pipelines' : 'No runs executed yet'}
          dotClass="bg-brand-500"
        />
        <StatCard
          title="Recent Verified Pass Rate"
          value={passRate}
          subtext={totalRuns > 0 ? `${passedRuns} of ${totalRuns} verified exit 0` : 'Pending first completed run'}
          dotClass="bg-emerald-500"
        />
        <StatCard
          title="Active Repairs"
          value={activeRuns.length}
          subtext="In-flight agent jobs"
          dotClass="bg-sky-500"
        />
        <StatCard
          title="Average Duration"
          value={avgDuration}
          subtext={durations.length > 0 ? 'Across timed runs' : 'Pending first timed run'}
          dotClass="bg-amber-500"
        />
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50">
              Recent Repair Executions
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Open any run in Repair Studio to inspect live diffs and Pytest output
            </p>
          </div>
          <Link
            to="/history"
            className="text-xs font-sans font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0b111e] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 uppercase font-mono text-[10px]">
              <tr>
                <th className="px-4 py-3">Run ID</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Iteration</th>
                <th className="px-4 py-3">Pytest Truth</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-10 px-4 text-slate-600 dark:text-slate-400 font-sans">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      No repair runs recorded yet
                    </p>
                    <p className="text-xs mb-4">
                      Upload a failing Python repository or launch the built-in Buggy Calculator benchmark.
                    </p>
                    <Link
                      to="/repair/new"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>Start First Repair Run</span>
                    </Link>
                  </td>
                </tr>
              ) : (
                runs.map((r) => {
                  const statusMeta = getRunStatusMeta(r.status);
                  const isPass = statusMeta.category === 'pass';

                  return (
                    <tr key={r.run_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition">
                      <td className="px-4 py-3 font-semibold text-brand-600 dark:text-brand-400">
                        {r.run_id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                        {r.project_name || 'Project'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] uppercase font-semibold ${statusMeta.badgeClass}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass} ${
                              statusMeta.category === 'active' ? 'animate-pulse' : ''
                            }`}
                            aria-hidden="true"
                          />
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {r.current_iteration} / {r.max_iterations}
                      </td>
                      <td className="px-4 py-3">
                        {r.tests_passed !== null && r.tests_passed !== undefined ? (
                          <span className="text-emerald-700 dark:text-emerald-400">{r.tests_passed} passed</span>
                        ) : isPass ? (
                          <span className="text-emerald-700 dark:text-emerald-400">All Passed</span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">—</span>
                        )}
                        {r.tests_failed ? (
                          <span className="text-rose-700 dark:text-rose-400 ml-1.5">({r.tests_failed} failed)</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {formatDuration(r.duration)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/repair/${r.run_id}`}
                          className="text-xs font-sans text-brand-600 dark:text-brand-400 hover:underline font-semibold inline-flex items-center gap-1"
                        >
                          <span>Studio</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
