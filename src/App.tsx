import { useEffect, useMemo, useState } from 'react';
import { syntheticReleaseProvider } from './data/syntheticReleases';
import { DEMO_DEFAULT_POLICY, clonePolicy } from './domain/scoring/policy';
import { isEligibleBaseline } from './domain/scoring/baseline';
import { evaluateRelease } from './domain/scoring/evaluateRelease';
import { normalizeRelease } from './domain/scoring/normalizeRelease';
import {
  EMPTY_SIMULATION,
  applySimulation,
  countSimulationChanges,
  hasActiveSimulation,
} from './domain/scoring/simulation';
import { useTheme } from './hooks/useTheme';
import { readQueryParam, useQuerySync } from './hooks/useUrlState';
import {
  buildExportPayload,
  downloadTextFile,
  generateJsonBrief,
  generateMarkdownBrief,
} from './utils/exportBrief';
import type { BugStatus, ComplianceCheck, PlatformScope, SimulationState } from './types/release';
import type { ScoringPolicy } from './types/scoring';
import { TopBar, type DashboardTab } from './components/layout/TopBar';
import { VerdictBanner } from './components/layout/VerdictBanner';
import { KpiStrip } from './components/metrics/KpiStrip';
import { PerformanceTrendsCard } from './components/metrics/PerformanceTrendsCard';
import { ScoreBreakdownCard } from './components/scoring/ScoreBreakdownCard';
import { QaSuitesCard } from './components/quality/QaSuitesCard';
import { ComparisonMatrixCard } from './components/quality/ComparisonMatrixCard';
import { BugsTableCard } from './components/bugs/BugsTableCard';
import { BugDetailDrawer } from './components/bugs/BugDetailDrawer';
import { ComparisonView } from './components/quality/ComparisonView';
import { ScoringRulesView } from './components/scoring/ScoringRulesView';

/** Keeps an eligible requested baseline, else the default; '' when neither is eligible. */
function resolveBaselineId(releaseId: string, requestedId: string | null): string {
  const release = syntheticReleaseProvider.getReleaseById(releaseId);
  const candidates = [requestedId, syntheticReleaseProvider.getDefaultBaselineId()];
  return (
    candidates.find((id) => {
      const baseline = id ? syntheticReleaseProvider.getReleaseById(id) : undefined;
      return release && baseline && isEligibleBaseline(release, baseline);
    }) ?? ''
  );
}

