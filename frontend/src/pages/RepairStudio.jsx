import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Code2,
  Terminal as TerminalIcon,
  ShieldCheck,
  History,
  Download,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Compass,
  RefreshCw,
  RotateCcw,
  FileText,
  FileCode2,
  Trash2,
} from 'lucide-react';
import AgentStepper from '../components/AgentStepper';
import Terminal from '../components/Terminal';
import MonacoDiff from '../components/MonacoDiff';
import ReviewAudit from '../components/ReviewAudit';
import { getRunStatus, getRunResults, cancelRun, retryRun, deleteRun } from '../api/runs';
import { useRunStream } from '../api/sse';
import { useToast } from '../context/ToastContext';
import {
  isTerminalStatus,
  triggerPatchDownload,
  triggerReportDownload,
  triggerRunDownload,
} from '../utils/runStatus';
import {
  buildIterationInspectorModel,
  filterTimelineEvents,
  formatStageDuration,
  formatTokenCount,
} from '../utils/iterationInspector';

export default function RepairStudio() {
  const { runId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('diff');
  const [statusData, setStatusData] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [exportingKind, setExportingKind] = useState('');
  const [isRetrying, setIsRetrying] = useState(false);
  const [showRetryPanel, setShowRetryPanel] = useState(false);
  const [retryMaxIterations, setRetryMaxIterations] = useState(5);
  const [retryInstructions, setRetryInstructions] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedIteration, setSelectedIteration] = useState(null);
  const [filterTimelineByIter, setFilterTimelineByIter] = useState(false);

  useEffect(() => {
    setSelectedIteration(null);
    setFilterTimelineByIter(false);
    setShowRetryPanel(false);
    setIsRetrying(false);
  }, [runId]);

  const loadData = useCallback(async () => {
    if (!runId) return;
    try {
      const statusRes = await getRunStatus(runId);
      setStatusData(statusRes);
      setLoadError('');

      const resultsRes = await getRunResults(runId).catch(() => null);
      if (resultsRes) setTestResults(resultsRes);
    } catch (err) {
      if (err.status === 404) {
        setLoadError(`Repair run "${runId}" was not found.`);
      } else {
        setLoadError(
          'Unable to reach the Fixsembly backend to load this run. Verify the FastAPI server is running on port 8000 and retry.'
        );
      }
    }
  }, [runId]);

  const { data: streamData, isStreaming } = useRunStream(runId, {
    enabled: !loadError,
    onComplete: () => {
      loadData();
    },
  });

  const hasStatus = Boolean(statusData);
  const isTerminal = hasStatus && isTerminalStatus(statusData.status);

  useEffect(() => {
    if (!streamData) return;
    setStatusData(streamData);
    setLoadError('');
    getRunResults(runId)
      .then((resultsRes) => {
        if (resultsRes) setTestResults(resultsRes);
      })
      .catch(() => null);
  }, [streamData, runId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (isTerminal || isStreaming || loadError) return undefined;
    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, [loadData, isTerminal, isStreaming, loadError]);

  const handleCancel = async () => {
    if (!runId || isCancelling) return;
    setIsCancelling(true);
    try {
      await cancelRun(runId);
      toast.info('Repair run cancelled');
      await loadData();
    } catch (err) {
      toast.error('Failed to cancel run: ' + (err.message || 'Unknown error'));
    } finally {
      setIsCancelling(false);
    }
  };

  const handleDownload = async () => {
    if (!runId || !statusData || isDownloading) return;
    setIsDownloading(true);
    try {
      await triggerRunDownload(runId);
    } catch (err) {
      toast.error('Download failed: ' + (err.message || 'Unable to export repaired ZIP'));
    } finally {
      setIsDownloading(false);
    }
  };

  const handleExportArtifact = async (kind) => {
    if (!runId || !statusData || exportingKind) return;
    setExportingKind(kind);
    try {
      if (kind === 'patch') {
        await triggerPatchDownload(runId);
      } else {
        await triggerReportDownload(runId);
      }
    } catch (err) {
      toast.error(`Export failed: ${err.message || 'Unable to export artifact'}`);
    } finally {
      setExportingKind('');
    }
  };

  const handleToggleRetry = () => {
    if (!showRetryPanel) {
      setRetryMaxIterations(statusData?.max_iterations || 5);
      setRetryInstructions(statusData?.custom_instructions || '');
    }
    setShowRetryPanel((prev) => !prev);
  };

  const handleConfirmRetry = async (e) => {
    e.preventDefault();
    if (!runId || isRetrying) return;
    setIsRetrying(true);
    try {
      const created = await retryRun(runId, {
        maxIterations: retryMaxIterations,
        customInstructions: retryInstructions,
      });
      toast.success('Fresh isolated retry run launched');
      navigate(`/repair/${created.run_id}`);
    } catch (err) {
      toast.error('Retry failed: ' + (err.message || 'Unable to relaunch run'));
      setIsRetrying(false);
    }
  };

  const handleDeleteRun = async () => {
    if (!runId || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteRun(runId);
      toast.success('Repair run and workspace deleted');
      navigate('/history');
    } catch (err) {
      toast.error('Delete failed: ' + (err.message || 'Unable to delete run'));
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  const isSuccess = statusData?.status === 'passed' || statusData?.status === 'already_passing';
  const isFailed = statusData?.status === 'failed' || statusData?.status === 'error' || statusData?.status === 'test_error' || statusData?.status === 'timeout';
  const isPartialOrStalled = statusData?.status === 'stalled' || statusData?.status === 'partially_repaired';
  const isRejected = statusData?.status === 'reviewer_rejected';

  const resultIterations =
    testResults?.iterations ||
    testResults?.iteration_details ||
    statusData?.iterations ||
    [];

  const {
    iterationTabs,
    isPinned,
    inspectedIterationNumber,
    isInspectingLiveIter,
    codeChange,
    diffData,
    archPlan,
    archPlanInheritedFrom,
    testStdout,
    reviewResult,
    reviewStatusNote,
    stageTimings,
    tokenUsage,
  } = buildIterationInspectorModel({
    resultIterations,
    statusData,
    testResults,
    selectedIteration,
  });

  const hasAnyPatch =
    Boolean(diffData?.diff || codeChange?.patch || codeChange?.git_diff) ||
    resultIterations.some((it) => Boolean(it?.code_changes?.length || it?.coder));

  const visibleTimeline = filterTimelineEvents(
    statusData?.timeline,
    inspectedIterationNumber,
    filterTimelineByIter
  );

  const tabs = [
    { id: 'diff', label: 'Synthesized Diffs', icon: Code2 },
    { id: 'terminal', label: 'Pytest Truth Terminal', icon: TerminalIcon },
    { id: 'review', label: 'Reviewer Audit Gate', icon: ShieldCheck },
    { id: 'timeline', label: 'Agent Timeline', icon: History },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/overview"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition shrink-0"
            title="Back to Control Center"
            aria-label="Back to Control Center"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-slate-50 tracking-tight">
                Repair Studio
              </h1>
              <span className="font-mono text-xs text-brand-700 dark:text-brand-300 bg-brand-500/10 border border-brand-500/25 px-2 py-0.5 rounded tabular-nums">
                RUN-{runId?.slice(0, 8)}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
              Project:{' '}
              <span className="text-slate-900 dark:text-slate-100 font-medium">
                {statusData?.project_name || (loadError ? 'Unavailable' : 'Loading...')}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasStatus && !isTerminal && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={isCancelling}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-md transition border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 disabled:opacity-60"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>{isCancelling ? 'Cancelling...' : 'Cancel Run'}</span>
            </button>
          )}

          {isTerminal && !isSuccess && (
            <button
              type="button"
              onClick={handleToggleRetry}
              disabled={isRetrying}
              aria-expanded={showRetryPanel}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-md transition border border-brand-500/40 bg-brand-500/10 hover:bg-brand-500/20 text-brand-700 dark:text-brand-300 disabled:opacity-60"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
              <span>{showRetryPanel ? 'Close Retry' : 'Retry Run'}</span>
            </button>
          )}

          {isTerminal && (
            <>
              <button
                type="button"
                onClick={() => handleExportArtifact('patch')}
                disabled={!hasAnyPatch || Boolean(exportingKind)}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition disabled:opacity-45 disabled:cursor-not-allowed"
                title={hasAnyPatch ? 'Export synthesized unified diff (.diff)' : 'No code patch available for export'}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>{exportingKind === 'patch' ? 'Exporting...' : 'Export .DIFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportArtifact('report')}
                disabled={Boolean(exportingKind)}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition disabled:opacity-45"
                title="Download structured Markdown diagnostic & audit report (.md)"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{exportingKind === 'report' ? 'Exporting...' : 'Export .MD'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={!isSuccess || isDownloading}
            className={`min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold px-4 py-2 rounded-md transition ${
              isSuccess
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
            }`}
            title={isSuccess ? 'Download verified fix archive' : 'Available once Pytest exits 0 and review approves'}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isDownloading ? 'Downloading...' : 'Download Verified Fix (.ZIP)'}</span>
          </button>

          {isTerminal &&
            (confirmDelete ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDeleteRun}
                  disabled={isDeleting}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white transition disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={isDeleting}
                  className="min-h-[40px] px-2.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-400 text-slate-700 dark:text-slate-300 transition"
                title="Delete this run and reclaim disk workspace"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            ))}
        </div>
      </div>

      {loadError && !hasStatus && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                Run Telemetry Unavailable
              </h2>
              <p className="text-xs text-rose-800 dark:text-rose-300 mt-1 max-w-xl leading-relaxed">
                {loadError}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f172a] text-xs font-semibold text-slate-800 dark:text-slate-100 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
            <Link
              to="/repair/new"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition"
            >
              <span>New Repair Run</span>
            </Link>
          </div>
        </div>
      )}

      {isSuccess && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-md bg-emerald-500/20 border border-emerald-500/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 flex-shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold text-emerald-900 dark:text-emerald-200 text-sm">
                Repair Verified: Red to Green
              </p>
              <p className="text-emerald-800/90 dark:text-emerald-300/90">
                All subprocess Pytest assertions passed (Exit Code 0) and the Reviewer Agent approved the patch.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Repaired Project</span>
          </button>
        </div>
      )}

      {isFailed && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-4 flex items-center gap-3 text-xs">
          <div className="h-8 w-8 rounded-md bg-rose-500/20 border border-rose-500/35 flex items-center justify-center text-rose-700 dark:text-rose-300 flex-shrink-0">
            <XCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold text-rose-900 dark:text-rose-200 text-sm">
              {statusData?.status === 'test_error'
                ? 'Pytest Execution Error'
                : statusData?.status === 'timeout'
                ? 'Repair Timed Out'
                : 'Repair Failed to Converge'}
            </p>
            <p className="text-rose-800/90 dark:text-rose-300/90">
              {statusData?.final_summary ||
                'Execution ended without achieving Pytest exit code 0 and reviewer approval.'}
            </p>
          </div>
        </div>
      )}

      {isPartialOrStalled && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 flex items-center gap-3 text-xs">
          <div className="h-8 w-8 rounded-md bg-amber-500/20 border border-amber-500/35 flex items-center justify-center text-amber-700 dark:text-amber-300 flex-shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold text-amber-900 dark:text-amber-200 text-sm">
              {statusData?.status === 'partially_repaired'
                ? 'Partially Repaired'
                : 'Repair Loop Stalled'}
            </p>
            <p className="text-amber-800/90 dark:text-amber-300/90">
              {statusData?.final_summary ||
                'Repeated failure signature or iteration cap halted further autonomous retries.'}
            </p>
          </div>
        </div>
      )}

      {isRejected && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 flex items-center gap-3 text-xs">
          <div className="h-8 w-8 rounded-md bg-amber-500/20 border border-amber-500/35 flex items-center justify-center text-amber-700 dark:text-amber-300 flex-shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold text-amber-900 dark:text-amber-200 text-sm">
              Reviewer Audit Rejected Patch
            </p>
            <p className="text-amber-800/90 dark:text-amber-300/90">
              The patch introduced side effects or regression risks flagged by the Reviewer Agent.
            </p>
          </div>
        </div>
      )}

      {statusData?.status === 'cancelled' && (
        <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0f172a] p-4 flex items-center gap-3 text-xs">
          <div className="h-8 w-8 rounded-md bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 flex-shrink-0">
            <XCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">Repair Run Cancelled</p>
            <p className="text-slate-600 dark:text-slate-300">
              The repair loop was halted at your request.
            </p>
          </div>
        </div>
      )}

      {showRetryPanel && isTerminal && !isSuccess && (
        <form
          onSubmit={handleConfirmRetry}
          className="rounded-lg border border-brand-500/35 bg-white dark:bg-[#0f172a] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-950 dark:text-slate-50 font-mono uppercase tracking-wider">
                Re-Run From Clean Baseline
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Creates an isolated fresh workspace copy from the original archive without overwriting this run.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-mono text-slate-700 dark:text-slate-300 tabular-nums">
              <span>Max Iterations:</span>
              <input
                type="number"
                min="1"
                max="10"
                value={retryMaxIterations}
                onChange={(e) => setRetryMaxIterations(Math.min(10, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div>
            <textarea
              rows={2}
              maxLength={2000}
              value={retryInstructions}
              onChange={(e) => setRetryInstructions(e.target.value)}
              placeholder="Optional updated repair hints or constraints..."
              aria-label="Updated repair hints or constraints"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRetryPanel(false)}
              className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isRetrying}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition disabled:opacity-60"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
              <span>{isRetrying ? 'Launching...' : 'Launch Retry Run'}</span>
            </button>
          </div>
        </form>
      )}

      {statusData?.custom_instructions && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b111e] px-4 py-2.5 flex items-start gap-2.5 text-xs">
          <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-brand-500/10 text-brand-700 dark:text-brand-300 border border-brand-500/25 shrink-0 mt-0.5">
            Hints
          </span>
          <p className="text-slate-700 dark:text-slate-300 leading-relaxed break-words">
            {statusData.custom_instructions}
          </p>
        </div>
      )}

      {statusData?.dependencies?.manifests?.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b111e] px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border shrink-0 ${
              statusData.dependencies.isolated
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
            }`}
          >
            Isolated Env · {statusData.dependencies.status}
          </span>
          <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
            {statusData.dependencies.manifests.join(', ')}
          </span>
          <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px] tabular-nums">
            ({statusData.dependencies.dependencies?.length || 0} package(s)
            {statusData.dependencies.duration_seconds !== null &&
            statusData.dependencies.duration_seconds !== undefined
              ? ` · ${Number(statusData.dependencies.duration_seconds).toFixed(1)}s`
              : ''}
            )
          </span>
        </div>
      )}

      {!loadError && <AgentStepper statusData={statusData} />}

      {!loadError && iterationTabs.length > 0 && (
        <div
          aria-label="Per-Iteration Inspector"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-slate-600 dark:text-slate-400">
            <span>Iteration Inspector</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
              {iterationTabs.length} recorded
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {iterationTabs.map((tabItem) => {
              const isSelected = inspectedIterationNumber === tabItem.iterNum;
              const dotClass =
                tabItem.outcome === 'passed'
                  ? 'bg-emerald-500'
                  : tabItem.outcome === 'failed'
                  ? 'bg-rose-500'
                  : tabItem.outcome === 'rejected'
                  ? 'bg-amber-500'
                  : 'bg-brand-500 animate-pulse';
              const passTotal =
                tabItem.testsPassed !== null && tabItem.testsFailed !== null
                  ? `${tabItem.testsPassed}/${tabItem.testsPassed + tabItem.testsFailed}`
                  : null;

              return (
                <button
                  key={tabItem.iterNum}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedIteration(tabItem.iterNum)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-mono transition tabular-nums ${
                    isSelected
                      ? 'border-brand-600 dark:border-brand-400 bg-brand-500/10 text-brand-700 dark:text-brand-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
                  <span>Iter {String(tabItem.iterNum).padStart(2, '0')}</span>
                  {passTotal && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">{passTotal}</span>
                  )}
                  {tabItem.durationSeconds !== null && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {tabItem.durationSeconds.toFixed(1)}s
                    </span>
                  )}
                </button>
              );
            })}

            {isPinned && (
              <button
                type="button"
                onClick={() => setSelectedIteration(null)}
                className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                {statusData?.status === 'running' ? 'Follow Live' : 'Jump to Latest'}
              </button>
            )}
          </div>

          {(stageTimings || tokenUsage) && (
            <div className="w-full pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  ['Baseline', 'initial_test'],
                  ['Architect', 'architect'],
                  ['Coder', 'coder'],
                  ['Pytest', 'pytest'],
                  ['Reviewer', 'reviewer'],
                ].map(([label, key]) => {
                  const durLabel = formatStageDuration(stageTimings?.[key]);
                  const tokLabel = formatTokenCount(tokenUsage?.[key]?.total_tokens);
                  if (!durLabel && !tokLabel) return null;
                  return (
                    <span
                      key={key}
                      className="px-2 py-0.5 rounded bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800"
                    >
                      {label}: {durLabel || '—'}
                      {tokLabel ? ` · ${tokLabel}` : ''}
                    </span>
                  );
                })}
              </div>
              {formatTokenCount(tokenUsage?.total?.total_tokens) && (
                <span
                  title={`Prompt: ${tokenUsage.total.prompt_tokens} · Completion: ${tokenUsage.total.completion_tokens}`}
                  className="text-slate-700 dark:text-slate-300 font-semibold"
                >
                  Iter {String(inspectedIterationNumber).padStart(2, '0')} Total: {formatTokenCount(tokenUsage.total.total_tokens)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div
        role="tablist"
        aria-label="Repair studio views"
        className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition ${
                isActive
                  ? 'border-brand-600 dark:border-brand-400 text-brand-700 dark:text-brand-300 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <tab.icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div>
        {activeTab === 'diff' && (
          <div className="space-y-4">
            {archPlan && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Compass className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <h2 className="font-semibold text-slate-950 dark:text-slate-50">
                      Architect Agent Strategy
                    </h2>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] text-slate-600 dark:text-slate-300 tabular-nums">
                    {archPlanInheritedFrom
                      ? `Reused from Iter ${String(archPlanInheritedFrom).padStart(2, '0')}`
                      : `Iteration ${String(inspectedIterationNumber).padStart(2, '0')}`}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{archPlan.summary}</p>
                {archPlan.relevant_files?.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    <span>Target Files:</span>
                    {archPlan.relevant_files.map((f, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#090d16] text-brand-700 dark:text-brand-300 border border-slate-200 dark:border-slate-700"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <MonacoDiff diffData={diffData} codeChange={codeChange} />
          </div>
        )}

        {activeTab === 'terminal' && (
          <Terminal
            output={testStdout}
            title={`Pytest Truth Console · Iteration ${String(inspectedIterationNumber).padStart(2, '0')}`}
            isRunning={isInspectingLiveIter}
          />
        )}

        {activeTab === 'review' && (
          <div className="max-w-2xl mx-auto py-2">
            <ReviewAudit reviewResult={reviewResult} pendingNote={reviewStatusNote} />
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider font-mono">
                Agent Execution Log
              </h2>
              {iterationTabs.length > 1 && (
                <button
                  type="button"
                  aria-pressed={filterTimelineByIter}
                  onClick={() => setFilterTimelineByIter((prev) => !prev)}
                  className={`text-[11px] font-mono px-2.5 py-1 rounded border transition tabular-nums ${
                    filterTimelineByIter
                      ? 'border-brand-600 dark:border-brand-400 bg-brand-500/10 text-brand-700 dark:text-brand-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {filterTimelineByIter
                    ? `Showing Iter ${String(inspectedIterationNumber).padStart(2, '0')} · Show All`
                    : `Filter to Iter ${String(inspectedIterationNumber).padStart(2, '0')}`}
                </button>
              )}
            </div>
            <div className="space-y-2.5 font-mono text-xs">
              {visibleTimeline.length === 0 ? (
                <p className="text-slate-600 dark:text-slate-300 font-sans">
                  {loadError
                    ? 'No execution events loaded while engine is unreachable.'
                    : filterTimelineByIter
                    ? `No telemetry events recorded for Iteration ${inspectedIterationNumber}.`
                    : 'Waiting for agent telemetry events...'}
                </p>
              ) : (
                visibleTimeline.map((ev, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap sm:flex-nowrap items-start gap-3 p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16]"
                  >
                    <span className="text-slate-600 dark:text-slate-400 text-[11px] w-16 flex-shrink-0 pt-0.5 tabular-nums">
                      {ev.timestamp || ev.time || `T+${i}s`}
                    </span>
                    {ev.iteration !== null && ev.iteration !== undefined && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 tabular-nums">
                        Iter {String(ev.iteration).padStart(2, '0')}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded text-[10px] uppercase font-semibold bg-brand-500/10 text-brand-700 dark:text-brand-300 border border-brand-500/25">
                      {ev.agent}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200 font-sans text-xs flex-1">
                      {ev.message || ev.description || ev.event_type}
                    </span>
                    {(formatStageDuration(ev.duration_seconds) || formatTokenCount(ev.token_usage?.total_tokens)) && (
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {[
                          formatStageDuration(ev.duration_seconds),
                          formatTokenCount(ev.token_usage?.total_tokens),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
