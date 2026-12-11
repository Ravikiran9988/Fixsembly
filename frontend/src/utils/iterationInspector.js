/**
 * Iteration Inspector state derivation for Repair Studio.
 * Keeps live "latest" tracking separate from pinned historical iteration review.
 */

function toDiffData(codeChange, fallbackLatestDiff = null) {
  if (fallbackLatestDiff) return fallbackLatestDiff;
  if (!codeChange) return null;
  if (codeChange.git_diff) {
    return {
      diff: codeChange.git_diff,
      changed_files: codeChange.changed_files?.length
        ? codeChange.changed_files
        : codeChange.file_path
        ? [codeChange.file_path]
        : [],
      additions: codeChange.additions || 0,
      deletions: codeChange.deletions || 0,
    };
  }
  if (codeChange.patch) {
    return {
      diff: codeChange.patch,
      changed_files: codeChange.file_path ? [codeChange.file_path] : [],
    };
  }
  return null;
}

function deriveOutcome(it, idx, totalCount, runStatus) {
  const tFailed = it?.tests_failed ?? it?.test_results?.failed ?? it?.tests?.failed ?? null;
  const approved = it?.approved ?? it?.review_result?.approved ?? it?.reviewer?.approved ?? null;
  const isLast = idx === totalCount - 1;

  if (approved === false) return 'rejected';
  if (tFailed === 0 && approved === true) return 'passed';
  if (tFailed === 0 && isLast && (runStatus === 'passed' || runStatus === 'already_passing')) {
    return 'passed';
  }
  if (tFailed !== null && tFailed > 0) return 'failed';
  if (isLast && runStatus === 'running') return 'running';
  return 'pending';
}

