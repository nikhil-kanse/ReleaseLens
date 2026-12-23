import type {
  Platform,
  PlatformScope,
  PlatformSnapshot,
  QaSuiteResult,
  ReleaseSnapshot,
} from '../../types/release';
import type {
  BlockerFinding,
  EvidenceGap,
  ReadinessEvaluation,
  ScoringPolicy,
  Verdict,
  WarningFinding,
} from '../../types/scoring';
import { isEligibleBaseline } from './baseline';
import { evaluatePlatformBlockersAndEvidence, isBugActive } from './blockers';
import { buildNarrativeSummary, buildRecommendedRollout, describeScoreFailures } from './narrative';
import { normalizeRelease } from './normalizeRelease';
import { scoreCategories } from './scoreCategories';

function dedupeByKey<T>(items: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = keyFn(item);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(item);
    }
  }
  return out;
}

function decideVerdict(params: {
  hardBlockers: BlockerFinding[];
  evidenceGaps: EvidenceGap[];
  warnings: WarningFinding[];
  compositeScore: number;
  unmitigatedP1Count: number;
  policy: ScoringPolicy;
}): { verdict: Verdict; reason: string } {
  const { hardBlockers, evidenceGaps, compositeScore, unmitigatedP1Count, policy } = params;
  const { thresholds } = policy;

  // Priority 1: Failed hard gates / unresolved critical defects ALWAYS override weighted score -> NO_GO
  if (hardBlockers.length > 0) {
    return {
      verdict: 'NO_GO',
      reason: `${hardBlockers.length} hard gate${hardBlockers.length > 1 ? 's' : ''} failed (overrides score)`,
    };
  }

  // Priority 2: Missing or insufficient evidence -> HOLD
  if (evidenceGaps.length > 0) {
    return {
      verdict: 'HOLD',
      reason: `${evidenceGaps.length} evidence gap${evidenceGaps.length > 1 ? 's' : ''} require verification`,
    };
  }

  // Priority 3: Composite score below conditional floor -> NO_GO
  if (compositeScore < thresholds.conditionalMinScore) {
    return {
      verdict: 'NO_GO',
      reason: `Composite score (${Math.round(compositeScore)}) below ${thresholds.conditionalMinScore}`,
    };
  }

  // Priority 4: High score with zero unmitigated P1s -> GO
  if (compositeScore >= thresholds.goMinScore && unmitigatedP1Count === 0) {
    return {
      verdict: 'GO',
      reason: `All gates green · score >= ${thresholds.goMinScore}`,
    };
  }

  // Priority 5: Conditional GO
  const reason =
    unmitigatedP1Count > 0 && compositeScore >= thresholds.goMinScore
      ? `${unmitigatedP1Count} unmitigated P1 bug${unmitigatedP1Count > 1 ? 's prevent' : ' prevents'} full GO`
      : Math.round(compositeScore) >= thresholds.goMinScore && compositeScore < thresholds.goMinScore
        ? `Raw score (${compositeScore.toFixed(1)}) just below ${thresholds.goMinScore} GO cutoff`
        : `Score in conditional band (${thresholds.conditionalMinScore}–${thresholds.goMinScore - 1})`;
  return { verdict: 'CONDITIONAL_GO', reason };
}

function strictestVerdict(a: Verdict, b: Verdict): Verdict {
  const rank: Record<Verdict, number> = {
    NO_GO: 3,
    HOLD: 2,
    CONDITIONAL_GO: 1,
    GO: 0,
  };
  return rank[a] >= rank[b] ? a : b;
}

function weightedAvgNullable(
  a: number | null,
  wa: number,
  b: number | null,
  wb: number,
): number | null {
  if (a !== null && b !== null) {
    const sumW = wa + wb;
    if (sumW <= 0) return (a + b) / 2;
    return (a * wa + b * wb) / sumW;
  }
  return a ?? b ?? null;
}

