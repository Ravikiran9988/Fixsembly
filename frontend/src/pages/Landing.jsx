import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Lock,
  Play,
  ShieldCheck,
  Terminal as TerminalIcon,
  Loader2,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { loadDemoProject } from '../api/projects';
import { createRun, startRepair } from '../api/runs';
import { useToast } from '../context/ToastContext';
import { FixsemblyIcon } from '../assets/logo';

const ASSAY_WELLS = [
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
      heading: 'Baseline Pytest Tracebacks',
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
      rightTitle: 'OS Subprocess Assessment',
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
      heading: 'Architect Root-Cause Plan',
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
      heading: 'Coder Patch Plate (calculator.py)',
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
    summary: '0.38s subprocess pass · Reviewer low-risk sign-off',
    restBorder: 'border-emerald-500/40 dark:border-emerald-500/45 hover:border-emerald-500/75',
    selectedBorder: 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/[0.06]',
    badgeClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/35',
    dotClass: 'bg-emerald-500',
    inspection: {
      heading: 'Verified Repair & Reviewer Sign-Off',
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
      rightTitle: 'OS Subprocess Pytest + Audit',
      rightLines: [
        { tone: 'muted', text: '$ pytest test_calculator.py -v' },
        { tone: 'pass', text: 'test_add ............................ PASSED' },
        { tone: 'pass', text: 'test_subtract ....................... PASSED' },
        { tone: 'pass', text: 'test_multiply ....................... PASSED' },
        { tone: 'pass', text: 'test_divide ......................... PASSED' },
        { tone: 'summary-pass', text: '4 passed in 0.38s (Exit Code: 0) · Reviewer: Approved' },
      ],
    },
  },
];

const SEQUENCE_STEPS = [
  {
    step: '01',
    name: 'Ingest Archive',
    detail: 'Extract failing Python .zip (up to 50 MB) into an isolated ephemeral Git repository.',
    invariant: 'Path traversal blocked',
  },
  {
    step: '02',
    name: 'Architect Diagnosis',
    detail: 'Read-only inspection parses baseline pytest tracebacks into a structured ArchitecturePlan.',
    invariant: 'Zero file mutations',
  },
  {
    step: '03',
    name: 'Coder Synthesis',
    detail: 'Writes surgical unified diffs against source files while test files stay strictly immutable.',
    invariant: 'test_*.py locked',
  },
  {
    step: '04',
    name: 'Pytest & Review Gate',
    detail: 'Authoritative OS subprocess exit code 0 triggers Reviewer regression sign-off and .zip export.',
    invariant: 'Exit code 0 required',
  },
];

const POLICY_SPEC = [
  {
    label: 'Ground-Truth Gate',
    value: 'Subprocess Pytest Exit Code',
    detail: 'LLMs never declare tests passing. Only an OS subprocess exit code of 0 advances a run to Reviewer approval.',
  },
  {
    label: 'Test File Immutability',
    value: 'test_*.py & *_test.py Locked',
    detail: 'Coder tool calls attempting to alter or weaken test assertions are blocked before disk write.',
  },
  {
    label: 'Workspace Containment',
    value: 'Ephemeral Git Sandboxes',
    detail: 'All file operations resolve strictly under the run workspace root; relative path escapes fail closed.',
  },
  {
    label: 'Stall Prevention',
    value: 'Automated Loop Detector',
    detail: 'Repeated identical failure signatures terminate early to prevent wasted tokens across 1–10 iterations.',
  },
];

