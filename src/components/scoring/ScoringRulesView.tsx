import { OctagonX, PauseCircle, RotateCcw, Sliders } from 'lucide-react';
import type { ScoringPolicy } from '../../types/scoring';
import { SUITE_LABELS } from '../../domain/scoring/blockers';
import { totalWeight } from '../../domain/scoring/policy';
import { Card } from '../ui/primitives';

interface ScoringRulesViewProps {
  policy: ScoringPolicy;
  policyCustomized: boolean;
  onUpdatePolicy: (updater: (prev: ScoringPolicy) => ScoringPolicy) => void;
  onResetPolicy: () => void;
}

export function ScoringRulesView({
  policy,
  policyCustomized,
  onUpdatePolicy,
  onResetPolicy,
}: ScoringRulesViewProps) {
  const sumW = totalWeight(policy.weights);

  const weightFields: Array<{ key: keyof ScoringPolicy['weights']; label: string }> = [
    { key: 'stability', label: 'Stability (Crash-Free Sessions)' },
    { key: 'qaQuality', label: 'QA Pass Rate & Coverage' },
    { key: 'defectPosture', label: 'Defect Posture (Open Bugs)' },
    { key: 'performance', label: 'Performance Health' },
    { key: 'baselineDelta', label: 'Baseline Regression Delta' },
  ];

  const hardGates = [
    {
      id: 'HB-1',
      title: 'Unresolved P0 or Release-Blocker Defect',
      rule: 'Any unresolved P0 bug or bug flagged as a release blocker, including deferred ones and those on an unknown platform, forces NO-GO regardless of weighted score.',
    },
    {
      id: 'HB-2',
      title: 'Crash-Free Floor Breach',
      rule: `Crash-free sessions below ${policy.thresholds.crashFreeFloorPct.toFixed(2)}% forces NO-GO.`,
    },
    {
      id: 'HB-3',
      title: 'Gate QA Suite or Blocker Failure',
      rule: 'Smoke or Critical Flows pass rate < 100%, or any suite with blocker-tagged test failures, forces NO-GO.',
    },
    {
      id: 'HB-4',
      title: 'Regression Coverage Gate',
      rule: `Regression suite execution coverage between ${policy.thresholds.minSuiteCoverageForEvidencePct}% and ${policy.thresholds.minRegressionCoveragePct}% triggers NO-GO.`,
    },
    {
      id: 'HB-5',
      title: 'Severe Performance Regression',
      rule: `Cold Start p95 > ${policy.thresholds.coldStartCeilingMs.toLocaleString()} ms or > +${policy.thresholds.coldStartMaxRegressionPct}% vs baseline, or binary size > +${policy.thresholds.binarySizeMaxGrowthPct}%.`,
    },
    {
      id: 'HB-6',
      title: 'Compliance / Security Gate',
      rule: 'Any required check marked Failed, including Target SDK, Privacy Manifest, and Vulnerability Scan.',
    },
  ];

  const evidenceRules = [
    { id: 'EV-1', title: 'Missing Crash-Free Telemetry', rule: 'Crash-free sessions reported as null.' },
    {
      id: 'EV-2',
      title: 'Insufficient Session Sample',
      rule: `Fewer than ${policy.thresholds.minSessionSampleForEvidence.toLocaleString()} beta sessions collected.`,
    },
    {
      id: 'EV-3',
      title: 'Missing or Malformed QA Suite',
      rule: `A required suite (${policy.thresholds.requiredSuites.map((key) => SUITE_LABELS[key]).join(', ')}) is not reported, or any suite is unreadable or has malformed counts.`,
    },
    { id: 'EV-4', title: 'Unexecuted Required QA Suite', rule: '0 tests executed in a required suite. Blocked tests do not count as executed.' },
    {
      id: 'EV-5',
      title: 'Incomplete QA Coverage',
      rule: `${policy.thresholds.gateSuites.map((key) => SUITE_LABELS[key]).join(' or ')} coverage below 100%, or any other required suite below ${policy.thresholds.minSuiteCoverageForEvidencePct}%.`,
    },
    { id: 'EV-6', title: 'Incomplete Performance Metrics', rule: 'One or more of Cold Start, Jank, Memory, or Binary Size is missing or malformed, or the trend history is unreadable.' },
    { id: 'EV-7', title: 'Unverified Compliance Check', rule: 'A required store or security check is missing, pending or invalid, or a compliance record is unreadable or lists an unknown platform.' },
    { id: 'EV-8', title: 'Missing or Invalid Baseline', rule: 'A candidate needs a baseline: a different, already released version with a valid date that is not newer than the candidate, including Cold Start p95 and Binary Size. A release whose own date is invalid is also held.' },
    { id: 'EV-9', title: 'Malformed Defect Data', rule: 'The bug list is missing, a bug entry is unreadable, or a bug has an unrecognized severity, status, platform or release-blocker flag.' },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sliders className="h-4 w-4 text-[var(--platform-ios)]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Configurable Scoring Policy
              </h2>
              <span
                className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  color: policyCustomized ? 'var(--status-cond)' : 'var(--platform-ios)',
                  borderColor: policyCustomized ? 'var(--status-cond-border)' : 'var(--platform-ios-border)',
                  backgroundColor: policyCustomized ? 'var(--status-cond-bg)' : 'var(--platform-ios-bg)',
                }}
              >
                {policyCustomized ? 'Customized (In-Memory)' : 'Demo Defaults'}
              </span>
            </div>
            <p className="max-w-2xl text-xs text-[var(--text-muted)]">
              Weights and thresholds live in <code className="font-mono-tabular">src/domain/scoring/policy.ts</code> — completely decoupled from UI components. Adjust values below to immediately re-evaluate the current release.
            </p>
          </div>

          <button
            type="button"
            onClick={onResetPolicy}
            disabled={!policyCustomized}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Defaults
          </button>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {/* Weights */}
          <div className="space-y-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Category Weights (Normalized Automatically)
              </h3>
              <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
                Sum: {sumW}%
              </span>
            </div>

            {weightFields.map((f) => (
              <label key={f.key} className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-primary)]">{f.label}</span>
                  <span className="font-mono-tabular font-semibold text-[var(--platform-ios)]">
                    {policy.weights[f.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={policy.weights[f.key]}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdatePolicy((prev) => ({
                      ...prev,
                      isDemoDefaults: false,
                      version: 'custom',
                      weights: { ...prev.weights, [f.key]: val },
                    }));
                  }}
                  className="w-full accent-[var(--platform-ios)]"
                />
              </label>
            ))}
          </div>

          {/* Thresholds */}
          <div className="grid gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-4 sm:grid-cols-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] sm:col-span-2">
              Gate Thresholds &amp; Verdict Cutoffs
            </h3>

            {[
              {
                label: 'Crash-Free Floor (%)',
                value: policy.thresholds.crashFreeFloorPct,
                step: 0.05,
                min: 97,
                max: 99.9,
                onChange: (v: number) =>
                  onUpdatePolicy((p) => ({
                    ...p,
                    isDemoDefaults: false,
                    version: 'custom',
                    thresholds: { ...p.thresholds, crashFreeFloorPct: v },
                  })),
              },
              {
                label: 'Crash-Free Warn Target (%)',
                value: policy.thresholds.crashFreeWarnPct,
                step: 0.05,
                min: 98,
                max: 99.95,
                onChange: (v: number) =>
                  onUpdatePolicy((p) => ({
                    ...p,
                    isDemoDefaults: false,
                    version: 'custom',
                    thresholds: { ...p.thresholds, crashFreeWarnPct: v },
                  })),
              },
              {
                label: 'Cold Start Ceiling (ms)',
                value: policy.thresholds.coldStartCeilingMs,
                step: 100,
                min: 1500,
                max: 5000,
                onChange: (v: number) =>
                  onUpdatePolicy((p) => ({
                    ...p,
                    isDemoDefaults: false,
                    version: 'custom',
                    thresholds: { ...p.thresholds, coldStartCeilingMs: v },
                  })),
              },
              {
                label: 'Min Session Sample (HOLD)',
                value: policy.thresholds.minSessionSampleForEvidence,
                step: 1000,
                min: 1000,
                max: 100000,
                onChange: (v: number) =>
                  onUpdatePolicy((p) => ({
                    ...p,
                    isDemoDefaults: false,
                    version: 'custom',
                    thresholds: { ...p.thresholds, minSessionSampleForEvidence: v },
                  })),
              },
              {
                label: 'GO Minimum Score',
                value: policy.thresholds.goMinScore,
                step: 1,
                min: 70,
                max: 99,
                onChange: (v: number) =>
                  onUpdatePolicy((p) => ({
                    ...p,
                    isDemoDefaults: false,
                    version: 'custom',
                    thresholds: { ...p.thresholds, goMinScore: v },
                  })),
              },
              {
                label: 'Conditional Min Score',
                value: policy.thresholds.conditionalMinScore,
                step: 1,
                min: 50,
                max: 84,
                onChange: (v: number) =>
                  onUpdatePolicy((p) => ({
                    ...p,
                    isDemoDefaults: false,
                    version: 'custom',
                    thresholds: { ...p.thresholds, conditionalMinScore: v },
                  })),
              },
            ].map((field) => (
              <label key={field.label} className="block space-y-1">
                <span className="text-[11px] text-[var(--text-secondary)]">{field.label}</span>
                <input
                  type="number"
                  value={field.value}
                  step={field.step}
                  min={field.min}
                  max={field.max}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (Number.isFinite(num)) field.onChange(num);
                  }}
                  className="font-mono-tabular w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--platform-ios)]"
                />
              </label>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <OctagonX className="h-4 w-4" style={{ color: 'var(--status-nogo)' }} />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Hard Blocker Overrides (NO-GO)
            </h3>
          </div>
          <div className="space-y-2.5">
            {hardGates.map((g) => (
              <div
                key={g.id}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 px-3 py-2.5 text-xs"
              >
                <div className="font-semibold text-[var(--text-primary)]">
                  <span className="font-mono-tabular mr-2" style={{ color: 'var(--status-nogo)' }}>
                    {g.id}
                  </span>
                  {g.title}
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{g.rule}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex items-center gap-2">
            <PauseCircle className="h-4 w-4" style={{ color: 'var(--status-hold)' }} />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Insufficient Evidence Rules (HOLD)
            </h3>
          </div>
          <div className="space-y-2.5">
            {evidenceRules.map((e) => (
              <div
                key={e.id}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 px-3 py-2.5 text-xs"
              >
                <div className="font-semibold text-[var(--text-primary)]">
                  <span className="font-mono-tabular mr-2" style={{ color: 'var(--status-hold)' }}>
                    {e.id}
                  </span>
                  {e.title}
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{e.rule}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
