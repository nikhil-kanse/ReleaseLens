import { CheckCircle2, OctagonX, PauseCircle } from 'lucide-react';
import type { ReadinessEvaluation, ScoreStatus } from '../../types/scoring';
import { Card } from '../ui/primitives';

interface ScoreBreakdownCardProps {
  evaluation: ReadinessEvaluation;
}

function barColor(status: ScoreStatus): string {
  switch (status) {
    case 'pass':
      return 'var(--status-go)';
    case 'warn':
      return 'var(--status-cond)';
    case 'fail':
      return 'var(--status-nogo)';
    case 'missing':
      return 'var(--status-hold)';
  }
}

export function ScoreBreakdownCard({ evaluation }: ScoreBreakdownCardProps) {
  const gates = [
    {
      label: 'Hard Gate Overrides (HB-1..6)',
      passed: evaluation.hardBlockers.length === 0,
      status: evaluation.hardBlockers.length === 0 ? 'pass' : 'fail',
      detail:
        evaluation.hardBlockers.length === 0
          ? 'All passed'
          : `${evaluation.hardBlockers.length} failed (NO-GO)`,
    },
    {
      label: 'Evidence Completeness (EV-1..7)',
      passed: evaluation.evidenceGaps.length === 0,
      status: evaluation.evidenceGaps.length === 0 ? 'pass' : 'missing',
      detail:
        evaluation.evidenceGaps.length === 0
          ? 'Complete'
          : `${evaluation.evidenceGaps.length} gap${evaluation.evidenceGaps.length > 1 ? 's' : ''} (HOLD)`,
    },
  ] as const;

  return (
    <Card className="flex h-full flex-col justify-between gap-4">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Explainable Score Breakdown
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Policy <span className="font-mono-tabular">{evaluation.policyVersion}</span> · Weights renormalize if baseline absent
            </p>
          </div>
          <span className="font-mono-tabular rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
            {Math.round(evaluation.compositeScore)} / 100
          </span>
        </div>

        <div className="mt-4 space-y-3.5">
          {evaluation.breakdown.map((cat) => {
            const pct = cat.subScore ?? 0;
            const color = barColor(cat.status);
            return (
              <div key={cat.key} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {cat.label}
                    </span>
                    <span className="font-mono-tabular shrink-0 text-[10px] text-[var(--text-muted)]">
                      ({Math.round(cat.effectiveWeight)}%)
                    </span>
                  </div>
                  <div className="font-mono-tabular shrink-0 text-right">
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {cat.rawValue}
                    </span>
                    <span className="ml-2 font-semibold" style={{ color }}>
                      {cat.subScore !== null ? cat.weightedPoints.toFixed(1) : '—'}
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(cat.subScore === null ? 0 : 3, pct)}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stage 1 & Evidence Gate Summary */}
      <div className="space-y-2 border-t border-[var(--border-default)] pt-3.5">
        {gates.map((gate) => {
          const color = barColor(gate.status);
          const Icon =
            gate.status === 'pass'
              ? CheckCircle2
              : gate.status === 'fail'
                ? OctagonX
                : PauseCircle;
          return (
            <div
              key={gate.label}
              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} aria-hidden="true" />
                {gate.label}
              </span>
              <span className="font-mono-tabular text-[11px] font-semibold" style={{ color }}>
                {gate.detail}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