export function combinePlatformSnapshots(
  android: PlatformSnapshot,
  ios: PlatformSnapshot,
): PlatformSnapshot {
  const wA = android.sessions && android.sessions > 0 ? android.sessions : 1;
  const wI = ios.sessions && ios.sessions > 0 ? ios.sessions : 1;

  // Combine QA suites by key
  const suiteKeys = Array.from(
    new Set([...android.qaSuites.map((s) => s.key), ...ios.qaSuites.map((s) => s.key)]),
  );
  const qaSuites: QaSuiteResult[] = suiteKeys.map((key) => {
    const sA = android.qaSuites.find((s) => s.key === key);
    const sI = ios.qaSuites.find((s) => s.key === key);
    const template = sA ?? sI!;
    return {
      key: template.key,
      label: template.label,
      mandatory: Boolean(sA?.mandatory || sI?.mandatory),
      isGateSuite: Boolean(sA?.isGateSuite || sI?.isGateSuite),
      total: (sA?.total ?? 0) + (sI?.total ?? 0),
      passed: (sA?.passed ?? 0) + (sI?.passed ?? 0),
      failed: (sA?.failed ?? 0) + (sI?.failed ?? 0),
      blocked: (sA?.blocked ?? 0) + (sI?.blocked ?? 0),
      skipped: (sA?.skipped ?? 0) + (sI?.skipped ?? 0),
      blockerFailures: (sA?.blockerFailures ?? 0) + (sI?.blockerFailures ?? 0),
    };
  });

  // Combine trend points by build label
  const builds = Array.from(
    new Set([...android.trendHistory.map((t) => t.build), ...ios.trendHistory.map((t) => t.build)]),
  );
  const trendHistory = builds.map((build) => {
    const tA = android.trendHistory.find((t) => t.build === build);
    const tI = ios.trendHistory.find((t) => t.build === build);
    return {
      build,
      date: tA?.date ?? tI?.date ?? '',
      crashFreeSessionsPct: weightedAvgNullable(
        tA?.crashFreeSessionsPct ?? null,
        wA,
        tI?.crashFreeSessionsPct ?? null,
        wI,
      ),
      coldStartP95Ms: weightedAvgNullable(tA?.coldStartP95Ms ?? null, wA, tI?.coldStartP95Ms ?? null, wI),
      jankRatePct: weightedAvgNullable(tA?.jankRatePct ?? null, wA, tI?.jankRatePct ?? null, wI),
      peakMemoryMb: weightedAvgNullable(tA?.peakMemoryMb ?? null, wA, tI?.peakMemoryMb ?? null, wI),
    };
  });

  return {
    platform: 'android',
    buildNumber: `${android.buildNumber} / ${ios.buildNumber}`,
    sessions:
      android.sessions !== null || ios.sessions !== null
        ? (android.sessions ?? 0) + (ios.sessions ?? 0)
        : null,
    crashFreeSessionsPct:
      android.crashFreeSessionsPct !== null && ios.crashFreeSessionsPct !== null
        ? weightedAvgNullable(android.crashFreeSessionsPct, wA, ios.crashFreeSessionsPct, wI)
        : null,
    crashFreeUsersPct:
      android.crashFreeUsersPct !== null && ios.crashFreeUsersPct !== null
        ? weightedAvgNullable(android.crashFreeUsersPct, wA, ios.crashFreeUsersPct, wI)
        : null,
    qaSuites,
    perf: {
      coldStartP95Ms:
        android.perf.coldStartP95Ms !== null && ios.perf.coldStartP95Ms !== null
          ? weightedAvgNullable(android.perf.coldStartP95Ms, wA, ios.perf.coldStartP95Ms, wI)
          : null,
      coldStartP50Ms:
        android.perf.coldStartP50Ms !== null && ios.perf.coldStartP50Ms !== null
          ? weightedAvgNullable(android.perf.coldStartP50Ms, wA, ios.perf.coldStartP50Ms, wI)
          : null,
      jankRatePct:
        android.perf.jankRatePct !== null && ios.perf.jankRatePct !== null
          ? weightedAvgNullable(android.perf.jankRatePct, wA, ios.perf.jankRatePct, wI)
          : null,
      peakMemoryMb:
        android.perf.peakMemoryMb !== null && ios.perf.peakMemoryMb !== null
          ? Math.max(android.perf.peakMemoryMb, ios.perf.peakMemoryMb)
          : null,
      binarySizeMb:
        android.perf.binarySizeMb !== null && ios.perf.binarySizeMb !== null
          ? weightedAvgNullable(android.perf.binarySizeMb, wA, ios.perf.binarySizeMb, wI)
          : null,
    },
    trendHistory,
  };
}

function evaluateSinglePlatform(
  platform: Platform,
  release: ReleaseSnapshot,
  baseline: ReleaseSnapshot | null,
  policy: ScoringPolicy,
  baselineRequired: boolean,
): ReadinessEvaluation {
  const snapshot = release.platforms[platform];
  const baseSnapshot = baseline ? baseline.platforms[platform] : null;
  const scopedBugs = release.bugs.filter((b) => b.platforms.includes(platform));

  const { hardBlockers, evidenceGaps, warnings } = evaluatePlatformBlockersAndEvidence(
    platform,
    snapshot,
    baseSnapshot,
    release.bugs,
    release.complianceChecks,
    policy,
    baselineRequired,
    release.dataIssues,
  );

  const { categories, compositeScore, availableWeightPct } = scoreCategories(
    snapshot,
    baseSnapshot,
    scopedBugs,
    policy,
  );

  const unmitigatedP1Count = scopedBugs.filter(
    (b) => b.severity === 'P1' && b.status === 'open',
  ).length;

  const decision = decideVerdict({
    hardBlockers,
    evidenceGaps,
    warnings,
    compositeScore,
    unmitigatedP1Count,
    policy,
  });
  const { verdict } = decision;
  const scoreFailures =
    verdict === 'NO_GO' && hardBlockers.length === 0
      ? [{ platform, compositeScore, breakdown: categories }]
      : [];
  const minScore = policy.thresholds.conditionalMinScore;
  const reason =
    scoreFailures.length > 0 ? describeScoreFailures(scoreFailures, minScore) : decision.reason;

  return {
    releaseId: release.id,
    baselineId: baseline?.id ?? null,
    scope: platform,
    verdict,
    verdictReason: reason,
    compositeScore,
    availableWeightPct,
    hasSufficientEvidence: evidenceGaps.length === 0,
    hardBlockers,
    evidenceGaps,
    warnings,
    breakdown: categories,
    narrativeSummary: buildNarrativeSummary({
      verdict,
      compositeScore,
      hardBlockers,
      evidenceGaps,
      warnings,
      scoreFailures,
      minScore,
    }),
    recommendedRollout: buildRecommendedRollout(verdict),
    policyVersion: policy.version,
  };
}

