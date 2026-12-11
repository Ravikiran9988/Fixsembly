import { downloadRunPatch, downloadRunReport, downloadRunZip } from '../api/runs';

export const TERMINAL_RUN_STATUSES = [
  'passed',
  'already_passing',
  'failed',
  'stalled',
  'error',
  'cancelled',
  'partially_repaired',
  'reviewer_rejected',
  'test_error',
  'timeout',
];

export function isTerminalStatus(status) {
  return TERMINAL_RUN_STATUSES.includes(status);
}

export function getRunStatusMeta(status) {
  const normalized = (status || 'running').toLowerCase();

  if (normalized === 'passed' || normalized === 'already_passing') {
    return {
      category: 'pass',
      label: normalized.replace(/_/g, ' '),
      badgeClass:
        'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      dotClass: 'bg-emerald-500',
    };
  }

  if (
    normalized === 'failed' ||
    normalized === 'error' ||
    normalized === 'test_error' ||
    normalized === 'timeout'
  ) {
    return {
      category: 'fail',
      label: normalized.replace(/_/g, ' '),
      badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30',
      dotClass: 'bg-rose-500',
    };
  }

  if (
    normalized === 'stalled' ||
    normalized === 'partially_repaired' ||
    normalized === 'reviewer_rejected'
  ) {
    return {
      category: 'warn',
      label: normalized.replace(/_/g, ' '),
      badgeClass: 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30',
      dotClass: 'bg-amber-500',
    };
  }

  if (normalized === 'cancelled') {
    return {
      category: 'neutral',
      label: 'cancelled',
      badgeClass:
        'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
      dotClass: 'bg-slate-500',
    };
  }

  return {
    category: 'active',
    label: normalized.replace(/_/g, ' '),
    badgeClass: 'bg-brand-500/10 text-brand-700 dark:text-brand-300 border-brand-500/30',
    dotClass: 'bg-brand-500',
  };
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
    return '—';
  }
  return `${Math.round(Number(seconds))}s`;
}

async function saveDownloadedArtifact(fetcher, runId, filename) {
  if (!runId) return;
  const blob = await fetcher(runId);
  if (!(blob instanceof Blob)) {
    throw new Error('Unexpected download response format');
  }
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function triggerRunDownload(runId) {
  if (!runId) return;
  await saveDownloadedArtifact(downloadRunZip, runId, `fixsembly-repaired-${runId.slice(0, 8)}.zip`);
}

export async function triggerPatchDownload(runId) {
  if (!runId) return;
  await saveDownloadedArtifact(downloadRunPatch, runId, `fixsembly-patch-${runId.slice(0, 8)}.diff`);
}

export async function triggerReportDownload(runId) {
  if (!runId) return;
  await saveDownloadedArtifact(downloadRunReport, runId, `fixsembly-report-${runId.slice(0, 8)}.md`);
}
