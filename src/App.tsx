import { useCallback, useEffect, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { AgentsView } from './components/AgentsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { MemoryView } from './components/MemoryView.tsx';
import { SafetyView } from './components/SafetyView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { ToolsView } from './components/ToolsView.tsx';
import { WorkflowsView } from './components/WorkflowsView.tsx';
import { WorkspaceView } from './components/WorkspaceView.tsx';
import {
  createFreshSession,
  loadDirectToolCounts,
  loadExecutionHistory,
  loadSessionMemory,
  saveDirectToolCounts,
  saveExecutionHistory,
  saveSessionMemory,
} from './lib/storage.ts';
import type {
  AgentId,
  AgentStatus,
  ConcreteAgentId,
  ExecutionRecord,
  NavPage,
  SessionMemoryState,
  ToolName,
} from './types/agent.ts';

const PAGE_TITLES: Record<NavPage, string> = {
  overview: 'Dashboard',
  workspace: 'Agent Workspace',
  workflows: 'Workflows',
  tools: 'Tools',
  agents: 'Agents',
  memory: 'Memory',
  history: 'Execution History',
  safety: 'Safety & Limits',
};

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Persistent local execution history & direct tool usage counts (localStorage)
  const [history, setHistory] = useState<ExecutionRecord[]>(() => loadExecutionHistory());
  const [directToolCounts, setDirectToolCounts] = useState<Record<ToolName, number>>(() =>
    loadDirectToolCounts()
  );

  // Short-term conversation memory (sessionStorage only)
  const [session, setSession] = useState<SessionMemoryState>(() => loadSessionMemory());

  // Cross-view handoff state
  const [selectedAgent, setSelectedAgent] = useState<AgentId>('auto');
  const [workspaceInitialPrompt, setWorkspaceInitialPrompt] = useState('');
  const [selectedHistoryRecord, setSelectedHistoryRecord] = useState<ExecutionRecord | null>(null);

  // Dynamic agent statuses
  const [agentStatuses, setAgentStatuses] = useState<Record<ConcreteAgentId, AgentStatus>>({
    research: 'Active',
    productivity: 'Active',
    data_analysis: 'Idle',
  });

  useEffect(() => {
    saveExecutionHistory(history);
  }, [history]);

  useEffect(() => {
    saveDirectToolCounts(directToolCounts);
  }, [directToolCounts]);

  useEffect(() => {
    saveSessionMemory(session);
  }, [session]);

  const handleUpdateSession = useCallback(
    (updater: (prev: SessionMemoryState) => SessionMemoryState) => {
      setSession((prev) => updater(prev));
    },
    []
  );

  const handleClearMemory = useCallback(() => {
    setSession((prev) => ({
      ...prev,
      messages: [],
      sessionFacts: [],
      activeTask: null,
      activeTaskStatus: 'idle',
    }));
  }, []);

  const handleNewSession = useCallback(() => {
    setSession(createFreshSession());
  }, []);

  const handleAddSessionFact = useCallback((fact: string) => {
    setSession((prev) => ({
      ...prev,
      sessionFacts: [...prev.sessionFacts, fact].slice(-12),
    }));
  }, []);

  const handleRemoveSessionFact = useCallback((index: number) => {
    setSession((prev) => ({
      ...prev,
      sessionFacts: prev.sessionFacts.filter((_, i) => i !== index),
    }));
  }, []);

  const handleRecordExecution = useCallback((record: ExecutionRecord) => {
    setHistory((prev) => [record, ...prev]);
  }, []);

  const handleDeleteHistoryRecord = useCallback((id: string) => {
    setHistory((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setSelectedHistoryRecord(null);
  }, []);

  const handleIncrementToolCount = useCallback((tool: ToolName) => {
    setDirectToolCounts((prev) => ({
      ...prev,
      [tool]: (prev[tool] ?? 0) + 1,
    }));
  }, []);

  const handleAgentStatusChange = useCallback(
    (agentId: ConcreteAgentId, status: AgentStatus) => {
      setAgentStatuses((prev) => ({ ...prev, [agentId]: status }));
    },
    []
  );

  const handleLaunchAgent = useCallback((agentId: ConcreteAgentId, prompt?: string) => {
    setSelectedAgent(agentId);
    if (prompt) setWorkspaceInitialPrompt(prompt);
    setActivePage('workspace');
  }, []);

  const handleInspectRecordFromDashboard = useCallback((record: ExecutionRecord) => {
    setSelectedHistoryRecord(record);
    setActivePage('history');
  }, []);

  const liveExecutionsCount = history.filter((r) => r.origin === 'live').length;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        liveCount={liveExecutionsCount}
        sessionMessageCount={session.messages.length}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left + 1 primary action on right */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-[13.5px] min-w-0 whitespace-nowrap">
              <span className="hidden sm:inline text-slate-400">AgentFlow AI</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F172A] truncate">
                {PAGE_TITLES[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activePage !== 'workspace' && (
              <button
                type="button"
                onClick={() => setActivePage('workspace')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] text-white text-[12.5px] font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Task
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8">
          {activePage === 'overview' && (
            <DashboardView
              history={history}
              directToolCounts={directToolCounts}
              agentStatuses={agentStatuses}
              onNavigate={setActivePage}
              onStartAgent={handleLaunchAgent}
              onSelectRecord={handleInspectRecordFromDashboard}
            />
          )}

          {activePage === 'workspace' && (
            <WorkspaceView
              selectedAgent={selectedAgent}
              onSelectAgent={setSelectedAgent}
              initialPrompt={workspaceInitialPrompt}
              onClearInitialPrompt={() => setWorkspaceInitialPrompt('')}
              session={session}
              onUpdateSession={handleUpdateSession}
              onClearMemory={handleClearMemory}
              onNewSession={handleNewSession}
              onRecordExecution={handleRecordExecution}
              onAgentStatusChange={handleAgentStatusChange}
            />
          )}

          {activePage === 'workflows' && (
            <WorkflowsView onRecordExecution={handleRecordExecution} />
          )}

          {activePage === 'tools' && (
            <ToolsView
              directToolCounts={directToolCounts}
              onIncrementToolCount={handleIncrementToolCount}
            />
          )}

          {activePage === 'agents' && (
            <AgentsView
              agentStatuses={agentStatuses}
              history={history}
              onRunAgent={handleLaunchAgent}
            />
          )}

          {activePage === 'memory' && (
            <MemoryView
              session={session}
              onAddFact={handleAddSessionFact}
              onRemoveFact={handleRemoveSessionFact}
              onClearMemory={handleClearMemory}
              onNewSession={handleNewSession}
            />
          )}

          {activePage === 'history' && (
            <HistoryView
              history={history}
              selectedRecord={selectedHistoryRecord}
              onSelectRecord={setSelectedHistoryRecord}
              onDeleteRecord={handleDeleteHistoryRecord}
              onClearHistory={handleClearHistory}
              onRerunTask={handleLaunchAgent}
            />
          )}

          {activePage === 'safety' && <SafetyView />}
        </main>
      </div>
    </div>
  );
}