export function App() {
  const releases = useMemo(() => syntheticReleaseProvider.listReleases(), []);
  const { theme, toggleTheme } = useTheme();
  const { setQueryParams } = useQuerySync();

  const [selectedReleaseId, setSelectedReleaseId] = useState<string>(() => {
    const fromUrl = readQueryParam('release');
    if (fromUrl && syntheticReleaseProvider.getReleaseById(fromUrl)) return fromUrl;
    return syntheticReleaseProvider.getDefaultReleaseId();
  });

  const [selectedBaselineId, setSelectedBaselineId] = useState<string>(() => {
    const fromUrl = readQueryParam('baseline');
    if (fromUrl === 'none') return '';
    return resolveBaselineId(selectedReleaseId, fromUrl);
  });

  const [platformScope, setPlatformScope] = useState<PlatformScope>(() => {
    const fromUrl = readQueryParam('platform');
    if (fromUrl === 'android' || fromUrl === 'ios' || fromUrl === 'all') return fromUrl;
    return 'all';
  });

  const [activeTab, setActiveTab] = useState<DashboardTab>(() => {
    const fromUrl = readQueryParam('tab');
    if (fromUrl === 'overview' || fromUrl === 'comparison' || fromUrl === 'policy') {
      return fromUrl;
    }
    return 'overview';
  });

  const [policy, setPolicy] = useState<ScoringPolicy>(() => clonePolicy(DEMO_DEFAULT_POLICY));
  const [simulation, setSimulation] = useState<SimulationState>(EMPTY_SIMULATION);
  const [selectedBugId, setSelectedBugId] = useState<string | null>(null);

  useEffect(() => {
    setQueryParams({
      release: selectedReleaseId,
      baseline: selectedBaselineId || 'none',
      platform: platformScope,
      tab: activeTab,
    });
  }, [selectedReleaseId, selectedBaselineId, platformScope, activeTab, setQueryParams]);

  // Reset simulation when switching releases so overrides never bleed across builds
  const handleReleaseChange = (id: string) => {
    setSelectedReleaseId(id);
    setSimulation(EMPTY_SIMULATION);
    setSelectedBugId(null);
    setSelectedBaselineId(resolveBaselineId(id, selectedBaselineId));
  };

  const originalRelease = useMemo(
    () =>
      normalizeRelease(
        syntheticReleaseProvider.getReleaseById(selectedReleaseId) ?? releases[0]!,
      ),
    [selectedReleaseId, releases],
  );

  const baselineRelease = useMemo(() => {
    const found = selectedBaselineId
      ? syntheticReleaseProvider.getReleaseById(selectedBaselineId)
      : undefined;
    return found ? normalizeRelease(found) : null;
  }, [selectedBaselineId]);

  const effectiveRelease = useMemo(
    () => applySimulation(originalRelease, simulation),
    [originalRelease, simulation],
  );

  const evaluation = useMemo(
    () => evaluateRelease(effectiveRelease, baselineRelease, platformScope, policy),
    [effectiveRelease, baselineRelease, platformScope, policy],
  );

  const originalEvaluation = useMemo(
    () => evaluateRelease(originalRelease, baselineRelease, platformScope, policy),
    [originalRelease, baselineRelease, platformScope, policy],
  );

  const simulationActive = hasActiveSimulation(simulation);
  const simulationCount = countSimulationChanges(simulation);

  const handleSimulateBugStatus = (bugId: string, status: BugStatus | null) => {
    setSimulation((prev) => {
      const nextOverrides = { ...prev.bugStatusOverrides };
      if (status === null) {
        delete nextOverrides[bugId];
      } else {
        nextOverrides[bugId] = status;
      }
      return { ...prev, bugStatusOverrides: nextOverrides };
    });
  };

  const handleSimulateCompliance = (
    checkId: string,
    status: ComplianceCheck['status'] | null,
  ) => {
    setSimulation((prev) => {
      const nextOverrides = { ...prev.complianceOverrides };
      if (status === null) {
        delete nextOverrides[checkId];
      } else {
        nextOverrides[checkId] = status;
      }
      return { ...prev, complianceOverrides: nextOverrides };
    });
  };

  const buildPayload = () =>
    buildExportPayload({
      release: effectiveRelease,
      baseline: baselineRelease,
      scope: platformScope,
      evaluation,
      policy,
      simulationActive,
      simulationChangeCount: simulationCount,
    });

  const handleCopyMarkdown = () => {
    const md = generateMarkdownBrief(buildPayload());
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(md);
    }
  };

  const handleDownloadMarkdown = () => {
    const md = generateMarkdownBrief(buildPayload());
    downloadTextFile(
      `releaselens-${effectiveRelease.id}-${platformScope}.md`,
      md,
      'text/markdown;charset=utf-8',
    );
  };

  const handleDownloadJson = () => {
    const json = generateJsonBrief(buildPayload());
    downloadTextFile(
      `releaselens-${effectiveRelease.id}-${platformScope}.json`,
      json,
      'application/json;charset=utf-8',
    );
  };

  const selectedBug = selectedBugId
    ? effectiveRelease.bugs.find((b) => b.id === selectedBugId) ?? null
    : null;
  const selectedBugOriginalStatus = selectedBugId
    ? originalRelease.bugs.find((b) => b.id === selectedBugId)?.status ?? null
    : null;
  const selectedBugSimulatedStatus = selectedBugId
    ? simulation.bugStatusOverrides[selectedBugId] ?? null
    : null;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopBar
        releases={releases}
        selectedReleaseId={selectedReleaseId}
        selectedBaselineId={selectedBaselineId}
        platformScope={platformScope}
        activeTab={activeTab}
        theme={theme}
        simulationActive={simulationActive}
        simulationCount={simulationCount}
        policyCustomized={!policy.isDemoDefaults}
        onReleaseChange={handleReleaseChange}
        onBaselineChange={setSelectedBaselineId}
        onPlatformChange={setPlatformScope}
        onTabChange={setActiveTab}
        onToggleTheme={toggleTheme}
        onResetSimulation={() => setSimulation(EMPTY_SIMULATION)}
        onCopyMarkdown={handleCopyMarkdown}
        onDownloadMarkdown={handleDownloadMarkdown}
        onDownloadJson={handleDownloadJson}
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <VerdictBanner
          release={effectiveRelease}
          evaluation={evaluation}
          baselineEvaluation={simulationActive ? originalEvaluation : null}
          simulationActive={simulationActive}
          onResetSimulation={() => setSimulation(EMPTY_SIMULATION)}
          onInspectRules={() => setActiveTab('policy')}
          onSelectPlatform={(p) => setPlatformScope(p)}
        />

        {activeTab === 'overview' && (
          <>
            <KpiStrip
              release={effectiveRelease}
              baseline={baselineRelease}
              scope={platformScope}
              policy={policy}
            />

            <div className="grid gap-6 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <PerformanceTrendsCard
                  release={effectiveRelease}
                  scope={platformScope}
                  policy={policy}
                />
              </div>
              <div className="xl:col-span-5">
                <ScoreBreakdownCard evaluation={evaluation} />
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <QaSuitesCard release={effectiveRelease} scope={platformScope} />
              <ComparisonMatrixCard
                release={effectiveRelease}
                baseline={baselineRelease}
                scope={platformScope}
              />
            </div>

            <BugsTableCard
              bugs={effectiveRelease.bugs}
              scope={platformScope}
              simulation={simulation}
              onSelectBug={(bug) => setSelectedBugId(bug.id)}
            />
          </>
        )}

        {activeTab === 'comparison' && (
          <ComparisonView
            release={effectiveRelease}
            originalRelease={originalRelease}
            baseline={baselineRelease}
            simulation={simulation}
            onSimulateCompliance={handleSimulateCompliance}
          />
        )}

        {activeTab === 'policy' && (
          <ScoringRulesView
            policy={policy}
            policyCustomized={!policy.isDemoDefaults}
            onUpdatePolicy={(updater) => setPolicy((prev) => updater(prev))}
            onResetPolicy={() => setPolicy(clonePolicy(DEMO_DEFAULT_POLICY))}
          />
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-4 pb-6 text-[11px] text-[var(--text-muted)]">
          <span>
            ReleaseLens v0.1 · Local synthetic demo dataset — zero backend or external APIs.
          </span>
          <span className="font-mono-tabular">
            Policy: {policy.version} ({policy.isDemoDefaults ? 'demo defaults' : 'customized'})
          </span>
        </footer>
      </main>

      <BugDetailDrawer
        bug={selectedBug}
        originalStatus={selectedBugOriginalStatus}
        simulatedStatus={selectedBugSimulatedStatus}
        policy={policy}
        onClose={() => setSelectedBugId(null)}
        onSimulateStatus={handleSimulateBugStatus}
      />
    </div>
  );
}

export default App;