export default function Landing() {
  const { user, isGuest, enterAsGuest } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [quickName, setQuickName] = useState('');
  const [selectedWellId, setSelectedWellId] = useState('pytest');
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const activeWell = ASSAY_WELLS.find((w) => w.id === selectedWellId) || ASSAY_WELLS[3];

  const handleQuickStart = async (e) => {
    e?.preventDefault();
    if (!user && !isGuest) {
      await enterAsGuest(quickName.trim() || 'Guest Engineer');
    }
    navigate('/repair/new');
  };

  const handleRunDemoDirectly = async () => {
    if (launchingDemo) return;
    setLaunchingDemo(true);
    try {
      if (!user && !isGuest) {
        await enterAsGuest(quickName.trim() || 'Guest Engineer');
      }
      const uploadRes = await loadDemoProject();
      const runRes = await createRun(uploadRes.project_id, 5);
      await startRepair(runRes.run_id);
      toast.success('Buggy Calculator repair launched');
      navigate(`/repair/${runRes.run_id}`);
    } catch (err) {
      toast.info('Opening New Repair studio to launch the demo benchmark.');
      navigate('/repair/new');
    } finally {
      setLaunchingDemo(false);
    }
  };

  return (
    <div className="bg-[#f4f6fa] dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* =========================================================
          FIRST VIEWPORT: DARK-FIELD ASSAY PLATE
         ========================================================= */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 border-x border-slate-200 dark:border-slate-800">
          {/* Left Dispatch Column */}
          <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-between bg-white dark:bg-[#090d16] lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-slate-800">
            <div>
              <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.5rem] font-extrabold tracking-[-0.03em] leading-[1.02] text-slate-950 dark:text-slate-50 mb-5">
                Three Agents.{' '}
                <span className="text-brand-600 dark:text-brand-400">One Verified Fix.</span>
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-[54ch] mb-7">
                Fixsembly runs failing Python repositories through isolated{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">Architect</span>,{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">Coder</span>, and{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">Reviewer</span>{' '}
                stages gated by real OS subprocess Pytest exit codes—taking code{' '}
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 underline decoration-emerald-500/50">
                  red to green, automatically
                </span>
                .
              </p>

              {/* Inline Dispatch Console */}
              <form onSubmit={handleQuickStart} className="space-y-3 max-w-xl">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    aria-label="Engineer or team name for guest session"
                    placeholder={
                      user
                        ? user.nickname || user.email
                        : isGuest
                        ? 'Guest session active'
                        : 'Enter engineer name (optional)...'
                    }
                    disabled={Boolean(user || isGuest)}
                    value={user ? user.nickname || user.email : isGuest ? 'Guest session active' : quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0f172a] text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 disabled:opacity-70"
                  />

                  <button
                    type="submit"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition whitespace-nowrap"
                  >
                    <span>Launch Studio</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleRunDemoDirectly}
                    disabled={launchingDemo}
                    className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md border border-emerald-600/45 dark:border-emerald-500/45 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-xs font-sans font-semibold transition disabled:opacity-60"
                  >
                    {launchingDemo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>{launchingDemo ? 'Launching Buggy Calculator...' : 'Run Buggy Calculator Demo'}</span>
                  </button>

                  <Link
                    to="/docs"
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-sans font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Architecture Docs</span>
                  </Link>
                </div>
              </form>
            </div>

            <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              <span>SPECIMEN: demo_projects/buggy_calculator.zip</span>
              <span>TRUTH SIGNAL: Pytest OS Exit Code 0</span>
            </div>
          </div>

          {/* Right 4-Well Interactive Specimen Matrix with Optical Condenser & SVG Reticle Crosshairs */}
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 dark-field-condenser relative overflow-hidden flex flex-col justify-between">
            {/* Optical dark-field reticle alignment ticks */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full text-slate-400/30 dark:text-slate-500/20"
              preserveAspectRatio="none"
            >
              <line x1="50%" y1="48" x2="50%" y2="100%" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
              <line x1="24" y1="53%" x2="100%" y2="53%" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
              <circle cx="50%" cy="53%" r="54" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>

            <div className="relative z-10 flex items-center justify-between mb-4 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              <span>VERIFICATION ASSAY PLATE</span>
              <span className="tabular-nums">SELECT WELL TO INSPECT</span>
            </div>

            <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
              {ASSAY_WELLS.map((well) => {
                const isSelected = well.id === activeWell.id;
                return (
                  <button
                    key={well.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedWellId(well.id)}
                    className={`well-focus-ring text-left p-4 rounded-lg border flex flex-col justify-between min-h-[144px] bg-white dark:bg-[#0f172a] ${
                      isSelected ? well.selectedBorder : well.restBorder
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full mb-3">
                      <span className="text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-400 tracking-wider truncate">
                        {well.coord}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${well.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${well.dotClass}`} aria-hidden="true" />
                        {well.badge}
                      </span>
                    </div>

                    <div>
                      <div className="font-mono text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        {well.title}
                      </div>
                      <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        {well.summary}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          INSPECTION BAY: COHESIVE CODE PLATE + PYTEST TRUTH
         ========================================================= */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
          <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111e] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-mono">
              <TerminalIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeWell.inspection.heading}
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-[11px] font-mono font-semibold tabular-nums ${activeWell.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${activeWell.dotClass}`} aria-hidden="true" />
              {activeWell.inspection.status}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="lg:col-span-7 p-5 sm:p-6">
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mb-3">
                {activeWell.inspection.leftTitle}
              </div>
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] divide-y divide-slate-200/60 dark:divide-slate-800/60 font-mono text-xs overflow-x-auto">
                {activeWell.inspection.leftLines.map((line, i) => (
                  <div
                    key={i}
                    className={`flex items-center px-3 py-1.5 whitespace-pre ${
                      line.type === 'del'
                        ? 'bg-rose-500/10 text-rose-900 dark:text-rose-200'
                        : line.type === 'add'
                        ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="w-5 shrink-0 select-none text-slate-500 dark:text-slate-400 font-semibold">
                      {line.gutter}
                    </span>
                    <span>{line.text}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 p-5 sm:p-6 bg-slate-50/70 dark:bg-[#0b111e]">
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 mb-3">
                {activeWell.inspection.rightTitle}
              </div>
              <div className="font-mono text-xs space-y-2 overflow-x-auto">
                {activeWell.inspection.rightLines.map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.tone === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5'
                        : line.tone === 'fail'
                        ? 'text-rose-700 dark:text-rose-400'
                        : line.tone === 'info'
                        ? 'text-sky-700 dark:text-sky-300'
                        : line.tone === 'summary-pass'
                        ? 'pt-2.5 mt-2 border-t border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : line.tone === 'summary-fail'
                        ? 'pt-2.5 mt-2 border-t border-slate-200 dark:border-slate-800 text-rose-700 dark:text-rose-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-300'
                    }
                  >
                    {line.tone === 'pass' && <Check className="h-3.5 w-3.5 shrink-0" />}
                    <span>{line.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          VERIFICATION PIPELINE SEQUENCE (SEQUENTIAL LEDGER)
         ========================================================= */}
      <section className="border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800">
          <div className="px-6 sm:px-10 py-8 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
                Verification-Gated Repair Loop
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
                Every run moves sequentially through four isolated stages until Pytest returns Exit Code 0 or the loop detector halts stalled retries.
              </p>
            </div>
            <Link
              to="/repair/new"
              className="text-xs font-sans font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Upload your .zip project</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            {SEQUENCE_STEPS.map((item) => (
              <div key={item.step} className="p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="text-xs font-mono font-semibold text-brand-600 dark:text-brand-400 mb-2">
                    STAGE {item.step}
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mb-2">
                    {item.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{item.invariant}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================
          SECURITY & BOUNDARY SPECIFICATION TABLE
         ========================================================= */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 p-6 sm:p-8 lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-6">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50 mb-3">
                Enforced Execution Guardrails
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Autonomous repair only earns trust when the patch engine cannot rewrite tests to pass or escape its workspace directory.
              </p>
            </div>

            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Test Files</span>
                <span className="text-brand-700 dark:text-brand-300 font-semibold">Immutable</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Sandbox Scope</span>
                <span className="text-slate-900 dark:text-slate-100">Ephemeral Git Root</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Pass Signal</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Exit Code 0</span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Lock className="h-4 w-4 text-brand-600 dark:text-brand-400 shrink-0" />
              <span>Policies enforced at runtime tool boundary</span>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            {POLICY_SPEC.map((row) => (
              <div key={row.label} className="p-5 sm:px-8 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                <div className="sm:col-span-4">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{row.label}</div>
                  <div className="text-[11px] font-mono text-brand-600 dark:text-brand-400 mt-0.5">{row.value}</div>
                </div>
                <p className="sm:col-span-8 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {row.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================
          CLOSING LAUNCH & DEVELOPER FOOTER
         ========================================================= */}
      <footer className="bg-white dark:bg-[#0b111e]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 px-6 sm:px-10 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
              Ready to watch failing tests turn green?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Start immediately in Guest Mode or inspect the live architecture reference.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleQuickStart}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition"
            >
              <span>Launch Repair Studio</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <Link
              to="/docs"
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition"
            >
              <span>Documentation</span>
            </Link>
          </div>
        </div>

        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 px-6 sm:px-10 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 font-sans">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <FixsemblyIcon size={18} />
            <span className="font-semibold text-slate-900 dark:text-slate-100">Fixsembly</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Three Agents. One Verified Fix.</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <Link to="/overview" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              Overview
            </Link>
            <Link to="/docs" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              Docs
            </Link>
            <Link to="/history" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              History
            </Link>
            <Link to="/health" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              Health
            </Link>
            <a
              href="https://github.com/Ravikiran9988/AegisCode"
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-950 dark:hover:text-slate-100 transition inline-flex items-center gap-1"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
