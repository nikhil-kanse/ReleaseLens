import type {
  BlockerFinding,
  CategoryScore,
  EvidenceGap,
  Verdict,
  WarningFinding,
} from '../../types/scoring';
import type { PlatformScope } from '../../types/release';
import { platformDisplayLabel } from '../../utils/formatters';

/** A platform whose own score is below the minimum, with nothing else blocking it. */
export interface ScoreFailure {
  platform: PlatformScope;
  compositeScore: number;
  breakdown: CategoryScore[];
}

/** Names each failing platform with its score. A failing score never rounds up to the minimum. */
export function describeScoreFailures(failures: ScoreFailure[], minScore: number): string {
  const scores = failures.map(({ platform, compositeScore }) => {
    const rounded = Math.round(compositeScore);
    const shown = rounded < minScore ? rounded : (Math.floor(compositeScore * 10) / 10).toFixed(1);
    return `${platformDisplayLabel(platform)} score (${shown}/100)`;
  });
  return `${scores.join(' and ')} below the minimum of ${minScore}`;
}

export function buildRecommendedRollout(verdict: Verdict): string {
  switch (verdict) {
    case 'GO':
      return 'Standard staged rollout (25% → 50% → 100% over 48h)';
    case 'CONDITIONAL_GO':
      return 'Canary rollout (5–10%) with 24h monitoring & EM sign-off';
    case 'HOLD':
      return 'Hold release until missing evidence is collected & re-evaluated';
    case 'NO_GO':
      return 'Block release until all hard gates and P0 defects are resolved';
  }
}

export function buildNarrativeSummary(params: {
  verdict: Verdict;
  compositeScore: number;
  hardBlockers: BlockerFinding[];
  evidenceGaps: EvidenceGap[];
  warnings: WarningFinding[];
  scoreFailures: ScoreFailure[];
  minScore: number;
}): string {
  const { verdict, compositeScore, hardBlockers, evidenceGaps, warnings, scoreFailures, minScore } =
    params;
  const rounded = Math.round(compositeScore);

  if (verdict === 'NO_GO') {
    if (hardBlockers.length > 0) {
      const top = hardBlockers
        .slice(0, 2)
        .map((b) => `${b.title} (${b.ruleId}${b.platform !== 'all' ? `, ${b.platform}` : ''})`)
        .join(' and ');
      const extra =
        hardBlockers.length > 2 ? ` (+${hardBlockers.length - 2} more)` : '';
      return `Hard gate override forces NO-GO despite a ${rounded}/100 weighted score. Blocked by ${top}${extra}.`;
    }
    const drags = scoreFailures.map(({ breakdown }) => {
      const weakest = [...breakdown]
        .filter((c) => c.subScore !== null)
        .sort((a, b) => (a.subScore ?? 0) - (b.subScore ?? 0))[0];
      return weakest?.label ?? 'overall metrics';
    });
    return `${describeScoreFailures(scoreFailures, minScore)}. Primary drag: ${[...new Set(drags)].join(' and ')}.`;
  }

  if (verdict === 'HOLD') {
    const top = evidenceGaps
      .slice(0, 2)
      .map((g) => `${g.title}${g.platform !== 'all' ? ` (${g.platform})` : ''}`)
      .join(' and ');
    const extra =
      evidenceGaps.length > 2 ? ` (+${evidenceGaps.length - 2} more gaps)` : '';
    return `Insufficient evidence to authorize release — verdict set to HOLD. Missing: ${top}${extra}.`;
  }

  if (verdict === 'CONDITIONAL_GO') {
    if (warnings.length > 0) {
      const topWarnings = warnings
        .slice(0, 2)
        .map((w) => `${w.title}${w.platform !== 'all' ? ` (${w.platform})` : ''}`)
        .join(' and ');
      return `No hard blockers open (${rounded}/100). Held back from GO by ${topWarnings}. Proceed only with canary guardrails.`;
    }
    return `No hard blockers open, but composite score (${rounded}/100) sits in the conditional band. Canary rollout recommended.`;
  }

  return `All hard gates passed with complete evidence and a ${rounded}/100 score. Zero unmitigated P0/P1 defects open.`;
}
