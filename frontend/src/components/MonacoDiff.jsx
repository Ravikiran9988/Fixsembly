import { useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import { Columns, AlignJustify, FileCode, Plus, Minus } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function MonacoDiff({ diffData, codeChange }) {
  const { isDark } = useTheme();
  const [sideBySide, setSideBySide] = useState(true);

  if (!diffData && !codeChange) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-8 text-center text-slate-600 dark:text-slate-400">
        <FileCode className="h-7 w-7 mx-auto mb-2 text-slate-400 dark:text-slate-500" />
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          No code modifications synthesized yet
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
          When the Coder Agent applies a targeted patch, the unified diff appears here.
        </p>
      </div>
    );
  }

  const rawDiff = diffData?.diff || codeChange?.git_diff || '';
  const changedFiles =
    diffData?.changed_files?.length
      ? diffData.changed_files
      : codeChange?.changed_files?.length
      ? codeChange.changed_files
      : codeChange?.file_path
      ? [codeChange.file_path]
      : [];
  const additions = diffData?.additions ?? codeChange?.additions ?? 0;
  const deletions = diffData?.deletions ?? codeChange?.deletions ?? 0;

  let originalContent = '';
  let modifiedContent = '';

  const isUnifiedDiff =
    Boolean(rawDiff) &&
    (/^@@\s+-\d+/m.test(rawDiff) ||
      /^diff --git\b/m.test(rawDiff) ||
      (/^(?:---|\+\+\+)\s+/m.test(rawDiff) && /^[+-][^+-]/m.test(rawDiff)));

  if (isUnifiedDiff) {
    const origLines = [];
    const modLines = [];
    const diffLines = rawDiff.split('\n');

    for (const line of diffLines) {
      if (
        line.startsWith('diff --git') ||
        line.startsWith('index ') ||
        line.startsWith('---') ||
        line.startsWith('+++') ||
        line.startsWith('@@')
      ) {
        continue;
      }
      if (line.startsWith('-')) {
        origLines.push(line.slice(1));
      } else if (line.startsWith('+')) {
        modLines.push(line.slice(1));
      } else if (line.startsWith(' ')) {
        origLines.push(line.slice(1));
        modLines.push(line.slice(1));
      } else {
        origLines.push(line);
        modLines.push(line);
      }
    }
    originalContent = origLines.join('\n');
    modifiedContent = modLines.join('\n');
  } else if (rawDiff || codeChange?.patch) {
    originalContent = '# Full-file rewrite (no pre-change baseline diff captured)';
    modifiedContent = rawDiff || codeChange.patch;
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] overflow-hidden flex flex-col h-[460px]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-[#0b111e] border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-2 overflow-x-auto">
          <FileCode className="h-4 w-4 text-brand-600 dark:text-brand-400 flex-shrink-0" />
          {changedFiles.map((f, i) => (
            <span
              key={i}
              className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono text-[11px]"
            >
              {f}
            </span>
          ))}

          {(additions > 0 || deletions > 0) && (
            <div className="flex items-center gap-2 font-mono text-[11px] ml-2 tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center">
                <Plus className="h-3 w-3" />
                {additions}
              </span>
              <span className="text-rose-700 dark:text-rose-400 inline-flex items-center">
                <Minus className="h-3 w-3" />
                {deletions}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-[#090d16] p-0.5 rounded-md border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSideBySide(true)}
            aria-pressed={sideBySide}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono transition ${
              sideBySide
                ? 'bg-white dark:bg-brand-500/20 text-brand-700 dark:text-brand-300 border border-slate-300 dark:border-brand-500/35 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
            }`}
            title="Side by side diff"
          >
            <Columns className="h-3 w-3" />
            <span className="hidden sm:inline">Split</span>
          </button>
          <button
            type="button"
            onClick={() => setSideBySide(false)}
            aria-pressed={!sideBySide}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono transition ${
              !sideBySide
                ? 'bg-white dark:bg-brand-500/20 text-brand-700 dark:text-brand-300 border border-slate-300 dark:border-brand-500/35 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
            }`}
            title="Inline diff"
          >
            <AlignJustify className="h-3 w-3" />
            <span className="hidden sm:inline">Inline</span>
          </button>
        </div>
      </div>

      <div className="flex-1 relative">
        <DiffEditor
          height="100%"
          language="python"
          original={originalContent}
          modified={modifiedContent}
          theme={isDark ? 'vs-dark' : 'light'}
          options={{
            renderSideBySide: sideBySide,
            readOnly: true,
            minimap: { enabled: false },
            fontSize: 12,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            fontFamily: 'JetBrains Mono, Consolas, monospace',
            wordWrap: 'on',
          }}
        />
      </div>
    </div>
  );
}
