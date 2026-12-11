import { useState, useRef, useEffect } from 'react';
import { Terminal as TerminalIcon, Copy, Check, Search, ArrowDown } from 'lucide-react';

export default function Terminal({ output = '', title = 'Pytest Execution Output', isRunning = false }) {
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const terminalRef = useRef(null);

  useEffect(() => {
    if (autoScroll && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [output, autoScroll]);

  const handleCopy = () => {
    navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = (output || 'No output recorded yet.').split('\n');
  const filteredLines = filter
    ? lines.filter((l) => l.toLowerCase().includes(filter.toLowerCase()))
    : lines;

  function formatLine(line) {
    if (line.includes('PASSED') || line.includes('passed') || line.includes('all tests pass')) {
      return 'text-emerald-400 font-semibold';
    }
    if (line.includes('FAILED') || line.includes('ERRORS') || line.includes('AssertionError') || line.startsWith('E   ')) {
      return 'text-rose-400 font-medium';
    }
    if (line.startsWith('rootdir:') || line.includes('test session starts')) {
      return 'text-sky-400';
    }
    if (line.includes('warning') || line.includes('Warning:')) {
      return 'text-amber-400';
    }
    return 'text-slate-200';
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#090d16] overflow-hidden flex flex-col h-[420px]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-[#0b111e] border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <TerminalIcon className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
          <span className="font-mono text-slate-900 dark:text-slate-200 font-semibold truncate">{title}</span>
          {isRunning && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-brand-500/35 bg-brand-500/10 text-brand-700 dark:text-brand-300 text-[10px] font-mono font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500 animate-pulse" aria-hidden="true" />
              Running
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              aria-label="Filter terminal output"
              placeholder="Filter log..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="bg-white dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 rounded-md pl-8 pr-2.5 py-1 text-[11px] font-mono text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 w-28 sm:w-40 transition"
            />
          </div>

          <button
            type="button"
            onClick={() => setAutoScroll(!autoScroll)}
            aria-pressed={autoScroll}
            className={`p-1.5 rounded-md border text-xs transition ${
              autoScroll
                ? 'bg-brand-500/15 border-brand-500/35 text-brand-700 dark:text-brand-300'
                : 'bg-white dark:bg-[#090d16] border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Auto-scroll to bottom"
            aria-label="Toggle auto-scroll"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#090d16] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-[11px] font-sans font-medium text-slate-700 dark:text-slate-200 transition"
            title="Copy output"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <div
        ref={terminalRef}
        className="flex-1 p-4 font-mono text-[12px] leading-relaxed overflow-y-auto terminal-scroll bg-[#090d16] text-slate-200"
      >
        {filteredLines.map((line, idx) => (
          <div key={idx} className="flex hover:bg-slate-800/40 px-1 rounded transition-colors">
            <span className="text-slate-400 select-none w-10 flex-shrink-0 text-right pr-3 font-mono text-[10px] tabular-nums">
              {idx + 1}
            </span>
            <span className={`whitespace-pre-wrap break-all ${formatLine(line)}`}>
              {line || ' '}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