/**
 * Pure release evaluation entry point.
 * Evaluates Android & iOS individually, then aggregates for 'all' using strictest-gate logic
 * so a healthy platform can never mask a failing or unverified platform.
 * A candidate needs an eligible baseline (see baseline.ts); an already released version does not.
 */
export function evaluateRelease(
  rawRelease: ReleaseSnapshot,
  rawBaseline: ReleaseSnapshot | null | undefined,
  scope: PlatformScope,
  policy: ScoringPolicy,
): ReadinessEvaluation {
  const release = normalizeRelease(rawRelease);
  const baseline =
    rawBaseline != null && isEligibleBaseline(release, rawBaseline)
      ? normalizeRelease(rawBaseline)
      : null;
  // A released version may be viewed without a baseline, but not with one that was rejected.
  const baselineRequired = release.status !== 'released' || (rawBaseline != null && !baseline);

  if (scope === 'android' || scope === 'ios') {
    return evaluateSinglePlatform(scope, release, baseline, policy, baselineRequired);
  }

  const androidEval = evaluateSinglePlatform('android', release, baseline, policy, baselineRequired);
  const iosEval = evaluateSinglePlatform('ios', release, baseline, policy, baselineRequired);

  const combinedSnapshot = combinePlatformSnapshots(
    release.platforms.android,
    release.platforms.ios,
  );
  const combinedBaseline = baseline
    ? combinePlatformSnapshots(baseline.platforms.android, baseline.platforms.ios)
    : null;

  // Deduplicate bugs across platforms so shared bugs aren't double-penalized
  const uniqueBugs = dedupeByKey(release.bugs, (b) => b.id);

  const { categories, availableWeightPct } = scoreCategories(
    combinedSnapshot,
    combinedBaseline,
    uniqueBugs,
    policy,
  );

  const hardBlockers = [...androidEval.hardBlockers, ...iosEval.hardBlockers];
  const evidenceGaps = [...androidEval.evidenceGaps, ...iosEval.evidenceGaps];
  const warnings = [...androidEval.warnings, ...iosEval.warnings];

  // Session-weighted composite score across both platforms
  const sA = release.platforms.android.sessions ?? 0;
  const sI = release.platforms.ios.sessions ?? 0;
  const totalSessions = sA + sI;
  const weightedComposite =
    totalSessions > 0
      ? (androidEval.compositeScore * sA + iosEval.compositeScore * sI) / totalSessions
      : (androidEval.compositeScore + iosEval.compositeScore) / 2;

  const unmitigatedP1Count = uniqueBugs.filter(
    (b) => b.severity === 'P1' && isBugActive(b) && b.status === 'open',
  ).length;

  const platformStrictVerdict = strictestVerdict(androidEval.verdict, iosEval.verdict);
  const combinedDecision = decideVerdict({
    hardBlockers,
    evidenceGaps,
    warnings,
    compositeScore: weightedComposite,
    unmitigatedP1Count,
    policy,
  });

  const verdict = strictestVerdict(platformStrictVerdict, combinedDecision.verdict);
  // Without hard blockers, NO-GO can only come from a platform whose own score is too low
  const scoreFailures =
    verdict === 'NO_GO' && hardBlockers.length === 0
      ? [androidEval, iosEval]
          .filter((e) => e.verdict === 'NO_GO')
          .map((e) => ({
            platform: e.scope,
            compositeScore: e.compositeScore,
            breakdown: e.breakdown,
          }))
      : [];
  const minScore = policy.thresholds.conditionalMinScore;
  const reason =
    scoreFailures.length > 0
      ? describeScoreFailures(scoreFailures, minScore)
      : verdict === combinedDecision.verdict
        ? combinedDecision.reason
        : `Driven by platform gate (Android: ${androidEval.verdict}, iOS: ${iosEval.verdict})`;

  return {
    releaseId: release.id,
    baselineId: baseline?.id ?? null,
    scope: 'all',
    verdict,
    verdictReason: reason,
    compositeScore: weightedComposite,
    availableWeightPct,
    hasSufficientEvidence: evidenceGaps.length === 0,
    platformEvaluations: {
      android: androidEval,
      ios: iosEval,
    },
    hardBlockers,
    evidenceGaps,
    warnings,
    breakdown: categories,
    narrativeSummary: buildNarrativeSummary({
      verdict,
      compositeScore: weightedComposite,
      hardBlockers,
      evidenceGaps,
      warnings,
      scoreFailures,
      minScore,
    }),
    recommendedRollout: buildRecommendedRollout(verdict),
    policyVersion: policy.version,
  };
}
