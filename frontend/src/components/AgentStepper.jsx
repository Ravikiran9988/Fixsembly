import { CheckCircle2, Clock, XCircle, Loader2, Compass, Code2, FlaskConical, ShieldCheck } from 'lucide-react';
import { getRunStatusMeta } from '../utils/runStatus';
import { formatStageDuration, formatTokenCount } from '../utils/iterationInspector';

export default function AgentStepper({ statusData }) {
  if (!statusData) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin mr-2 text-brand-600 dark:text-brand-400" />
        <span>Loading execution graph...</span>
      </div>
    );
  }

  const {
    pipeline_nodes = [],
    current_node = '',
    status = 'running',
    current_iteration = 1,
    max_iterations = 5,
    token_usage = null,
  } = statusData;

  const nodeMetaMap = Array.isArray(pipeline_nodes)
    ? Object.fromEntries(
        pipeline_nodes
          .filter((item) => item && item.node)
          .map((item) => [item.node, item])
      )
    : {};

  const nodeStateMap = Array.isArray(pipeline_nodes)
    ? Object.fromEntries(
        pipeline_nodes
          .filter((item) => item && item.node)
          .map((item) => [item.node, item.status])
      )
    : pipeline_nodes && typeof pipeline_nodes === 'object'
    ? pipeline_nodes
    : {};

  const statusMeta = getRunStatusMeta(status);
  const runTotalTokensLabel = formatTokenCount(token_usage?.total_tokens);

  const steps = [
    {
      id: 'initial_test',
      name: 'Baseline Pytest',
      role: 'Test Suite Assessment',
      icon: FlaskConical,
      durationSeconds: nodeMetaMap.initial_test?.duration_seconds ?? null,
      tokenUsage: nodeMetaMap.initial_test?.token_usage ?? null,
      state:
        nodeStateMap.initial_test ||
        (current_node === 'initial_test' ? 'running' : 'pending'),
    },
    {
      id: 'architect',
      name: 'Architect Agent',
      role: 'Root Cause & Plan',
      icon: Compass,
      durationSeconds: nodeMetaMap.architect?.duration_seconds ?? null,
      tokenUsage: nodeMetaMap.architect?.token_usage ?? null,
      state:
        nodeStateMap.architect ||
        (current_node === 'architect' ? 'running' : 'pending'),
    },
    {
      id: 'coder',
      name: 'Coder Agent',
      role: 'Synthesizing Patch',
      icon: Code2,
      durationSeconds: nodeMetaMap.coder?.duration_seconds ?? null,
      tokenUsage: nodeMetaMap.coder?.token_usage ?? null,
      state:
        nodeStateMap.coder ||
        (current_node === 'coder' ? 'running' : 'pending'),
    },
    {
      id: 'pytest',
      name: 'Pytest Verification',
      role: 'Execution Truth',
      icon: FlaskConical,
      durationSeconds: nodeMetaMap.test?.duration_seconds ?? nodeMetaMap.pytest?.duration_seconds ?? null,
      tokenUsage: null,
      state:
        nodeStateMap.test ||
        nodeStateMap.pytest ||
        (current_node === 'test' || current_node === 'pytest' ? 'running' : 'pending'),
    },
    {
      id: 'reviewer',
      name: 'Reviewer Agent',
      role: 'Audit & Safety Gate',
      icon: ShieldCheck,
      durationSeconds: nodeMetaMap.reviewer?.duration_seconds ?? null,
      tokenUsage: nodeMetaMap.reviewer?.token_usage ?? null,
      state:
        nodeStateMap.reviewer ||
        (current_node === 'reviewer' ? 'running' : 'pending'),
    },
  ];

  function getStepStyle(state) {
    switch (state) {
      case 'completed':
        return {
          card: 'bg-emerald-500/5 border-emerald-500/35 text-emerald-800 dark:text-emerald-300',
          indicator: 'bg-emerald-600 text-white',
          stateIcon: CheckCircle2,
        };
      case 'running':
        return {
          card: 'bg-brand-500/10 border-brand-500/50 ring-2 ring-brand-500/20 text-brand-800 dark:text-brand-200',
          indicator: 'bg-brand-600 text-white',
          stateIcon: Loader2,
        };
      case 'failed':
        return {
          card: 'bg-rose-500/5 border-rose-500/35 text-rose-800 dark:text-rose-300',
          indicator: 'bg-rose-600 text-white',
          stateIcon: XCircle,
        };
      case 'skipped':
        return {
          card: 'bg-slate-100/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400',
          indicator: 'bg-slate-300 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
          stateIcon: Clock,
        };
      default:
        return {
          card: 'bg-slate-50/70 dark:bg-[#0b111e] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300',
          indicator: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
          stateIcon: Clock,
        };
    }
  }

  return (
    <div className="w-full bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-950 dark:text-slate-50 tracking-tight">
            Self-Healing Pipeline Stages
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Sequential autonomous execution gated by subprocess Pytest exit codes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {runTotalTokensLabel && (
            <span
              title={`Prompt: ${token_usage.prompt_tokens} · Completion: ${token_usage.completion_tokens}`}
              className="text-xs font-mono px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 tabular-nums"
            >
              {runTotalTokensLabel}
            </span>
          )}
          <span className="text-xs font-mono px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
            Iteration <span className="text-brand-600 dark:text-brand-400 font-semibold">{current_iteration}</span> / {max_iterations}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border ${statusMeta.badgeClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass} ${
                statusMeta.category === 'active' ? 'animate-pulse' : ''
              }`}
              aria-hidden="true"
            />
            {statusMeta.label}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {steps.map((step, idx) => {
          const style = getStepStyle(step.state);
          const StateIcon = style.stateIcon;
          const isCurrent = step.state === 'running';

          return (
            <div
              key={step.id}
              className={`flex flex-col justify-between p-3.5 rounded-md border transition-colors ${style.card}`}
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <div className={`h-7 w-7 rounded flex items-center justify-center ${style.indicator}`}>
                    <step.icon className="h-3.5 w-3.5" />
                  </div>
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 tabular-nums">
                    Stage 0{idx + 1}
                  </span>
                </div>

                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {step.name}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                  {step.role}
                </p>
              </div>

              <div className="mt-3 pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1 text-[11px] font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">State</span>
                  <span className="inline-flex items-center gap-1 font-semibold capitalize">
                    <StateIcon className={`h-3 w-3 ${isCurrent ? 'animate-spin' : ''}`} />
                    {step.state}
                  </span>
                </div>
                {(formatStageDuration(step.durationSeconds) || formatTokenCount(step.tokenUsage?.total_tokens)) && (
                  <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatStageDuration(step.durationSeconds) || '—'}</span>
                    <span>{formatTokenCount(step.tokenUsage?.total_tokens) || ''}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
