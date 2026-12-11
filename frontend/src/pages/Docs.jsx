import { BookOpen, CheckCircle2 } from 'lucide-react';

const EXIT_CODES = [
  { code: '0', meaning: 'All tests passed', routing: 'Advance to Reviewer regression gate' },
  { code: '1', meaning: 'Tests collected and failed', routing: 'Route diagnostics to next repair iteration' },
  { code: '2', meaning: 'Execution interrupted', routing: 'Surface error and halt iteration loop' },
  { code: '3 / 4', meaning: 'Internal or CLI usage error', routing: 'Flag test_error status' },
];

const AGENT_ROLES = [
  {
    name: 'Architect Agent',
    access: 'Read-only',
    summary:
      'Parses baseline Pytest tracebacks and the project tree to emit a strongly typed ArchitecturePlan naming probable root causes and target source files.',
  },
  {
    name: 'Coder Agent',
    access: 'Source writes only',
    summary:
      'Synthesizes minimal unified diffs or surgical file edits against target source files, with an automatic fallback handler for malformed diff headers.',
  },
  {
    name: 'Reviewer Agent',
    access: 'Audit gate',
    summary:
      'Audits Git diffs alongside before/after Pytest subprocess results to confirm root causes are fixed without introducing regressions.',
  },
];

export default function Docs() {
  return (
    <article className="max-w-3xl mx-auto py-2 space-y-10">
      <header className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50 flex items-center gap-2.5">
          <BookOpen className="h-6 w-6 text-brand-600 dark:text-brand-400 shrink-0" />
          <span>Fixsembly Architecture & Reference</span>
        </h1>
        <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 mt-2 max-w-[65ch] leading-relaxed">
          Three Agents. One Verified Fix. How Fixsembly pairs multi-agent code repair with OS subprocess Pytest verification.
        </p>
      </header>

      <section className="space-y-4">
        <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-slate-50">
          Autonomous Repair Lifecycle
        </h2>
        <p className="text-[15px] text-slate-700 dark:text-slate-300 leading-[1.7] max-w-[65ch]">
          Fixsembly accepts a failing Python repository archive, establishes an isolated ephemeral Git workspace, and executes a verification-gated loop orchestrated by a LangGraph StateGraph. Every transition between diagnosis, patching, and approval is logged via Server-Sent Events to Repair Studio.
        </p>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-4 font-mono text-xs text-slate-700 dark:text-slate-300 overflow-x-auto">
          <div className="text-brand-600 dark:text-brand-400 font-semibold mb-1.5">Execution Pipeline</div>
          <p className="leading-relaxed">
            Upload .ZIP → Baseline Pytest → Architect Analysis → Coder Patch → Pytest Exit Gate → Reviewer Audit → Verified Archive (.ZIP)
          </p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-slate-50">
          The Three Isolated Agents
        </h2>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] divide-y divide-slate-200 dark:divide-slate-800">
          {AGENT_ROLES.map((agent) => (
            <div key={agent.name} className="p-4 sm:p-5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {agent.name}
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] text-slate-700 dark:text-slate-300">
                  {agent.access}
                </span>
              </div>
              <p className="text-[14px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-[65ch]">
                {agent.summary}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-slate-50">
          Pytest Subprocess Truth Gate
        </h2>
        <p className="text-[15px] text-slate-700 dark:text-slate-300 leading-[1.7] max-w-[65ch]">
          LLMs are never asked to decide whether a fix works. Fixsembly relies solely on the exit code returned by executing Pytest inside an isolated subprocess:
        </p>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0b111e] border-b border-slate-200 dark:border-slate-800 font-mono text-[10px] uppercase text-slate-600 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Exit Code</th>
                <th className="px-4 py-2.5">Signal</th>
                <th className="px-4 py-2.5">Graph Routing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {EXIT_CODES.map((row) => (
                <tr key={row.code}>
                  <td className="px-4 py-2.5 font-mono font-semibold text-brand-600 dark:text-brand-400 tabular-nums">
                    {row.code}
                  </td>
                  <td className="px-4 py-2.5 text-slate-900 dark:text-slate-100 font-medium">
                    {row.meaning}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{row.routing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-slate-50">
          Security & Policy Enforcement
        </h2>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5 space-y-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Test File Immutability</span>
            </h3>
            <p className="text-[14px] text-slate-700 dark:text-slate-300 leading-relaxed mt-1 max-w-[65ch]">
              The Coder Agent cannot edit test modules (<code className="font-mono text-xs">test_*.py</code>,{' '}
              <code className="font-mono text-xs">*_test.py</code>). Any attempt to weaken or remove failing assertions is rejected by policy.
            </p>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Directory Traversal Containment</span>
            </h3>
            <p className="text-[14px] text-slate-700 dark:text-slate-300 leading-relaxed mt-1 max-w-[65ch]">
              Every file read and patch write resolves against the temporary workspace root; relative path escapes outside the workspace boundary fail closed.
            </p>
          </div>
        </div>
      </section>
    </article>
  );
}
