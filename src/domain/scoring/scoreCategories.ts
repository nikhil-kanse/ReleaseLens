import type { BugItem, PlatformSnapshot, QaSuiteResult } from '../../types/release';
import type { CategoryScore, ScoreStatus, ScoringPolicy } from '../../types/scoring';
import { getAttemptedCount, getExecutedCount, isBugActive } from './blockers';
import { clamp, interpolateCurve, safePctChange } from './curves';
import { hasValidSuiteCounts } from './normalizeRelease';

export function aggregateQaTotals(allSuites: QaSuiteResult[]): {
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  skipped: number;
  executed: number;
  attempted: number;
  passRatePct: number | null;
  coveragePct: number | null;
} {
  const suites = allSuites.filter(hasValidSuiteCounts);
  const total = suites.reduce((sum, s) => sum + s.total, 0);
  const passed = suites.reduce((sum, s) => sum + s.passed, 0);
  const failed = suites.reduce((sum, s) => sum + s.failed, 0);
  const blocked = suites.reduce((sum, s) => sum + s.blocked, 0);
  const skipped = suites.reduce((sum, s) => sum + s.skipped, 0);
  const executed = suites.reduce((sum, s) => sum + getExecutedCount(s), 0);
  const attempted = suites.reduce((sum, s) => sum + getAttemptedCount(s), 0);

  return {
    total,
    passed,
    failed,
    blocked,
    skipped,
    executed,
    attempted,
    passRatePct: attempted > 0 ? (passed / attempted) * 100 : null,
    coveragePct: total > 0 ? (executed / total) * 100 : null,
  };
}

function statusFromScore(score: number | null, hasHardFail = false): ScoreStatus {
  if (score === null) return 'missing';
  if (hasHardFail || score < 60) return 'fail';
  if (score < 85) return 'warn';
  return 'pass';
}

