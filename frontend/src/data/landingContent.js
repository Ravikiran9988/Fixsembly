export const ASSAY_WELLS = [
  {
    id: 'baseline',
    coord: 'WELL A1 · BASELINE',
    badge: 'FAIL · EXIT 1',
    title: 'test_subtract / multiply / divide',
    summary: 'assert subtract(5, 3) == 2 → 8 (3 failed)',
    restBorder: 'border-rose-500/40 dark:border-rose-500/45 hover:border-rose-500/75',
    selectedBorder: 'border-rose-500 dark:border-rose-400 bg-rose-500/[0.06]',
    badgeClass: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/35',
    dotClass: 'bg-rose-500',
    inspection: {
      heading: 'Sample Specimen: Baseline Pytest Tracebacks',
      status: 'EXIT CODE 1 · 3 FAILED',
      leftTitle: 'test_calculator.py (Immutable Assertions)',
      leftLines: [
        { type: 'ctx', gutter: ' ', text: 'def test_subtract():' },
        { type: 'del', gutter: '>', text: '    assert subtract(5, 3) == 2   # Actual: 8' },
        { type: 'ctx', gutter: ' ', text: 'def test_multiply():' },
        { type: 'del', gutter: '>', text: '    assert multiply(3, 4) == 12  # Actual: 81' },
        { type: 'ctx', gutter: ' ', text: 'def test_divide():' },
        { type: 'del', gutter: '>', text: '    with pytest.raises(ValueError): divide(5, 0)' },
      ],
      rightTitle: 'OS Subprocess Assessment (Simulated)',
      rightLines: [
        { tone: 'muted', text: '$ pytest test_calculator.py -v' },
        { tone: 'pass', text: 'test_add ............................ PASSED' },
        { tone: 'fail', text: 'test_subtract ....................... FAILED (AssertionError)' },
        { tone: 'fail', text: 'test_multiply ....................... FAILED (AssertionError)' },
        { tone: 'fail', text: 'test_divide ......................... FAILED (ZeroDivisionError)' },
        { tone: 'summary-fail', text: '3 failed, 1 passed — Routed to Architect Agent' },
      ],
    },
  },
  {
    id: 'architect',
    coord: 'WELL A2 · ARCHITECT',
    badge: 'TRACED',
    title: 'calculator.py:15,20,25',
    summary: 'Read-only trace isolates 3 operator & guard defects',
    restBorder: 'border-sky-500/40 dark:border-sky-500/45 hover:border-sky-500/75',
    selectedBorder: 'border-sky-500 dark:border-sky-400 bg-sky-500/[0.06]',
    badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/35',
    dotClass: 'bg-sky-500',
    inspection: {
      heading: 'Sample Specimen: Architect Root-Cause Plan',
      status: 'READ-ONLY · NO FILE WRITES',
      leftTitle: 'ArchitecturePlan.target_files',
      leftLines: [
        { type: 'ctx', gutter: '·', text: 'Target: demo_projects/buggy_calculator/calculator.py' },
        { type: 'del', gutter: '!', text: 'L17: subtract(a, b) returns a + b instead of a - b' },
        { type: 'del', gutter: '!', text: 'L22: multiply(a, b) uses a**b exponentiation' },
        { type: 'del', gutter: '!', text: 'L27: divide(a, b) lacks b == 0 ValueError guard' },
      ],
      rightTitle: 'Isolated Role Constraints',
      rightLines: [
        { tone: 'info', text: '[Architect] Read-only file tools enabled' },
        { tone: 'info', text: '[Architect] Mapped calculator.py <- test_calculator.py' },
        { tone: 'muted', text: '[Architect] Output: typed ArchitecturePlan schema' },
        { tone: 'pass', text: '[Handoff] Targeted repair plan passed to Coder Agent' },
      ],
    },
  },
  {
    id: 'coder',
    coord: 'WELL B1 · CODER',
    badge: 'TESTS LOCKED',
    title: 'test_*.py Immutable',
    summary: 'Unified patch confined strictly to calculator.py',
    restBorder: 'border-brand-500/40 dark:border-brand-500/45 hover:border-brand-500/75',
    selectedBorder: 'border-brand-600 dark:border-brand-400 bg-brand-500/[0.07]',
    badgeClass: 'text-brand-700 dark:text-brand-300 bg-brand-500/10 border-brand-500/35',
    dotClass: 'bg-brand-500',
    inspection: {
      heading: 'Sample Specimen: Coder Patch Plate (calculator.py)',
      status: 'POLICY BOUND · TESTS IMMUTABLE',
      leftTitle: 'demo_projects/buggy_calculator/calculator.py',
      leftLines: [
        { type: 'ctx', gutter: ' ', text: '@@ -15,13 +15,15 @@ def subtract(a: float, b: float):' },
        { type: 'del', gutter: '-', text: '    return a + b' },
        { type: 'add', gutter: '+', text: '    return a - b' },
        { type: 'del', gutter: '-', text: '    return a**b' },
        { type: 'add', gutter: '+', text: '    return a * b' },
        { type: 'del', gutter: '-', text: '    return a / b' },
        { type: 'add', gutter: '+', text: '    if b == 0: raise ValueError("Cannot divide by zero")' },
        { type: 'add', gutter: '+', text: '    return a / b' },
      ],
      rightTitle: 'Anti-Tamper Policy Checks',
      rightLines: [
        { tone: 'info', text: 'test_calculator.py write attempt: BLOCKED BY POLICY' },
        { tone: 'info', text: 'Workspace scope: /workspaces/<id>/buggy_calculator' },
        { tone: 'pass', text: 'Git diff isolated to 1 source module (calculator.py)' },
        { tone: 'muted', text: 'Handing workspace to Pytest verification subprocess...' },
      ],
    },
  },
  {
    id: 'pytest',
    coord: 'WELL B2 · PYTEST',
    badge: 'EXIT 0',
    title: '4 / 4 Assertions Passed',
    summary: 'Subprocess Pytest Exit 0 + Reviewer regression sign-off',
    restBorder: 'border-emerald-500/40 dark:border-emerald-500/45 hover:border-emerald-500/75',
    selectedBorder: 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/[0.06]',
    badgeClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/35',
    dotClass: 'bg-emerald-500',
    inspection: {
      heading: 'Sample Specimen: Verified Repair & Audit Sign-Off',
      status: '4 / 4 PASSED · EXIT 0',
      leftTitle: 'calculator.py — Verified Unified Diff',
      leftLines: [
        { type: 'del', gutter: '-', text: '    return a + b    # subtract' },
        { type: 'add', gutter: '+', text: '    return a - b' },
        { type: 'del', gutter: '-', text: '    return a**b     # multiply' },
        { type: 'add', gutter: '+', text: '    return a * b' },
        { type: 'del', gutter: '-', text: '    return a / b    # divide' },
        { type: 'add', gutter: '+', text: '    if b == 0: raise ValueError("Cannot divide by zero")' },
        { type: 'add', gutter: '+', text: '    return a / b' },
      ],
      rightTitle: 'OS Subprocess Pytest + Audit (Simulated)',
      rightLines: [
        { tone: 'muted', text: '$ pytest test_calculator.py -v' },
        { tone: 'pass', text: 'test_add ............................ PASSED' },
        { tone: 'pass', text: 'test_subtract ....................... PASSED' },
        { tone: 'pass', text: 'test_multiply ....................... PASSED' },
        { tone: 'pass', text: 'test_divide ......................... PASSED' },
        { tone: 'summary-pass', text: '4 passed (Exit Code: 0) · Reviewer: Approved' },
      ],
    },
  },
];

