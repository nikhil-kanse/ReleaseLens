import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  FlaskConical,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react';
import type { PlatformScope, ReleaseSnapshot } from '../../types/release';
import type { ThemeMode } from '../../hooks/useTheme';

export type DashboardTab = 'overview' | 'comparison' | 'policy';

interface TopBarProps {
  releases: ReleaseSnapshot[];
  selectedReleaseId: string;
  selectedBaselineId: string;
  platformScope: PlatformScope;
  activeTab: DashboardTab;
  theme: ThemeMode;
  simulationActive: boolean;
  simulationCount: number;
  policyCustomized: boolean;
  onReleaseChange: (id: string) => void;
  onBaselineChange: (id: string) => void;
  onPlatformChange: (scope: PlatformScope) => void;
  onTabChange: (tab: DashboardTab) => void;
  onToggleTheme: () => void;
  onResetSimulation: () => void;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
  onDownloadJson: () => void;
}

export function TopBar({
  releases,
  selectedReleaseId,
  selectedBaselineId,
  platformScope,
  activeTab,
  theme,
  simulationActive,
  simulationCount,
  policyCustomized,
  onReleaseChange,
  onBaselineChange,
  onPlatformChange,
  onTabChange,
  onToggleTheme,
  onResetSimulation,
  onCopyMarkdown,
  onDownloadMarkdown,
  onDownloadJson,
}: TopBarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', keyHandler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', keyHandler);
    };
  }, []);

  const handleCopy = () => {
    onCopyMarkdown();
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setExportOpen(false);
    }, 1200);
  };

  const tabs: Array<{ id: DashboardTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'comparison', label: 'Comparison' },
    { id: 'policy', label: 'Scoring Rules' },
  ];

  const platforms: Array<{ id: PlatformScope; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'android', label: 'Android' },
    { id: 'ios', label: 'iOS' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        {/* Row 1: Brand + Tabs + Actions */}
        <div className="flex h-15 items-center justify-between gap-4 border-b border-[var(--border-default)]/60">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--platform-ios-border)] bg-[var(--platform-ios-bg)] text-[var(--platform-ios)]">
                <Activity className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                  ReleaseLens
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  Synthetic Demo
                </span>
              </div>
            </div>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Dashboard sections">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-strong)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                    {tab.id === 'policy' && policyCustomized && (
                      <span
                        className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--status-cond)' }}
                        title="Custom policy active"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {simulationActive && (
              <div className="hidden items-center gap-1.5 rounded-full border border-[var(--status-cond-border)] bg-[var(--status-cond-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--status-cond)] sm:inline-flex">
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sim ({simulationCount})</span>
                <button
                  type="button"
                  onClick={onResetSimulation}
                  className="ml-0.5 inline-flex items-center rounded-full p-0.5 hover:bg-black/10"
                  title="Reset simulation overrides"
                  aria-label="Reset simulation"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Export Brief</span>
              </button>

              {exportOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleCopy}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-[var(--status-go)]" />
                    ) : (
                      <Copy className="h-4 w-4 text-[var(--text-secondary)]" />
                    )}
                    <div>
                      <div className="font-medium">{copied ? 'Copied Markdown!' : 'Copy Markdown Brief'}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">Paste into Slack or PR</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onDownloadMarkdown();
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <FileText className="h-4 w-4 text-[var(--text-secondary)]" />
                    <div>
                      <div className="font-medium">Download Markdown (.md)</div>
                      <div className="text-[11px] text-[var(--text-muted)]">Human-readable report</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onDownloadJson();
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <FileJson className="h-4 w-4 text-[var(--text-secondary)]" />
                    <div>
                      <div className="font-medium">Download JSON (.json)</div>
                      <div className="text-[11px] text-[var(--text-muted)]">Full evaluation payload</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Row 2: Context controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>Release</span>
              <select
                aria-label="Select release candidate"
                value={selectedReleaseId}
                onChange={(e) => onReleaseChange(e.target.value)}
                className="font-mono-tabular rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--platform-ios)]"
              >
                {releases.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>vs Baseline</span>
              <select
                aria-label="Select comparison baseline"
                value={selectedBaselineId}
                onChange={(e) => onBaselineChange(e.target.value)}
                className="font-mono-tabular rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--platform-ios)]"
              >
                <option value="">None (No baseline)</option>
                {releases
                  .filter((r) => {
                    if (r.id === selectedReleaseId) return false;
                    const current = releases.find((rel) => rel.id === selectedReleaseId);
                    if (current && current.status !== 'released') {
                      return r.status === 'released' && r.releaseDate <= current.releaseDate;
                    }
                    return true;
                  })
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.version} ({r.status})
                    </option>
                  ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Platform scope filter"
              className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
            >
              {platforms.map((p) => {
                const active = platformScope === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onPlatformChange(p.id)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mobile Tabs */}
        <nav className="flex gap-1 pb-2.5 md:hidden" aria-label="Dashboard sections mobile">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
