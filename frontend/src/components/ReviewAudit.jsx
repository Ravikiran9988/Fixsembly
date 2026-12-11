import { ShieldCheck, ShieldAlert, CheckCircle2, XCircle } from 'lucide-react';

export default function ReviewAudit({ reviewResult, pendingNote = null }) {
  if (!reviewResult) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-6 text-center text-slate-600 dark:text-slate-400">
        <ShieldCheck className="h-6 w-6 mx-auto mb-2 text-slate-400 dark:text-slate-500" />
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {pendingNote ? 'Reviewer Audit Gate Skipped' : 'Reviewer Audit Gate Pending'}
        </p>
        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
          {pendingNote ||
            'The Reviewer Agent audits the patch for regression risk once subprocess Pytest passes.'}
        </p>
      </div>
    );
  }

  const {
    approved = false,
    root_cause_fixed = false,
    regression_risk = 'low',
    reasoning = '',
    recommendation = '',
    issues = [],
    feedback = '',
    explanation = '',
  } = reviewResult;

  const rationale = reasoning || feedback || explanation;

  const riskKey = String(regression_risk || 'low').toLowerCase();
  const riskColor = {
    low: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
    medium: 'text-amber-800 dark:text-amber-300 bg-amber-500/10 border-amber-500/30',
    high: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/30',
  }[riskKey] || 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          {approved ? (
            <div className="h-8 w-8 rounded-md bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
            </div>
          ) : (
            <div className="h-8 w-8 rounded-md bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-700 dark:text-rose-400">
              <ShieldAlert className="h-4 w-4" />
            </div>
          )}
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider font-mono">
              Reviewer Audit Gate
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Independent safety and regression assessment
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-md border ${
            approved
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
          }`}
        >
          {approved ? 'APPROVED' : 'REJECTED'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3 flex items-center justify-between">
          <span className="text-xs text-slate-600 dark:text-slate-400">Root Cause Fixed</span>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            {root_cause_fixed ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Yes</span>
              </>
            ) : (
              <>
                <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                <span>No</span>
              </>
            )}
          </span>
        </div>

        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3 flex items-center justify-between">
          <span className="text-xs text-slate-600 dark:text-slate-400">Regression Risk</span>
          <span className={`text-[11px] font-mono uppercase px-2 py-0.5 rounded border font-semibold ${riskColor}`}>
            {regression_risk}
          </span>
        </div>
      </div>

      {(rationale || recommendation || issues.length > 0) && (
        <div className="space-y-3">
          {rationale && (
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Audit Rationale
              </p>
              <p className="whitespace-pre-wrap">{rationale}</p>
            </div>
          )}

          {recommendation && (
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Recommendation
              </p>
              <p className="whitespace-pre-wrap">{recommendation}</p>
            </div>
          )}

          {issues.length > 0 && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              <p className="text-[11px] font-mono uppercase tracking-wider mb-1.5">
                Flagged Concerns
              </p>
              <ul className="list-disc pl-4 space-y-1">
                {issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