export const WORKFLOW_STAGES = [
  {
    step: '01',
    role: 'Architect Agent',
    roleTag: 'READ-ONLY ANALYSIS',
    dotClass: 'bg-sky-400',
    accentClass: 'text-sky-600 dark:text-sky-400',
    summary:
      'Reads your project layout and baseline Pytest failure tracebacks to pinpoint what broke, why it failed, and which source files need attention.',
    boundary: 'Cannot edit files or rewrite tests',
  },
  {
    step: '02',
    role: 'Coder Agent',
    roleTag: 'SURGICAL PATCHES',
    dotClass: 'bg-brand-500',
    accentClass: 'text-brand-600 dark:text-brand-400',
    summary:
      'Applies minimal unified diffs strictly to source modules—with automatic recovery fallback if a diff header misaligns.',
    boundary: 'test_*.py & *_test.py strictly locked',
  },
  {
    step: '03',
    role: 'Pytest Gate',
    roleTag: 'EXECUTION TRUTH',
    dotClass: 'bg-amber-500',
    accentClass: 'text-amber-600 dark:text-amber-400',
    summary:
      'Runs targeted failing tests first, then executes the full repository Pytest suite in an isolated subprocess workspace.',
    boundary: 'OS Exit Code 0 is the sole pass signal',
  },
  {
    step: '04',
    role: 'Reviewer Agent',
    roleTag: 'REGRESSION AUDIT',
    dotClass: 'bg-emerald-500',
    accentClass: 'text-emerald-600 dark:text-emerald-400',
    summary:
      'Audits the exact Git diff against before/after Pytest results to confirm the root cause is resolved without risky side effects.',
    boundary: 'Only passing + approved runs unlock .zip',
  },
];

