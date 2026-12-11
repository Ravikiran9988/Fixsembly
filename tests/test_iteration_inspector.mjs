import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildIterationInspectorModel,
  filterTimelineEvents,
  formatTokenCount,
} from '../frontend/src/utils/iterationInspector.js';

const multiIterations = [
  {
    iteration_number: 1,
    tests_passed: 2,
    tests_failed: 1,
    approved: null,
    duration_seconds: 1.4,
    architecture_plan: {
      summary: 'Fix both off-by-one and sign error in calculator.py',
      relevant_files: ['calculator.py'],
    },
    code_changes: [
      {
        file_path: 'calculator.py',
        change_type: 'write',
        explanation: 'Attempt 1 fixed sign only',
        git_diff: '--- a/calculator.py\n+++ b/calculator.py\n@@ -1 +1 @@\n-def sub(a,b): return a+b\n+def sub(a,b): return a-b+1',
      },
    ],
    test_results: {
      passed: 2,
      failed: 1,
      exit_code: 1,
      stdout: 'FAILED test_calculator.py::test_sub - assert 3 == 2\n2 passed, 1 failed',
    },
    review_result: null,
  },
  {
    iteration_number: 2,
    tests_passed: 3,
    tests_failed: 0,
    approved: true,
    duration_seconds: 0.9,
    architecture_plan: null,
    code_changes: [
      {
        file_path: 'calculator.py',
        change_type: 'write',
        explanation: 'Attempt 2 removed +1 offset',
        git_diff: '--- a/calculator.py\n+++ b/calculator.py\n@@ -1 +1 @@\n-def sub(a,b): return a+b\n+def sub(a,b): return a-b',
      },
    ],
    test_results: {
      passed: 3,
      failed: 0,
      exit_code: 0,
      stdout: '3 passed in 0.90s',
    },
    review_result: {
      approved: true,
      root_cause_fixed: true,
      regression_risk: 'low',
      reasoning: 'Matches exact subtraction contract with clean minimal diff.',
      recommendation: 'Approve fix',
    },
  },
];

test('latest mode defaults to the final iteration and resolves inherited architect plan', () => {
  const model = buildIterationInspectorModel({
    resultIterations: multiIterations,
    statusData: { status: 'passed', current_iteration: 2 },
    testResults: { iterations: multiIterations },
    selectedIteration: null,
  });

  assert.equal(model.isPinned, false);
  assert.equal(model.inspectedIterationNumber, 2);
  assert.equal(model.iterationTabs.length, 2);
  assert.equal(model.iterationTabs[0].outcome, 'failed');
  assert.equal(model.iterationTabs[1].outcome, 'passed');
  assert.match(model.testStdout, /3 passed/);
  assert.match(model.diffData.diff, /return a-b$/m);
  assert.equal(model.reviewResult.approved, true);
  assert.equal(model.archPlan.summary, 'Fix both off-by-one and sign error in calculator.py');
  assert.equal(model.archPlanInheritedFrom, 1);
});

test('pinning iteration 1 isolates failed pytest output, attempt-1 diff, and skipped review note', () => {
  const model = buildIterationInspectorModel({
    resultIterations: multiIterations,
    statusData: { status: 'passed', current_iteration: 2 },
    testResults: { iterations: multiIterations },
    selectedIteration: 1,
  });

  assert.equal(model.isPinned, true);
  assert.equal(model.inspectedIterationNumber, 1);
  assert.match(model.testStdout, /2 passed, 1 failed/);
  assert.match(model.diffData.diff, /return a-b\+1/);
  assert.equal(model.reviewResult, null);
  assert.match(model.reviewStatusNote, /skipped/i);
  assert.equal(model.archPlanInheritedFrom, null);
});

test('pinning mid-flight iteration without test output does not bleed previous iteration stdout', () => {
  const inProgress = [
    multiIterations[0],
    {
      iteration_number: 2,
      tests_passed: null,
      tests_failed: null,
      approved: null,
      architecture_plan: null,
      code_changes: null,
      test_results: null,
      review_result: null,
    },
  ];

  const model = buildIterationInspectorModel({
    resultIterations: inProgress,
    statusData: { status: 'running', current_iteration: 2 },
    testResults: { iterations: inProgress },
    selectedIteration: 2,
  });

  assert.equal(model.inspectedIterationNumber, 2);
  assert.equal(model.diffData, null);
  assert.match(model.testStdout, /initializing|Iteration 2/i);
  assert.doesNotMatch(model.testStdout, /2 passed, 1 failed/);
});

test('filterTimelineEvents filters by selected iteration including baseline iter 0 for iter 1', () => {
  const timeline = [
    { iteration: 0, event_type: 'INITIAL_TEST_COMPLETED', message: 'Baseline' },
    { iteration: 1, event_type: 'CODER_COMPLETED', message: 'Iter 1 code' },
    { iteration: 2, event_type: 'CODER_COMPLETED', message: 'Iter 2 code' },
  ];

  const iter1Events = filterTimelineEvents(timeline, 1, true);
  assert.deepEqual(
    iter1Events.map((e) => e.message),
    ['Baseline', 'Iter 1 code']
  );

  const iter2Events = filterTimelineEvents(timeline, 2, true);
  assert.deepEqual(
    iter2Events.map((e) => e.message),
    ['Iter 2 code']
  );

  const allEvents = filterTimelineEvents(timeline, 2, false);
  assert.equal(allEvents.length, 3);
});

test('buildIterationInspectorModel exposes per-iteration stageTimings, tokenUsage, and formatTokenCount', () => {
  const timedIterations = [
    {
      ...multiIterations[0],
      stage_timings: { initial_test: 0.35, architect: 1.1, coder: 1.4, pytest: 0.45 },
      token_usage: {
        architect: { prompt_tokens: 400, completion_tokens: 80, total_tokens: 480 },
        coder: { prompt_tokens: 550, completion_tokens: 120, total_tokens: 670 },
        total: { prompt_tokens: 950, completion_tokens: 200, total_tokens: 1150 },
      },
    },
    {
      ...multiIterations[1],
      stage_timings: { coder: 0.8, pytest: 0.3, reviewer: 0.6 },
      token_usage: {
        coder: { prompt_tokens: 300, completion_tokens: 90, total_tokens: 390 },
        reviewer: { prompt_tokens: 250, completion_tokens: 50, total_tokens: 300 },
        total: { prompt_tokens: 550, completion_tokens: 140, total_tokens: 690 },
      },
    },
  ];

  const iter1 = buildIterationInspectorModel({
    resultIterations: timedIterations,
    statusData: { status: 'passed', current_iteration: 2 },
    testResults: { iterations: timedIterations },
    selectedIteration: 1,
  });

  assert.equal(iter1.stageTimings.architect, 1.1);
  assert.equal(iter1.tokenUsage.total.total_tokens, 1150);
  assert.equal(formatTokenCount(480), '480 tok');
  assert.equal(formatTokenCount(1640), '1.6k tok');
  assert.equal(formatTokenCount(null), null);
});
