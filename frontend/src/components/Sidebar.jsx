import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  PlayCircle,
  Activity,
  History,
  HeartPulse,
  BookOpen,
  Shield,
  X,
} from 'lucide-react';
import { FixsemblyIcon } from '../assets/logo';

const navigation = [
  { name: 'Control Center', to: '/overview', icon: LayoutDashboard },
  { name: 'New Repair', to: '/repair/new', icon: PlayCircle },
  { name: 'Active Repairs', to: '/repair/active', icon: Activity },
  { name: 'Repair History', to: '/history', icon: History },
  { name: 'System Health', to: '/health', icon: HeartPulse },
  { name: 'Architecture & Docs', to: '/docs', icon: BookOpen },
];

const assemblyStages = [
  { name: 'Architect', role: 'Plan', dotClass: 'bg-sky-500' },
  { name: 'Coder', role: 'Patch', dotClass: 'bg-brand-500' },
  { name: 'Pytest', role: 'Verify', dotClass: 'bg-amber-500' },
  { name: 'Reviewer', role: 'Audit', dotClass: 'bg-emerald-500' },
];

function SidebarContent({ onNavigate = null }) {
  return (
    <div className="flex flex-col justify-between h-full">
      <div className="space-y-6">
        <div>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
            Workspace
          </p>
          <nav aria-label="Workspace navigation" className="space-y-1">
            {navigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.to}
                onClick={onNavigate || undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md border transition ${
                    isActive
                      ? 'bg-brand-600/10 text-brand-700 dark:text-brand-300 border-brand-500/35 font-semibold'
                      : 'border-transparent text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900/70'
                  }`
                }
              >
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span>{item.name}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Multi-Agent Pipeline Invariants */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0f172a] p-3 text-xs">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold mb-2.5 pb-2 border-b border-slate-200 dark:border-slate-800">
            <FixsemblyIcon size={16} />
            <span>Verification Loop</span>
          </div>
          <div className="space-y-2 text-[11px] text-slate-700 dark:text-slate-300">
            {assemblyStages.map((stage) => (
              <div key={stage.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full ${stage.dotClass}`} aria-hidden="true" />
                  <span>{stage.name}</span>
                </span>
                <span className="text-slate-600 dark:text-slate-400 font-mono">{stage.role}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 font-mono flex items-center justify-between px-1">
        <span>LangGraph v1.2</span>
        <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
          <Shield className="h-3 w-3" /> Guarded
        </span>
      </div>
    </div>
  );
}

export default function Sidebar({
  showDesktop = true,
  mobileOpen = false,
  onCloseMobile = () => {},
}) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {showDesktop && (
        <aside className="w-60 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b111e] p-3 hidden md:flex flex-col transition-colors">
          <SidebarContent />
        </aside>
      )}

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label="Workspace navigation">
          <div
            className="fixed inset-0 bg-slate-950/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white dark:bg-[#0b111e] border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Fixsembly Menu
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarContent onNavigate={onCloseMobile} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
