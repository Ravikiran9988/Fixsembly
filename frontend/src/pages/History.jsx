import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  History as HistoryIcon,
  ArrowRight,
  Download,
  Filter,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { listRuns, listHistoryRuns, retryRun, deleteRun } from '../api/runs';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getRunStatusMeta, formatDuration, triggerRunDownload } from '../utils/runStatus';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'passed', label: 'Passed' },
  { value: 'partially_repaired', label: 'Partial' },
  { value: 'failed', label: 'Failed' },
  { value: 'reviewer_rejected', label: 'Rejected' },
  { value: 'stalled', label: 'Stalled' },
  { value: 'test_error', label: 'Test Error' },
  { value: 'timeout', label: 'Timeout' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function History() {
  const navigate = useNavigate();
  const { token, guestSessionId } = useAuth();
  const toast = useToast();
  const [runs, setRuns] = useState([]);
  const [filterStatus, setFilterStatus] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [retryingRunId, setRetryingRunId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingRunId, setDeletingRunId] = useState(null);

  const fetchRuns = useCallback(async () => {
    setIsLoading(true);
    try {
      const data =
        filterStatus === 'all'
          ? await listRuns(50, 0)
          : await listHistoryRuns(filterStatus);
      setRuns(data || []);
    } catch (err) {
      console.error('Failed to load history:', err);
    } finally {
      setIsLoading(false);
    }
  }, [filterStatus, token, guestSessionId]);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  const handleDownload = async (e, runId) => {
    e.stopPropagation();
    try {
      await triggerRunDownload(runId);
    } catch (err) {
      toast.error('Download failed: ' + (err.message || 'Unable to export ZIP'));
    }
  };

  const handleRetry = async (e, runId) => {
    e.stopPropagation();
    if (retryingRunId) return;
    setRetryingRunId(runId);
    try {
      const created = await retryRun(runId);
      toast.success('Fresh isolated retry run launched');
      navigate(`/repair/${created.run_id}`);
    } catch (err) {
      toast.error('Retry failed: ' + (err.message || 'Unable to relaunch run'));
      setRetryingRunId(null);
    }
  };

  const handleDelete = async (e, runId) => {
    e.stopPropagation();
    if (deletingRunId) return;
    setDeletingRunId(runId);
    try {
      await deleteRun(runId);
      setRuns((prev) => prev.filter((item) => item.run_id !== runId));
      setConfirmDeleteId(null);
      toast.success('Repair run and workspace deleted');
    } catch (err) {
      toast.error('Delete failed: ' + (err.message || 'Unable to delete run'));
    } finally {
      setDeletingRunId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50 flex items-center gap-2.5">
            <HistoryIcon className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <span>Repair History & Run Logs</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Historical audit log of previous multi-agent repair executions.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchRuns}
          disabled={isLoading}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-sans font-medium text-slate-700 dark:text-slate-200 transition disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Logs</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-sans text-slate-600 dark:text-slate-400 inline-flex items-center gap-1 mr-1">
          <Filter className="h-3.5 w-3.5" /> Filter:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(({ value, label }) => {
            const active = filterStatus === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setFilterStatus(value)}
                className={`px-3 py-1.5 rounded-md text-xs font-sans font-medium transition border ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600 font-semibold'
                    : 'bg-white dark:bg-[#0f172a] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0b111e] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 uppercase font-mono text-[10px]">
              <tr>
                <th className="px-4 py-3">Run ID</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Iterations</th>
                <th className="px-4 py-3">Summary / Diagnosis</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan="7" className="text-center py-10 px-4 text-slate-600 dark:text-slate-300 font-sans">
                    {isLoading ? 'Loading historical runs...' : 'No runs match the selected filter.'}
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
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {r.current_iteration} / {r.max_iterations}
                      </td>
                      <td className="px-4 py-3 font-sans text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                        {r.final_summary || 'Diagnosis recorded in studio'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {formatDuration(r.duration)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-3">
                          {isPass && (
                            <button
                              type="button"
                              onClick={(e) => handleDownload(e, r.run_id)}
                              className="p-1 text-slate-500 hover:text-emerald-600 dark:text-slate-300 dark:hover:text-emerald-400 transition"
                              title="Download verified zip"
                              aria-label={`Download verified zip for run ${r.run_id.slice(0, 8)}`}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!isPass && statusMeta.category !== 'active' && (
                            <button
                              type="button"
                              onClick={(e) => handleRetry(e, r.run_id)}
                              disabled={retryingRunId === r.run_id}
                              className="p-1 text-slate-500 hover:text-brand-600 dark:text-slate-300 dark:hover:text-brand-400 transition disabled:opacity-50"
                              title="Retry run from clean baseline"
                              aria-label={`Retry run ${r.run_id.slice(0, 8)}`}
                            >
                              <RotateCcw className={`h-3.5 w-3.5 ${retryingRunId === r.run_id ? 'animate-spin' : ''}`} />
                            </button>
                          )}
                          {statusMeta.category !== 'active' &&
                            (confirmDeleteId === r.run_id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => handleDelete(e, r.run_id)}
                                  disabled={deletingRunId === r.run_id}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-sans font-semibold transition disabled:opacity-50"
                                >
                                  {deletingRunId === r.run_id ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-sans text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(r.run_id);
                                }}
                                className="p-1 text-slate-500 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 transition"
                                title="Delete run and workspace"
                                aria-label={`Delete run ${r.run_id.slice(0, 8)}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ))}
                          <Link
                            to={`/repair/${r.run_id}`}
                            className="text-xs font-sans text-brand-600 dark:text-brand-400 hover:underline font-semibold inline-flex items-center gap-1"
                          >
                            <span>Studio</span>
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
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
