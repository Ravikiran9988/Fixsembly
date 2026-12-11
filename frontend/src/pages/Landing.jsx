import { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Lock,
  Play,
  RotateCw,
  ShieldCheck,
  Terminal as TerminalIcon,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { loadDemoProject } from '../api/projects';
import { createRun, startRepair } from '../api/runs';
import { useToast } from '../context/ToastContext';
import { FixsemblyIcon } from '../assets/logo';
import {
  ASSAY_WELLS,
  CAPABILITY_ITEMS,
  FAQ_ITEMS,
  POLICY_SPEC,
  STUDIO_PILLARS,
  WORKFLOW_STAGES,
} from '../data/landingContent';

export default function Landing({ onOpenAuthModal }) {
  const { user, isGuest, enterAsGuest } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [selectedWellId, setSelectedWellId] = useState('pytest');
  const [selectedStudioId, setSelectedStudioId] = useState('inspector');
  const [brokenScreenshots, setBrokenScreenshots] = useState({});
  const [openFaqIdx, setOpenFaqIdx] = useState(0);
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const activeWell = ASSAY_WELLS.find((w) => w.id === selectedWellId) || ASSAY_WELLS[3];
  const activeStudio = STUDIO_PILLARS.find((p) => p.id === selectedStudioId) || STUDIO_PILLARS[0];

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.slice(1);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash]);

  const handleLaunchStudio = (destination = '/overview') => {
    if (!user && !isGuest) {
      onOpenAuthModal?.(destination);
      return;
    }
    navigate(destination);
  };

  const handleRunDemoDirectly = async () => {
    if (launchingDemo) return;
    setLaunchingDemo(true);
    try {
      if (!user && !isGuest) {
        await enterAsGuest('Guest Engineer');
      }
      const uploadRes = await loadDemoProject();
      const runRes = await createRun(uploadRes.project_id, 5);
      await startRepair(runRes.run_id);
      toast.success('Buggy Calculator demo repair launched');
      navigate(`/repair/${runRes.run_id}`);
    } catch {
      toast.info('Opening studio launcher to run the demo benchmark.');
      if (!user && !isGuest) {
        onOpenAuthModal?.('/repair/new');
      } else {
        navigate('/repair/new');
      }
    } finally {
      setLaunchingDemo(false);
    }
  };

  return (
    <div className="bg-[#f4f6fa] dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* =========================================================
          01 · HERO & SAMPLE VERIFICATION ASSAY MATRIX
         ========================================================= */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 border-x border-slate-200 dark:border-slate-800">
          {/* Left Value Column */}
          <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-between bg-white dark:bg-[#090d16] lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-slate-800">
            <div>
              <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.5rem] font-extrabold tracking-[-0.03em] leading-[1.02] text-slate-950 dark:text-slate-50 mb-5">
                Three Agents.{' '}
                <span className="text-brand-600 dark:text-brand-400">One Verified Fix.</span>
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-[54ch] mb-7">
                Stop shipping AI patches that only look right on paper. Fixsembly diagnoses failing Python code, edits source files with tests strictly locked, and requires{' '}
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 underline decoration-emerald-500/50">
                  OS subprocess Pytest Exit Code 0
                </span>{' '}
                plus an independent regression audit before packaging your fix.
              </p>

              {/* Strict 3-Action Hierarchy */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRunDemoDirectly}
                  disabled={launchingDemo}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition disabled:opacity-60 whitespace-nowrap"
                >
                  {launchingDemo ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span>{launchingDemo ? 'Starting Demo...' : 'Run Demo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleLaunchStudio('/overview')}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition whitespace-nowrap"
                >
                  <span>Launch Studio</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <Link
                  to="/docs"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-sm font-sans font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition whitespace-nowrap"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Explore Documentation</span>
                </Link>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              <span>GUEST MODE · NO SIGN-UP NEEDED FOR DEMO</span>
              <span>BENCHMARK: demo_projects/buggy_calculator.zip</span>
            </div>
          </div>

          {/* Right 4-Well Interactive Sample Specimen Matrix */}
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 dark-field-condenser relative overflow-hidden flex flex-col justify-between">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full text-slate-400/30 dark:text-slate-500/20"
              preserveAspectRatio="none"
            >
              <line x1="50%" y1="48" x2="50%" y2="100%" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
              <line x1="24" y1="53%" x2="100%" y2="53%" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
              <circle cx="50%" cy="53%" r="54" fill="none" stroke="currentColor" strokeWidth="1" />
            </svg>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-4 text-[10px] font-mono text-slate-600 dark:text-slate-300">
              <span className="font-semibold tracking-wider">SAMPLE SPECIMEN · BUGGY CALCULATOR</span>
              <span className="px-2 py-0.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-semibold">
                ILLUSTRATIVE PREVIEW
              </span>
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

      {/* Interactive Sample Inspection Bay */}
      <section className="border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
          <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b111e] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
              <TerminalIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeWell.inspection.heading}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                (Sample demonstration · click wells above or Run Demo for live execution)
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
          02 · HOW FIXSEMBLY WORKS
         ========================================================= */}
      <section id="how-it-works" className="scroll-mt-14 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800">
          <div className="px-6 sm:px-10 py-8 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-1.5">
                02 · How Fixsembly Works
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
                Four Focused Stages — Never One Model Marking Its Own Homework
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
                Diagnosis, code editing, subprocess testing, and regression review run as separate stages with hard handoff gates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleLaunchStudio('/repair/new')}
              className="text-xs font-sans font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Start with your own .zip</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            {WORKFLOW_STAGES.map((stage, idx) => (
              <div key={stage.step} className="p-6 flex flex-col justify-between gap-5 relative">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-2 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                      <span className={`h-2 w-2 rounded-full ${stage.dotClass}`} aria-hidden="true" />
                      STAGE {stage.step}
                    </span>
                    <span className={`text-[10px] font-mono font-semibold ${stage.accentClass}`}>
                      {stage.roleTag}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-slate-50 mb-2 flex items-center justify-between gap-2">
                    <span>{stage.role}</span>
                    {idx < WORKFLOW_STAGES.length - 1 && (
                      <ArrowRight className="hidden lg:inline h-3.5 w-3.5 text-slate-400 dark:text-slate-600 shrink-0" aria-hidden="true" />
                    )}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {stage.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{stage.boundary}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="px-6 py-3 bg-slate-50 dark:bg-[#0b111e] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <RotateCw className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
              <span>
                Non-zero Pytest exit or Reviewer rejection routes fresh failure context back into the next iteration (up to 1–10 configured attempts).
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Stall detector halts repeated identical failures automatically
            </span>
          </div>
        </div>
      </section>

      {/* =========================================================
          03 · EXPLORE REPAIR STUDIO
         ========================================================= */}
      <section id="studio" className="scroll-mt-14 border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800">
          <div className="px-6 sm:px-10 py-8 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end justify-between gap-4 bg-white dark:bg-[#0f172a]">
            <div>
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-1.5">
                03 · Explore Repair Studio
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
                Inspect Every Patch, Assertion, and Audit Verdict
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
                Repair Studio streams live SSE agent progress and preserves complete per-iteration artifacts so nothing runs as a black box.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleLaunchStudio('/overview')}
              className="text-xs font-sans font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Open Repair Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            {/* Left Interactive Studio Tour Selector */}
            <div role="tablist" aria-label="Repair Studio capabilities" className="lg:col-span-4 divide-y divide-slate-200 dark:divide-slate-800">
              {STUDIO_PILLARS.map((pillar) => {
                const isSelected = pillar.id === activeStudio.id;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedStudioId(pillar.id)}
                    className={`w-full text-left p-5 transition flex flex-col gap-1.5 ${
                      isSelected
                        ? 'bg-brand-600/[0.07] dark:bg-brand-500/10 border-l-2 border-brand-600 dark:border-brand-400'
                        : 'hover:bg-slate-50 dark:hover:bg-[#0b111e]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-display text-sm font-bold ${
                          isSelected ? 'text-brand-700 dark:text-brand-300' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {pillar.label}
                      </span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400 dark:text-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {pillar.shortDesc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right Captured Product Viewport + Capabilities Breakdown */}
            <div className="lg:col-span-8 p-5 sm:p-6 bg-slate-50/70 dark:bg-[#0b111e] flex flex-col justify-between gap-4">
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-[#090d16] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-slate-800 bg-[#0b111e] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                  <span>{activeStudio.caption}</span>
                  <span
                    className={
                      !brokenScreenshots[activeStudio.id]
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }
                  >
                    {!brokenScreenshots[activeStudio.id] ? 'REAL STUDIO CAPTURE' : 'STRUCTURED PREVIEW'}
                  </span>
                </div>

                {!brokenScreenshots[activeStudio.id] ? (
                  <img
                    src={activeStudio.screenshot}
                    alt={`${activeStudio.label} inside Fixsembly Repair Studio`}
                    loading="lazy"
                    onError={() =>
                      setBrokenScreenshots((prev) => ({ ...prev, [activeStudio.id]: true }))
                    }
                    className="w-full h-auto block object-cover border-b border-slate-800"
                  />
                ) : (
                  <div className="p-5 font-mono text-xs space-y-2 text-slate-200 bg-[#090d16]">
                    {activeStudio.previewLines.map((line, i) => (
                      <div key={i} className="px-3 py-1.5 rounded bg-[#0f172a] border border-slate-800 overflow-x-auto whitespace-pre">
                        {line}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700 dark:text-slate-300">
                {activeStudio.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2 leading-relaxed">
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          04 · FEATURES & CAPABILITIES
         ========================================================= */}
      <section id="features" className="scroll-mt-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800">
          <div className="px-6 sm:px-10 py-8 border-b border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-1.5">
              04 · Features & Capabilities
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
              Built for Real Python Repositories & Engineering Workflows
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
              Steer agents cleanly, resolve project dependencies in isolated virtualenvs, track latency/token usage, and export diffs even from partial runs.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:divide-x border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
            {CAPABILITY_ITEMS.slice(0, 3).map((feat) => (
              <div key={feat.code} className="p-6 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono font-semibold text-brand-600 dark:text-brand-400 tracking-wider mb-2">
                    {feat.code}
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-slate-50 mb-1.5">
                    {feat.title}
                  </h3>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mb-2">
                    {feat.benefit}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {feat.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:divide-x bg-white dark:bg-[#0f172a]">
            {CAPABILITY_ITEMS.slice(3, 6).map((feat) => (
              <div key={feat.code} className="p-6 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono font-semibold text-brand-600 dark:text-brand-400 tracking-wider mb-2">
                    {feat.code}
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-slate-50 mb-1.5">
                    {feat.title}
                  </h3>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mb-2">
                    {feat.benefit}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {feat.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================
          05 · TRUST & VERIFICATION GUARDRAILS
         ========================================================= */}
      <section id="trust" className="scroll-mt-14 border-b border-slate-200 dark:border-slate-800 bg-[#f4f6fa] dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 p-6 sm:p-8 lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-6">
            <div>
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-1.5">
                05 · Trust & Verification
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50 mb-3">
                Enforced Runtime Boundaries
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Autonomous code repair is only trustworthy when the engine cannot fake test assertions, leak sensitive workspace files, or loop indefinitely.
              </p>
            </div>

            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Test Files</span>
                <span className="text-brand-700 dark:text-brand-300 font-semibold">Immutable</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Pass Criterion</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Subprocess Exit 0</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Archive Boundaries</span>
                <span className="text-slate-900 dark:text-slate-100">50 MB · Traversal Guarded</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Run Termination</span>
                <span className="text-amber-700 dark:text-amber-300 font-semibold">Loop + Timeout Cap</span>
              </div>
            </div>

            <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <span className="font-semibold">Execution isolation disclosure:</span>{' '}
                Default local deployments execute uploaded Pytest suites in isolated workspace directories and per-run virtualenvs via host OS subprocesses (<code className="font-mono">LocalExecutionBackend</code>), rather than hardware VM sandboxes. Use <code className="font-mono">DockerExecutionBackend</code> when untrusted multi-tenant container isolation is required.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            {POLICY_SPEC.map((row) => (
              <div key={row.label} className="p-5 sm:px-8 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
                <div className="sm:col-span-4">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
                    <span>{row.label}</span>
                  </div>
                  <div className="text-[11px] font-mono text-brand-600 dark:text-brand-400 mt-1">
                    {row.value}
                  </div>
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
          06 · FAQ, DOCUMENTATION & FINAL CTA
         ========================================================= */}
      <section id="faq" className="scroll-mt-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 p-6 sm:p-8 lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-6">
            <div>
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-1.5">
                06 · FAQ & Reference
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50 mb-3">
                Common Questions
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Everything evaluators ask about supported Python repositories, Guest Mode, failed run exports, and runtime configuration.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Link
                to="/docs"
                className="inline-flex items-center gap-1.5 font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Read Architecture Documentation</span>
              </Link>
              <span className="text-slate-400">·</span>
              <Link
                to="/health"
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 hover:underline"
              >
                <span>Check Engine Health</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#0b111e] transition"
                  >
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-[68ch]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA & Developer Footer */}
      <footer className="bg-white dark:bg-[#0b111e]">
        <div className="max-w-7xl mx-auto border-x border-slate-200 dark:border-slate-800 px-6 sm:px-10 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
              Ready to watch failing tests turn green?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Run the Buggy Calculator benchmark in one click or enter Repair Studio to upload your own project.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRunDemoDirectly}
              disabled={launchingDemo}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              <span>{launchingDemo ? 'Starting Demo...' : 'Run Demo'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleLaunchStudio('/overview')}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition"
            >
              <span>Launch Studio</span>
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
            <a href="#how-it-works" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              How it works
            </a>
            <a href="#features" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              Features
            </a>
            <Link to="/docs" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              Docs
            </Link>
            <Link to="/health" className="hover:text-slate-950 dark:hover:text-slate-100 transition">
              Health
            </Link>
            <a
              href="https://github.com/Ravikiran9988/Fixsembly"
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
