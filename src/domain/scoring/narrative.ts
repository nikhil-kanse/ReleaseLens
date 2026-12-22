import type {
  BlockerFinding,
  CategoryScore,
  EvidenceGap,
  Verdict,
  WarningFinding,
} from '../../types/scoring';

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
  breakdown: CategoryScore[];
}): string {
  const { verdict, compositeScore, hardBlockers, evidenceGaps, warnings, breakdown } = params;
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
    const weakest = [...breakdown]
      .filter((c) => c.subScore !== null)
      .sort((a, b) => (a.subScore ?? 0) - (b.subScore ?? 0))[0];
    return `Weighted score (${rounded}/100) falls below the minimum release threshold. Primary drag: ${weakest?.label ?? 'overall metrics'}.`;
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
