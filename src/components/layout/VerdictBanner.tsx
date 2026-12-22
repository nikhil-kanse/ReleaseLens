import {
  AlertTriangle,
  ArrowRight,
  FlaskConical,
  OctagonX,
  PauseCircle,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { ReleaseSnapshot } from '../../types/release';
import type { ReadinessEvaluation } from '../../types/scoring';
import { verdictDisplayLabel } from '../../utils/formatters';
import { VerdictBadge, verdictStyles } from '../ui/primitives';

interface VerdictBannerProps {
  release: ReleaseSnapshot;
  evaluation: ReadinessEvaluation;
  baselineEvaluation: ReadinessEvaluation | null;
  simulationActive: boolean;
  onResetSimulation: () => void;
  onInspectRules: () => void;
  onSelectPlatform: (p: 'android' | 'ios') => void;
}

export function VerdictBanner({
  release,
  evaluation,
  baselineEvaluation,
  simulationActive,
  onResetSimulation,
  onInspectRules,
  onSelectPlatform,
}: VerdictBannerProps) {
  const s = verdictStyles(evaluation.verdict);
  const roundedScore = Math.round(evaluation.compositeScore);
  const origRounded = baselineEvaluation ? Math.round(baselineEvaluation.compositeScore) : null;
  const verdictChanged =
    simulationActive &&
    baselineEvaluation &&
    baselineEvaluation.verdict !== evaluation.verdict;

  return (
    <section
      aria-label="Release readiness recommendation"
      className="rounded-2xl border p-5 sm:p-6 transition-colors"
      style={{
        borderColor: s.border,
        backgroundColor: 'var(--bg-surface)',
        boxShadow: `inset 4px 0 0 0 ${s.color}`,
      }}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <VerdictBadge verdict={evaluation.verdict} size="lg" />
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {release.version} · {release.commitSha} · {release.releaseDate}
            </span>
            {simulationActive && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-cond-border)] bg-[var(--status-cond-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-cond)]">
                <FlaskConical className="h-3 w-3" />
                What-If Simulation
                {verdictChanged && baselineEvaluation && (
                  <span className="font-mono-tabular">
                    ({verdictDisplayLabel(baselineEvaluation.verdict)} → {verdictDisplayLabel(evaluation.verdict)})
                  </span>
                )}
                <button
                  type="button"
                  onClick={onResetSimulation}
                  className="ml-1 inline-flex items-center gap-0.5 underline underline-offset-2 hover:opacity-80"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </span>
            )}
          </div>

          <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-primary)]">
            {evaluation.narrativeSummary}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <strong className="font-medium text-[var(--text-primary)]">Rollout:</strong>{' '}
              {evaluation.recommendedRollout}
            </span>

            {evaluation.platformEvaluations && (
              <>
                {(['android', 'ios'] as const).map((plat) => {
                  const pe = evaluation.platformEvaluations![plat];
                  const ps = verdictStyles(pe.verdict);
                  return (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => onSelectPlatform(plat)}
                      className="font-mono-tabular inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition hover:opacity-85"
                      style={{
                        borderColor: ps.border,
                        backgroundColor: ps.bg,
                        color: ps.color,
                      }}
                    >
                      <span>{plat === 'ios' ? 'iOS' : 'Android'}:</span>
                      <span>{verdictDisplayLabel(pe.verdict)}</span>
                      <span className="opacity-80">({Math.round(pe.compositeScore)})</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Right score gauge */}
        <div className="flex shrink-0 items-center gap-5 border-t border-[var(--border-default)] pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="text-left lg:text-right">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Composite Score
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 lg:justify-end">
              <span
                className="font-mono-tabular text-4xl font-bold tracking-tight"
                style={{ color: s.color }}
              >
                {roundedScore}
              </span>
              <span className="font-mono-tabular text-sm text-[var(--text-muted)]">/ 100</span>
            </div>
            {simulationActive && origRounded !== null && origRounded !== roundedScore && (
              <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--status-cond)]">
                Base: {origRounded} ({roundedScore - origRounded >= 0 ? '+' : ''}
                {roundedScore - origRounded})
              </div>
            )}
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {evaluation.verdictReason}
            </div>
            <button
              type="button"
              onClick={onInspectRules}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--platform-ios)] hover:underline"
            >
              Inspect scoring rules
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Hard Blocker / Evidence Gap Callouts */}
      {(evaluation.hardBlockers.length > 0 || evaluation.evidenceGaps.length > 0) && (
        <div className="mt-4 grid gap-2.5 border-t border-[var(--border-default)] pt-4 md:grid-cols-2">
          {evaluation.hardBlockers.map((b, i) => (
            <div
              key={`${b.ruleId}-${b.platform}-${i}`}
              className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
              style={{
                borderColor: 'var(--status-nogo-border)',
                backgroundColor: 'var(--status-nogo-bg)',
              }}
            >
              <OctagonX
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: 'var(--status-nogo)' }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="font-semibold text-[var(--text-primary)]">
                  <span className="font-mono-tabular mr-1.5" style={{ color: 'var(--status-nogo)' }}>
                    {b.ruleId}
                  </span>
                  {b.title}
                  {b.platform !== 'all' && (
                    <span className="ml-1.5 text-[11px] font-normal capitalize text-[var(--text-muted)]">
                      ({b.platform})
                    </span>
                  )}
                </div>
                <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Observed: {b.observed} · Gate: {b.threshold}
                </div>
              </div>
            </div>
          ))}

          {evaluation.evidenceGaps.map((g, i) => (
            <div
              key={`${g.ruleId}-${g.platform}-${i}`}
              className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs"
              style={{
                borderColor: 'var(--status-hold-border)',
                backgroundColor: 'var(--status-hold-bg)',
              }}
            >
              <PauseCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: 'var(--status-hold)' }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="font-semibold text-[var(--text-primary)]">
                  <span className="font-mono-tabular mr-1.5" style={{ color: 'var(--status-hold)' }}>
                    {g.ruleId}
                  </span>
                  {g.title}
                  {g.platform !== 'all' && (
                    <span className="ml-1.5 text-[11px] font-normal capitalize text-[var(--text-muted)]">
                      ({g.platform})
                    </span>
                  )}
                </div>
                <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Observed: {g.observed} · Required: {g.required}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {evaluation.hardBlockers.length === 0 &&
        evaluation.evidenceGaps.length === 0 &&
        evaluation.warnings.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-3.5">
            {evaluation.warnings.map((w) => (
              <span
                key={w.id}
                className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs"
                style={{
                  borderColor: 'var(--status-cond-border)',
                  backgroundColor: 'var(--status-cond-bg)',
                  color: 'var(--status-cond)',
                }}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-medium text-[var(--text-primary)]">{w.title}</span>
                <span className="font-mono-tabular text-[11px] opacity-85">
                  ({w.platform}: {w.observed})
                </span>
              </span>
            ))}
          </div>
        )}
    </section>
  );
}
