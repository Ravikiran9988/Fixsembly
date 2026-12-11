import { Editor } from '@monaco-editor/react';
import { FileCode, Plus, Minus } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function MonacoDiff({ diffData, codeChange }) {
  const { isDark } = useTheme();

  if (!diffData && !codeChange) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-8 text-center text-slate-600 dark:text-slate-400">
        <FileCode className="h-7 w-7 mx-auto mb-2 text-slate-400 dark:text-slate-500" />
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          No code modifications synthesized yet
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
          The exact patch will appear here after the Coder Agent changes a file.
        </p>
      </div>
    );
  }

  // Display the source patch verbatim. Reconstructing a unified diff into two
  // complete files loses unchanged regions between hunks and can misrepresent
  // the change, so the read-only editor intentionally preserves the patch.
  const patch =
    diffData?.diff ||
    codeChange?.git_diff ||
    codeChange?.patch ||
    '# Patch text is not available for this change.';

  const changedFiles = Array.isArray(diffData?.changed_files) && diffData.changed_files.length
    ? diffData.changed_files
    : Array.isArray(codeChange?.changed_files) && codeChange.changed_files.length
      ? codeChange.changed_files
      : codeChange?.file_path
        ? [codeChange.file_path]
        : [];

  const additions = diffData?.additions ?? codeChange?.additions ?? null;
  const deletions = diffData?.deletions ?? codeChange?.deletions ?? null;
  const language = diffData?.diff || codeChange?.git_diff
    ? 'diff'
    : codeChange?.file_path?.endsWith('.py')
      ? 'python'
      : 'plaintext';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] overflow-hidden flex flex-col h-[460px]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-[#0b111e] border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-2 overflow-x-auto min-w-0">
          <FileCode className="h-4 w-4 text-brand-600 dark:text-brand-400 flex-shrink-0" />
          {changedFiles.length ? (
            changedFiles.map((file, index) => (
              <span
                key={`${file}-${index}`}
                className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono text-[11px] whitespace-nowrap"
              >
                {file}
              </span>
            ))
          ) : (
            <span className="text-slate-500 dark:text-slate-400 font-mono">Patch preview</span>
          )}
        </div>

        {(additions !== null || deletions !== null) && (
          <div className="flex items-center gap-2 font-mono text-[11px] ml-2 tabular-nums flex-shrink-0">
            {additions !== null && (
              <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5">
                <Plus className="h-3 w-3" />
                {additions}
              </span>
            )}
            {deletions !== null && (
              <span className="text-rose-700 dark:text-rose-400 inline-flex items-center gap-0.5">
                <Minus className="h-3 w-3" />
                {deletions}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 relative">
        <Editor
          height="100%"
          language={language}
          value={patch}
          theme={isDark ? 'vs-dark' : 'light'}
          options={{
            readOnly: true,
            domReadOnly: true,
            minimap: { enabled: false },
            fontSize: 12,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            fontFamily: 'JetBrains Mono, Consolas, monospace',
            wordWrap: 'on',
            renderWhitespace: 'selection',
            folding: true,
            contextmenu: false,
            selectionHighlight: false,
          }}
        />
      </div>
    </div>
  );
}