export function scoreCategories(
  snapshot: PlatformSnapshot,
  baseline: PlatformSnapshot | null,
  scopedBugs: BugItem[],
  policy: ScoringPolicy,
): {
  categories: CategoryScore[];
  compositeScore: number;
  availableWeightPct: number;
} {
  const { weights, thresholds, curves } = policy;

  // 1. Stability (Crash-Free Sessions)
  let stabilitySub: number | null = null;
  let stabilityRaw = 'Missing';
  let stabilityDelta: string | undefined;
  let stabilityRationale = 'Crash-free session telemetry is unavailable.';

  if (snapshot.crashFreeSessionsPct !== null) {
    stabilitySub = interpolateCurve(snapshot.crashFreeSessionsPct, curves.crashFree);
    stabilityRaw = `${snapshot.crashFreeSessionsPct.toFixed(2)}%`;
    if (baseline?.crashFreeSessionsPct !== null && baseline?.crashFreeSessionsPct !== undefined) {
      const diff = snapshot.crashFreeSessionsPct - baseline.crashFreeSessionsPct;
      stabilityDelta = `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} pts`;
    }
    if (snapshot.crashFreeSessionsPct < thresholds.crashFreeFloorPct) {
      stabilityRationale = `Below critical floor (${thresholds.crashFreeFloorPct.toFixed(2)}%).`;
    } else if (snapshot.crashFreeSessionsPct >= thresholds.crashFreeTargetPct) {
      stabilityRationale = `Meets target SLA (${thresholds.crashFreeTargetPct.toFixed(2)}%).`;
    } else {
      stabilityRationale = `Above floor (${thresholds.crashFreeFloorPct.toFixed(2)}%), below target (${thresholds.crashFreeTargetPct.toFixed(2)}%).`;
    }
  }

  // 2. QA Quality (75% pass rate + 25% execution coverage)
  const qaTotals = aggregateQaTotals(snapshot.qaSuites);
  const baseQaTotals = baseline ? aggregateQaTotals(baseline.qaSuites) : null;
  let qaSub: number | null = null;
  let qaRaw = 'Missing';
  let qaDelta: string | undefined;
  let qaRationale = 'No executed QA test cases reported.';

  if (qaTotals.passRatePct !== null && qaTotals.coveragePct !== null) {
    const passScore = interpolateCurve(qaTotals.passRatePct, curves.qaPassRate);
    const covScore = clamp(qaTotals.coveragePct, 0, 100);
    qaSub = 0.75 * passScore + 0.25 * covScore;
    qaRaw = `${qaTotals.passRatePct.toFixed(1)}% pass · ${qaTotals.coveragePct.toFixed(0)}% cov`;
    if (baseQaTotals?.passRatePct !== null && baseQaTotals?.passRatePct !== undefined) {
      const diff = qaTotals.passRatePct - baseQaTotals.passRatePct;
      qaDelta = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} pts`;
    }
    qaRationale = `${qaTotals.passed}/${qaTotals.attempted} passed (${qaTotals.failed} failed, ${qaTotals.blocked} blocked).`;
  }

  // 3. Defect Posture (deduplicated bug list passed in)
  const activeP0 = scopedBugs.filter((b) => b.severity === 'P0' && isBugActive(b));
  const activeP1Open = scopedBugs.filter((b) => b.severity === 'P1' && b.status === 'open');
  const activeP1Workaround = scopedBugs.filter(
    (b) => b.severity === 'P1' && b.status === 'workaround',
  );
  const activeP2Regressions = scopedBugs.filter(
    (b) => b.severity === 'P2' && isBugActive(b) && b.isRegression,
  );

  const defectDeductions =
    activeP0.length * thresholds.p0Deduction +
    activeP1Open.length * thresholds.p1OpenDeduction +
    activeP1Workaround.length * thresholds.p1WorkaroundDeduction +
    activeP2Regressions.length * thresholds.p2RegressionDeduction;

  const defectSub = clamp(100 - defectDeductions, 0, 100);
  const defectRaw = `${activeP0.length} P0 · ${activeP1Open.length + activeP1Workaround.length} P1 · ${activeP2Regressions.length} P2r`;
  const defectRationale =
    defectDeductions === 0
      ? 'Zero active P0/P1 defects or P2 regressions.'
      : `−${defectDeductions} pts penalty from open defect posture.`;

  // 4. Performance Health (sub-weighted across available metrics)
  const perfComponents: Array<{ label: string; weight: number; score: number }> = [];
  if (snapshot.perf.coldStartP95Ms !== null) {
    perfComponents.push({
      label: 'Cold Start',
      weight: 40,
      score: interpolateCurve(snapshot.perf.coldStartP95Ms, curves.coldStartMs),
    });
  }
  if (snapshot.perf.jankRatePct !== null) {
    perfComponents.push({
      label: 'Jank',
      weight: 30,
      score: interpolateCurve(snapshot.perf.jankRatePct, curves.jankRatePct),
    });
  }
  if (snapshot.perf.peakMemoryMb !== null) {
    perfComponents.push({
      label: 'Memory',
      weight: 20,
      score: interpolateCurve(snapshot.perf.peakMemoryMb, curves.peakMemoryMb),
    });
  }
  if (snapshot.perf.binarySizeMb !== null) {
    const sizeDeltaPct = safePctChange(
      snapshot.perf.binarySizeMb,
      baseline?.perf.binarySizeMb ?? null,
    );
    const sizeScore =
      sizeDeltaPct === null
        ? 85
        : sizeDeltaPct <= 0
          ? 100
          : clamp(100 - sizeDeltaPct * 5, 0, 100);
    perfComponents.push({ label: 'Size', weight: 10, score: sizeScore });
  }

  let perfSub: number | null = null;
  let perfRaw = 'Missing';
  let perfDelta: string | undefined;
  let perfRationale = 'Performance telemetry is unavailable.';

  if (perfComponents.length > 0) {
    const totalPerfW = perfComponents.reduce((s, c) => s + c.weight, 0);
    perfSub = perfComponents.reduce((s, c) => s + c.score * c.weight, 0) / totalPerfW;
    const csText =
      snapshot.perf.coldStartP95Ms !== null
        ? `${Math.round(snapshot.perf.coldStartP95Ms).toLocaleString()}ms`
        : '—';
    const jankText =
      snapshot.perf.jankRatePct !== null ? `${snapshot.perf.jankRatePct.toFixed(1)}% jank` : '—';
    perfRaw = `${csText} · ${jankText}`;
    if (snapshot.perf.coldStartP95Ms !== null && baseline?.perf.coldStartP95Ms !== null && baseline?.perf.coldStartP95Ms !== undefined) {
      const csDiff = safePctChange(snapshot.perf.coldStartP95Ms, baseline.perf.coldStartP95Ms);
      if (csDiff !== null) {
        perfDelta = `${csDiff >= 0 ? '+' : ''}${csDiff.toFixed(1)}% launch`;
      }
    }
    perfRationale =
      perfComponents.length < 4
        ? `Partial telemetry (${perfComponents.length}/4 metrics available).`
        : `Blended across Cold Start, Jank, Memory, and Binary Size.`;
  }

  // 5. Baseline Regression Delta (neutral = 75 when matching baseline)
  let deltaSub: number | null = null;
  let deltaRaw = 'No baseline';
  let deltaRationale = 'Select a baseline release to score release-over-release movement.';

  if (baseline) {
    const deltaSignals: number[] = [];

    if (snapshot.crashFreeSessionsPct !== null && baseline.crashFreeSessionsPct !== null) {
      const cfDiff = snapshot.crashFreeSessionsPct - baseline.crashFreeSessionsPct;
      deltaSignals.push(clamp(75 + cfDiff * 120, 0, 100));
    }
    if (qaTotals.passRatePct !== null && baseQaTotals?.passRatePct !== null && baseQaTotals?.passRatePct !== undefined) {
      const qaDiff = qaTotals.passRatePct - baseQaTotals.passRatePct;
      deltaSignals.push(clamp(75 + qaDiff * 6, 0, 100));
    }
    const csChangePct = safePctChange(
      snapshot.perf.coldStartP95Ms,
      baseline.perf.coldStartP95Ms,
    );
    if (csChangePct !== null) {
      deltaSignals.push(clamp(75 - csChangePct * 1.8, 0, 100));
    }
    if (snapshot.perf.jankRatePct !== null && baseline.perf.jankRatePct !== null) {
      const jankDiff = snapshot.perf.jankRatePct - baseline.perf.jankRatePct;
      deltaSignals.push(clamp(75 - jankDiff * 18, 0, 100));
    }

    if (deltaSignals.length > 0) {
      deltaSub = deltaSignals.reduce((s, v) => s + v, 0) / deltaSignals.length;
      if (deltaSub >= 80) {
        deltaRaw = 'Improved';
        deltaRationale = `Net improvement across ${deltaSignals.length} compared signals vs baseline.`;
      } else if (deltaSub >= 68) {
        deltaRaw = 'Stable';
        deltaRationale = `Broadly in line with baseline across ${deltaSignals.length} signals.`;
      } else {
        deltaRaw = 'Regressed';
        deltaRationale = `Net regression detected across ${deltaSignals.length} compared signals.`;
      }
    }
  }

  const rawEntries: Array<{
    key: CategoryScore['key'];
    label: string;
    weight: number;
    rawValue: string;
    subScore: number | null;
    deltaLabel?: string;
    rationale: string;
    hasHardFail?: boolean;
  }> = [
    {
      key: 'stability',
      label: 'Stability (Crash-Free)',
      weight: weights.stability,
      rawValue: stabilityRaw,
      subScore: stabilitySub,
      deltaLabel: stabilityDelta,
      rationale: stabilityRationale,
      hasHardFail:
        snapshot.crashFreeSessionsPct !== null &&
        snapshot.crashFreeSessionsPct < thresholds.crashFreeFloorPct,
    },
    {
      key: 'qaQuality',
      label: 'QA Pass & Coverage',
      weight: weights.qaQuality,
      rawValue: qaRaw,
      subScore: qaSub,
      deltaLabel: qaDelta,
      rationale: qaRationale,
    },
    {
      key: 'defectPosture',
      label: 'Defect Posture',
      weight: weights.defectPosture,
      rawValue: defectRaw,
      subScore: defectSub,
      rationale: defectRationale,
      hasHardFail: activeP0.length > 0,
    },
    {
      key: 'performance',
      label: 'Performance Health',
      weight: weights.performance,
      rawValue: perfRaw,
      subScore: perfSub,
      deltaLabel: perfDelta,
      rationale: perfRationale,
    },
    {
      key: 'baselineDelta',
      label: 'Baseline Delta',
      weight: weights.baselineDelta,
      rawValue: deltaRaw,
      subScore: deltaSub,
      rationale: deltaRationale,
    },
  ];

  // Dynamically renormalize effective weights across available categories so missing baseline
  // doesn't unfairly cap a release at 90/100.
  const availableWeight = rawEntries.reduce(
    (sum, e) => (e.subScore !== null ? sum + e.weight : sum),
    0,
  );
  const totalConfiguredWeight = rawEntries.reduce((sum, e) => sum + e.weight, 0);

  const categories: CategoryScore[] = rawEntries.map((entry) => {
    const effectiveWeight =
      entry.subScore !== null && availableWeight > 0
        ? (entry.weight / availableWeight) * 100
        : 0;
    const weightedPoints =
      entry.subScore !== null ? (entry.subScore * effectiveWeight) / 100 : 0;

    return {
      key: entry.key,
      label: entry.label,
      weight: entry.weight,
      effectiveWeight,
      rawValue: entry.rawValue,
      subScore: entry.subScore,
      weightedPoints,
      status: statusFromScore(entry.subScore, entry.hasHardFail),
      deltaLabel: entry.deltaLabel,
      rationale: entry.rationale,
    };
  });

  const compositeScore = clamp(
    categories.reduce((sum, c) => sum + c.weightedPoints, 0),
    0,
    100,
  );
  const availableWeightPct =
    totalConfiguredWeight > 0 ? (availableWeight / totalConfiguredWeight) * 100 : 0;

  return { categories, compositeScore, availableWeightPct };
}