export const STUDIO_PILLARS = [
  {
    id: 'inspector',
    label: 'Per-Iteration Inspector',
    shortDesc: 'Compare attempt 01, 02, or Follow Live without log bleed.',
    screenshot: '/screenshots/studio-diffs.png',
    caption: 'Live Repair Studio · Per-iteration switcher, stage durations, token totals & Monaco diff view',
    highlights: [
      'Pin any historical iteration (`Iter 01`..`10`) or follow the active run live.',
      'See inherited Architect plans clearly attributed when reused cleanly across retries.',
      'Read exact wall-clock stage timings (`Baseline`, `Architect`, `Coder`, `Pytest`, `Reviewer`).',
    ],
    previewLines: [
      'ITER 01 [4/4 · 4.8s]   Baseline: 0.4s · Architect: 1.2s (840 tok) · Coder: 1.7s (1,120 tok) · Pytest: 0.5s · Reviewer: 1.0s (490 tok)',
      'Inherited Architect Plan: Verified from Iteration 01 · target_files=["calculator.py"]',
    ],
  },
  {
    id: 'diffs',
    label: 'Unified Git Diffs',
    shortDesc: 'Inspect side-by-side Monaco patches built from ephemeral Git commits.',
    screenshot: '/screenshots/studio-diffs.png',
    caption: 'Live Repair Studio · Git-tracked unified diff viewer highlighting minimal source changes',
    highlights: [
      'Monaco diff editor compares pre-repair baseline against synthesized edits.',
      'Side-by-side file chips show exact modules modified and `+`/`-` line counts.',
      'Guaranteed clean separation: sibling `.venv` environments stay outside Git tracking.',
    ],
    previewLines: [
      '--- a/calculator.py',
      '+++ b/calculator.py',
      '-    return a + b    +    return a - b',
    ],
  },
  {
    id: 'terminal',
    label: 'Pytest Truth Terminal',
    shortDesc: 'Searchable dark-field stdout/stderr console with exact exit codes.',
    screenshot: '/screenshots/studio-terminal.png',
    caption: 'Live Repair Studio · Filterable Pytest Truth Console with semantic assertion highlighting',
    highlights: [
      'Always dark-field console preserves high-contrast readability across light/dark UI modes.',
      'Filter lines in place, jump to failures, or copy full test logs to your clipboard.',
      'Per-iteration isolation guarantees previous test runs never bleed into active attempts.',
    ],
    previewLines: [
      'test_calculator.py::test_add PASSED',
      'test_calculator.py::test_subtract PASSED',
      '================ 4 passed in 0.14s (EXIT CODE 0) ================',
    ],
  },
  {
    id: 'audit',
    label: 'Reviewer Audit Gate',
    shortDesc: 'Structured regression check with explicit rationale and approval status.',
    screenshot: '/screenshots/studio-audit.png',
    caption: 'Live Repair Studio · Reviewer Agent regression gate and structured verdict ledger',
    highlights: [
      'Records `Root Cause Fixed`, `Regression Risk`, written rationale, and recommendation.',
      'Blocks unverified `.zip` exports when tests fail, stall, or introduce side effects.',
      'Explicitly reports when review was skipped because Pytest failed on that iteration.',
    ],
    previewLines: [
      'Verdict: APPROVED · Root Cause Fixed: Yes · Regression Risk: Low',
      'Rationale: Surgical operator fixes in calculator.py verified by 4/4 passing subprocess tests.',
    ],
  },
  {
    id: 'timeline',
    label: 'Agent Execution Timeline',
    shortDesc: 'Real-time SSE event feed with REST fallback and per-iteration filters.',
    screenshot: '/screenshots/studio-timeline.png',
    caption: 'Live Repair Studio · Real-time SSE Agent Execution Log with per-stage telemetry',
    highlights: [
      'Streams step transitions (`ARCHITECT`, `CODER`, `PYTEST`, `REVIEWER`) via Server-Sent Events.',
      'Displays per-event duration and LLM token consumption with tabular precision.',
      'One-click filter isolates telemetry events for whichever iteration you are inspecting.',
    ],
    previewLines: [
      '[Iter 01] Dependency Resolver   Isolated environment checked (no external manifests)',
      '[Iter 01] Architect Agent       Analyzed test_calculator.py tracebacks (1.2s · 840 tok)',
      '[Iter 01] Reviewer Agent        Approved minimal fix after Exit Code 0 (1.0s · 490 tok)',
    ],
  },
];

