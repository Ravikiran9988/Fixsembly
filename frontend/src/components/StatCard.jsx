export default function StatCard({ title, value, subtext, dotClass = 'bg-brand-500' }) {
  return (
    <div className="px-4 py-3.5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
          <span className="text-[11px] font-semibold uppercase tracking-wider font-mono text-slate-700 dark:text-slate-300 truncate">
            {title}
          </span>
        </div>
        {subtext && (
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 truncate">
            {subtext}
          </p>
        )}
      </div>

      <span className="font-mono text-lg font-semibold text-slate-950 dark:text-slate-50 tabular-nums shrink-0">
        {value}
      </span>
    </div>
  );
}
