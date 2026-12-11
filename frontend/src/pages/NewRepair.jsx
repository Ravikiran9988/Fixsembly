import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileArchive,
  PlayCircle,
  Sliders,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Info,
  Play,
  ArrowRight,
  MessageSquareText,
} from 'lucide-react';
import { uploadProject, loadDemoProject } from '../api/projects';
import { createRun, startRepair } from '../api/runs';
import { useToast } from '../context/ToastContext';

export default function NewRepair() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const toast = useToast();

  const [file, setFile] = useState(null);
  const [maxIterations, setMaxIterations] = useState(5);
  const [customInstructions, setCustomInstructions] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [stepState, setStepState] = useState('');
  const [error, setError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const MAX_FILE_SIZE_MB = 50;

  const validateFile = (f) => {
    if (!f.name.toLowerCase().endsWith('.zip')) return 'Only .zip archives are supported.';
    if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      return `File exceeds ${MAX_FILE_SIZE_MB} MB limit (got ${(f.size / 1024 / 1024).toFixed(1)} MB).`;
    }
    return null;
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (!dropped) return;
    const err = validateFile(dropped);
    if (err) {
      setError(err);
    } else {
      setFile(dropped);
      setError('');
    }
  };

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (!selected) return;
    const err = validateFile(selected);
    if (err) {
      setError(err);
      setFile(null);
    } else {
      setFile(selected);
      setError('');
    }
  };

  const handleLaunchDemo = async () => {
    setIsUploading(true);
    setStepState('1/3 Loading Buggy Calculator benchmark project...');
    setError('');

    try {
      toast.info('Loading Buggy Calculator benchmark...');
      const uploadRes = await loadDemoProject();
      const projectId = uploadRes.project_id;

      setStepState('2/3 Executing baseline Pytest assessment...');
      const runRes = await createRun(projectId, maxIterations, customInstructions);
      const runId = runRes.run_id;

      if (runRes.status === 'passed') {
        toast.success('Project tests already pass');
        navigate(`/repair/${runId}`);
        return;
      }

      setStepState('3/3 Deploying Architect, Coder & Reviewer loop...');
      await startRepair(runId);

      toast.success('Demo repair launched');
      navigate(`/repair/${runId}`);
    } catch (err) {
      setError(err.message || 'Failed to initialize demo benchmark.');
      toast.error(err.message || 'Demo launch failed');
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a Python project .zip archive.');
      return;
    }

    setIsUploading(true);
    setError('');

    try {
      setStepState('1/3 Extracting & validating project archive...');
      const uploadRes = await uploadProject(file);
      const projectId = uploadRes.project_id;

      setStepState('2/3 Executing baseline Pytest assessment...');
      const runRes = await createRun(projectId, maxIterations, customInstructions);
      const runId = runRes.run_id;

      if (runRes.status === 'passed') {
        navigate(`/repair/${runId}`);
        return;
      }

      setStepState('3/3 Deploying Architect, Coder & Reviewer agents...');
      await startRepair(runId);

      navigate(`/repair/${runId}`);
    } catch (err) {
      setError(err.message || 'Failed to start repair run.');
      setIsUploading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50 flex items-center gap-2.5">
          <PlayCircle className="h-5 w-5 text-brand-600 dark:text-brand-400" />
          <span>Launch Autonomous Repair</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
          Upload a failing Python repository archive (.zip) or run the built-in Buggy Calculator benchmark.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Ruled Assay Compartment Plate */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden"
      >
        {/* Compartment 01: Built-in Demo Benchmark */}
        <div className="p-5 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70 dark:bg-[#0b111e]">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
              <Play className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-xs font-semibold text-slate-950 dark:text-slate-50">
                Built-in Benchmark: Buggy Calculator
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Loads <code className="font-mono">demo_projects/buggy_calculator.zip</code> (3 intentional arithmetic faults) directly into Studio.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLaunchDemo}
            disabled={isUploading}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-emerald-600/40 dark:border-emerald-500/40 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Launch Demo Fix</span>
          </button>
        </div>

        {/* Compartment 02: Archive Dropzone */}
        <div className="p-5 sm:p-6">
          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">
            Specimen Upload (.zip)
          </div>
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload Python project zip archive"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-md border-2 border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-brand-500 bg-brand-500/10'
                : file
                ? 'border-emerald-500/60 bg-emerald-500/5'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#090d16] hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".zip"
              className="hidden"
            />

            {file ? (
              <div className="space-y-3">
                <div className="h-11 w-11 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <FileArchive className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-950 dark:text-slate-50">{file.name}</p>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                    {(file.size / 1024 / 1024).toFixed(2)} MB · Ready for baseline Pytest assessment
                  </p>
                </div>
                <span className="inline-block text-xs font-medium text-brand-600 dark:text-brand-400 underline">
                  Click or drop another .zip file to replace
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="h-11 w-11 rounded-md bg-brand-500/10 border border-brand-500/25 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Drop your Python project archive (.zip) here
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    or press Enter / click to browse (max {MAX_FILE_SIZE_MB} MB)
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-sans text-slate-600 dark:text-slate-300 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> Auto-extract
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> Ephemeral Git repo
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> OS Pytest subprocess
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Compartment 03: Iteration Budget */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="max-iterations-slider" className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Sliders className="h-4 w-4 text-brand-600 dark:text-brand-400" />
              <span>Maximum Repair Iterations</span>
            </label>
            <span className="text-xs font-mono font-semibold text-brand-700 dark:text-brand-300 bg-brand-500/10 border border-brand-500/25 px-2.5 py-0.5 rounded tabular-nums">
              {maxIterations} Iteration{maxIterations > 1 ? 's' : ''}
            </span>
          </div>

          <input
            id="max-iterations-slider"
            type="range"
            min="1"
            max="10"
            value={maxIterations}
            onChange={(e) => setMaxIterations(parseInt(e.target.value, 10))}
            className="fx-range"
          />

          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            <span>Fast (1–2)</span>
            <span>Recommended (5)</span>
            <span>Deep search (10)</span>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-md bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
            <Info className="h-4 w-4 text-brand-600 dark:text-brand-400 flex-shrink-0 mt-0.5" />
            <span>
              If repeated iterations fail with identical traces, Fixsembly’s loop detector halts early to conserve LLM tokens.
            </span>
          </div>
        </div>

        {/* Compartment 04: Optional Repair Hints / Constraints */}
        <div className="p-5 sm:p-6 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="repair-custom-instructions"
              className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <MessageSquareText className="h-4 w-4 text-brand-600 dark:text-brand-400" />
              <span>Repair Hints / Constraints (Optional)</span>
            </label>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {customInstructions.length} / 2000
            </span>
          </div>

          <textarea
            id="repair-custom-instructions"
            rows={3}
            maxLength={2000}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="e.g., Focus on edge-case validation in parser.py; keep public function signatures unchanged and avoid new dependencies."
            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 leading-relaxed resize-y transition"
          />
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Shared with Architect, Coder, and Reviewer agents as repair constraints. Leave empty for standard autonomous repair.
          </p>
        </div>

        {/* Compartment 05: Launch Action Bar */}
        <div className="p-5 bg-slate-50/70 dark:bg-[#0b111e] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span className="text-xs text-slate-600 dark:text-slate-400">
            {file ? `Selected: ${file.name}` : 'Select a .zip archive above or launch the built-in benchmark.'}
          </span>

          <button
            type="submit"
            disabled={!file || isUploading}
            className="min-h-[44px] py-2.5 px-6 rounded-md bg-brand-600 hover:bg-brand-500 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{stepState}</span>
              </>
            ) : (
              <>
                <span>Launch Repair Pipeline</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