export function buildIterationInspectorModel({
  resultIterations = [],
  statusData = null,
  testResults = null,
  selectedIteration = null,
} = {}) {
  const sorted = [...(Array.isArray(resultIterations) ? resultIterations : [])].sort(
    (a, b) => (a?.iteration_number ?? a?.iteration ?? 0) - (b?.iteration_number ?? b?.iteration ?? 0)
  );

  const runStatus = statusData?.status || 'running';
  const iterationTabs = sorted.map((it, idx) => {
    const iterNum = it?.iteration_number ?? it?.iteration ?? idx + 1;
    const testsPassed = it?.tests_passed ?? it?.test_results?.passed ?? it?.tests?.passed ?? null;
    const testsFailed = it?.tests_failed ?? it?.test_results?.failed ?? it?.tests?.failed ?? null;
    const approved = it?.approved ?? it?.review_result?.approved ?? it?.reviewer?.approved ?? null;
    const durationSeconds = it?.duration_seconds ?? it?.test_results?.duration ?? null;

    return {
      iterNum,
      testsPassed,
      testsFailed,
      approved,
      durationSeconds,
      hasPatch: Boolean(it?.code_changes?.[0] || it?.coder),
      outcome: deriveOutcome(it, idx, sorted.length, runStatus),
    };
  });

  const hasExplicitSelection =
    selectedIteration !== null &&
    selectedIteration !== undefined &&
    sorted.some((it, idx) => (it?.iteration_number ?? it?.iteration ?? idx + 1) === selectedIteration);

  const isPinned = Boolean(hasExplicitSelection);

  const targetIterObj = isPinned
    ? sorted.find((it, idx) => (it?.iteration_number ?? it?.iteration ?? idx + 1) === selectedIteration) || null
    : sorted[sorted.length - 1] || null;

  const inspectedIterationNumber = targetIterObj
    ? targetIterObj.iteration_number ?? targetIterObj.iteration ?? 1
    : statusData?.current_iteration || 1;

  // Code diff & change
  const fallbackDiffIter = !isPinned
    ? [...sorted].reverse().find((it) => it?.code_changes?.length || it?.coder) || null
    : null;
  const codeChange =
    targetIterObj?.code_changes?.[0] ||
    targetIterObj?.coder ||
    fallbackDiffIter?.code_changes?.[0] ||
    fallbackDiffIter?.coder ||
    (!isPinned ? statusData?.code_change : null) ||
    null;

  const diffData = toDiffData(codeChange, !isPinned ? statusData?.latest_diff : null);

  // Architect plan (if reused on later iterations, resolve latest <= inspectedIterationNumber)
  let archPlan = targetIterObj?.architecture_plan || targetIterObj?.architect || null;
  let archPlanInheritedFrom = null;
  if (!archPlan) {
    const candidateIters = sorted.filter(
      (it, idx) => (it?.iteration_number ?? it?.iteration ?? idx + 1) <= inspectedIterationNumber
    );
    const sourceIter = [...candidateIters]
      .reverse()
      .find((it) => it?.architecture_plan || it?.architect);
    if (sourceIter) {
      archPlan = sourceIter.architecture_plan || sourceIter.architect;
      const srcNum = sourceIter.iteration_number ?? sourceIter.iteration ?? 1;
      if (srcNum !== inspectedIterationNumber) {
        archPlanInheritedFrom = srcNum;
      }
    } else if (!isPinned && statusData?.architecture_plan) {
      archPlan = statusData.architecture_plan;
    }
  }

  // Pytest console output
  const targetStdout = targetIterObj?.test_results?.stdout || targetIterObj?.tests?.stdout || '';
  const fallbackTestIter = !isPinned
    ? [...sorted].reverse().find((it) => it?.test_results?.stdout || it?.tests?.stdout) || null
    : null;
  const isLiveCurrentIter =
    runStatus === 'running' && inspectedIterationNumber === (statusData?.current_iteration || 1);

  let testStdout = '';
  if (isPinned) {
    testStdout =
      targetStdout ||
      (isLiveCurrentIter
        ? `Fixsembly test runner initializing subprocess pytest execution for Iteration ${inspectedIterationNumber}...`
        : `No Pytest console output recorded for Iteration ${inspectedIterationNumber}.`);
  } else {
    testStdout =
      statusData?.test_stdout ||
      targetStdout ||
      fallbackTestIter?.test_results?.stdout ||
      fallbackTestIter?.tests?.stdout ||
      testResults?.stdout ||
      (runStatus === 'running'
        ? 'Fixsembly test runner initializing subprocess pytest execution in isolated workspace...\nRunning test collection...'
        : 'No test console output available.');
  }

  // Reviewer audit result
  const fallbackReviewIter = !isPinned
    ? [...sorted].reverse().find((it) => it?.review_result || it?.reviewer) || null
    : null;
  const reviewResult = isPinned
    ? targetIterObj?.review_result || targetIterObj?.reviewer || null
    : targetIterObj?.review_result ||
      targetIterObj?.reviewer ||
      fallbackReviewIter?.review_result ||
      fallbackReviewIter?.reviewer ||
      statusData?.review_result ||
      null;

  const targetFailed = targetIterObj?.tests_failed ?? targetIterObj?.test_results?.failed ?? null;
  const reviewStatusNote =
    isPinned && !reviewResult && targetFailed !== null && targetFailed > 0
      ? `Reviewer Audit Gate skipped for Iteration ${inspectedIterationNumber} because Pytest recorded ${targetFailed} failure${targetFailed === 1 ? '' : 's'}.`
      : null;

  const stageTimings = targetIterObj?.stage_timings || null;
  const tokenUsage = targetIterObj?.token_usage || null;

  return {
    iterationTabs,
    isPinned,
    inspectedIterationNumber,
    isInspectingLiveIter: isLiveCurrentIter,
    codeChange,
    diffData,
    archPlan,
    archPlanInheritedFrom,
    testStdout,
    reviewResult,
    reviewStatusNote,
    stageTimings,
    tokenUsage,
  };
}

export function formatTokenCount(tokens) {
  if (typeof tokens !== 'number' || Number.isNaN(tokens) || tokens <= 0) {
    return null;
  }
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}k tok`;
  }
  return `${Math.round(tokens)} tok`;
}

export function formatStageDuration(seconds) {
  if (typeof seconds !== 'number' || Number.isNaN(seconds) || seconds < 0) {
    return null;
  }
  if (seconds < 0.01) {
    return '<0.01s';
  }
  return `${seconds.toFixed(2)}s`;
}

export function filterTimelineEvents(timeline = [], inspectedIterationNumber = 1, onlySelected = false) {
  const list = Array.isArray(timeline) ? timeline : [];
  if (!onlySelected) return list;
  return list.filter(
    (ev) =>
      ev?.iteration === inspectedIterationNumber ||
      (inspectedIterationNumber === 1 && ev?.iteration === 0)
  );
}
