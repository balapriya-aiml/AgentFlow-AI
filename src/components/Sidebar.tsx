import {
  Activity,
  Bot,
  Database,
  GitBranch,
  History,
  LayoutDashboard,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import type { NavPage } from '../types/agent.ts';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  liveCount: number;
  sessionMessageCount: number;
}

const PRIMARY_NAV: Array<{ id: NavPage; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'workspace', label: 'Agent Workspace', icon: Activity },
  { id: 'workflows', label: 'Workflows', icon: GitBranch },
  { id: 'tools', label: 'Tools', icon: Wrench },
];

const MANAGEMENT_NAV: Array<{ id: NavPage; label: string; icon: typeof Bot }> = [
  { id: 'agents', label: 'Agents', icon: Bot },
  { id: 'memory', label: 'Memory', icon: Database },
  { id: 'history', label: 'Execution History', icon: History },
  { id: 'safety', label: 'Safety & Limits', icon: ShieldCheck },
];

export function Sidebar({
  activePage,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  liveCount,
  sessionMessageCount,
}: SidebarProps) {
  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Brand mark */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200/80 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-white shrink-0">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="6" cy="6" r="2.5" />
              <circle cx="18" cy="6" r="2.5" />
              <circle cx="12" cy="18" r="2.5" />
              <path d="M8.5 6h7M7.2 8.2l3.6 7.5M16.8 8.2l-3.6 7.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className="font-display text-[17px] font-bold tracking-tight text-[#0F172A]">
            AgentFlow AI
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6 thin-scroll" aria-label="Primary navigation">
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold tracking-wide text-slate-400">
            Platform
          </p>
          <ul className="space-y-0.5">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#EEF2FF] text-[#3730A3]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#4F46E5]' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold tracking-wide text-slate-400">
            Operations
          </p>
          <ul className="space-y-0.5">
            {MANAGEMENT_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              const count =
                item.id === 'memory'
                  ? sessionMessageCount
                  : item.id === 'history'
                    ? liveCount
                    : null;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#EEF2FF] text-[#3730A3]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#4F46E5]' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count !== null && count > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        {count}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {/* Quiet storage scope note */}
      <div className="px-5 py-4 border-t border-slate-200/80 text-[12px] text-slate-500 leading-relaxed shrink-0">
        <p className="font-medium text-slate-700">Storage Scope</p>
        <p className="mt-0.5">
          Session memory clears when this tab closes. Execution history saves locally in your browser.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[82vw] h-full shadow-xl z-10">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