export const CAPABILITY_ITEMS = [
  {
    code: '01 · STEERING',
    title: 'Custom Repair Instructions (Hints)',
    benefit: 'Enforce domain constraints before a single line changes.',
    detail:
      'Add optional plain-English hints (e.g. preserve public signatures or avoid new dependencies). Passed directly to Architect, Coder (including patch-recovery prompts), and Reviewer.',
  },
  {
    code: '02 · RE-RUNS',
    title: 'Isolated Retry & Clean Cloning',
    benefit: 'Experiment with new hints or iteration budgets safely.',
    detail:
      'Re-run any completed or stalled job from Studio or History with updated max iterations or instructions—cloning a fresh clean baseline without overwriting prior runs.',
  },
  {
    code: '03 · TELEMETRY',
    title: 'Stage Timings & Token Usage',
    benefit: 'Know the exact latency and token cost of every step.',
    detail:
      'Monotonic timers and provider token counters break down prompt/completion totals across Baseline Pytest, Architect, Coder, Verification, and Reviewer.',
  },
  {
    code: '04 · DEPENDENCIES',
    title: 'Isolated .venv Provisioning',
    benefit: 'Bring repositories using real Python packages, not just stdlib.',
    detail:
      'Detects requirements.txt and pyproject.toml, rejects unsafe traversal/flags, caches a sibling workspace .venv fingerprint, and ensures pytest is ready inside it.',
  },
  {
    code: '05 · ARTIFACTS',
    title: 'Patch .DIFF & Audit .MD Exports',
    benefit: 'Always walk away with actionable artifacts, pass or fail.',
    detail:
      'Export the latest synthesized unified .diff patch or full Markdown engineering report on any terminal run—even rejected, partial, timed-out, or stalled jobs.',
  },
  {
    code: '06 · LIFECYCLE',
    title: 'Run Deletion & 24h Workspace TTL',
    benefit: 'Keep disk storage and run history clean automatically.',
    detail:
      'Two-step Delete removes inactive runs along with their orphaned projects and sibling .venv folders, backed by an automatic startup and periodic 24-hour TTL cleanup sweep.',
  },
];

export const POLICY_SPEC = [
  {
    label: 'Test File Immutability',
    value: 'test_*.py & *_test.py Locked',
    detail:
      'Coder writes, deletes, or unified patches touching test modules are blocked at the tool policy boundary before modifying disk—making "cheating the tests" impossible.',
  },
  {
    label: 'Ground-Truth Verification',
    value: 'OS Subprocess Exit Code 0',
    detail:
      'Agents never declare success themselves. Only a real Pytest process returning exit code 0 advances a run to Reviewer inspection and verified .zip packaging.',
  },
  {
    label: 'Workspace & Archive Guards',
    value: 'Bounded Extraction + Git Root',
    detail:
      'Upload ingestion enforces 50 MB / 500-file caps and blocks ../ traversal, symlinks, binaries (.exe/.dll/.so), and zip bombs; runtime reads/writes stay confined to the run workspace.',
  },
  {
    label: 'Loop & Stall Prevention',
    value: 'Failure Signature Detection',
    detail:
      'The LangGraph state machine fingerprints Pytest failure signatures across iterations and halts stalled loops early instead of burning quota retrying identical broken fixes.',
  },
  {
    label: 'Hard Execution Bounds',
    value: 'Per-Stage Timeouts + Secret Exclusions',
    detail:
      'Pytest runs (60s), dependency installs (120s), and workflow windows enforce strict cutoffs, while .zip exports strip .env, *.db, credentials, .git, and .venv directories.',
  },
];

export const FAQ_ITEMS = [
  {
    q: 'What Python projects can Fixsembly repair?',
    a: 'Any Python project packaged as a .zip archive (up to 50 MB, max 500 files) with a pytest-discoverable test suite. Projects may include third-party packages via requirements.txt or pyproject.toml (PEP 621 runtime/test/dev extras or Poetry tables), which Fixsembly resolves into a sibling workspace virtual environment.',
  },
  {
    q: 'Do I need to create an account before trying Fixsembly?',
    a: 'No. Click Run Demo on the hero or Launch Studio → Guest Access to immediately start repairs. Guest Mode issues a persistent browser session ID cleanly isolated per browser; registering with email + password adds portable JWT sign-in across devices.',
  },
  {
    q: 'What happens when a repair fails, stalls, or is rejected by the Reviewer?',
    a: 'Unverified fixes never unlock the green Verified Fix (.ZIP) archive (the download endpoint returns HTTP 409). You still keep full visibility: inspect every iteration diff and Pytest traceback, download the synthesized .diff patch or complete .md audit report, or trigger a fresh Retry Run with refined repair hints.',
  },
  {
    q: 'Which LLM models power the agents?',
    a: 'Fixsembly runs on Groq-hosted structured JSON Schema models (StrictGroqLLMProvider defaulting to openai/gpt-oss-120b with optional per-role Architect, Coder, and Reviewer overrides), plus local Ollama (qwen2.5-coder:7b) or deterministic mock mode for offline automated tests.',
  },
  {
    q: 'Are sensitive files excluded when downloading the repaired project?',
    a: 'Yes. Verified .zip packaging explicitly strips .env, .env.*, *.db, secrets, credentials, __pycache__, .git, .pytest_cache, and virtual environments, and verifies every zipped file stays strictly inside the run workspace.',
  },
];
