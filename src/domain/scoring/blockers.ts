import type {
  BugItem,
  ComplianceCheck,
  Platform,
  PlatformSnapshot,
  QaSuiteResult,
} from '../../types/release';
import type { BlockerFinding, EvidenceGap, ScoringPolicy, WarningFinding } from '../../types/scoring';
import { safePctChange } from './curves';

export function getExecutedCount(suite: QaSuiteResult): number {
  return suite.passed + suite.failed + suite.blocked;
}

export function getSuiteCoveragePct(suite: QaSuiteResult): number | null {
  if (suite.total <= 0) return null;
  const executed = getExecutedCount(suite);
  return (executed / suite.total) * 100;
}

export function getSuitePassRatePct(suite: QaSuiteResult): number | null {
  const executed = getExecutedCount(suite);
  if (executed <= 0) return null;
  return (suite.passed / executed) * 100;
}

export function isBugActive(bug: BugItem): boolean {
  return bug.status === 'open' || bug.status === 'workaround';
}

export function evaluatePlatformBlockersAndEvidence(
  platform: Platform,
  snapshot: PlatformSnapshot,
  baseline: PlatformSnapshot | null,
  bugs: BugItem[],
  complianceChecks: ComplianceCheck[],
  policy: ScoringPolicy,
): {
  hardBlockers: BlockerFinding[];
  evidenceGaps: EvidenceGap[];
  warnings: WarningFinding[];
} {
  const { thresholds } = policy;
  const hardBlockers: BlockerFinding[] = [];
  const evidenceGaps: EvidenceGap[] = [];
  const warnings: WarningFinding[] = [];

  // HB-1: Unresolved P0 defects (always overrides score)
  const platformBugs = bugs.filter((b) => b.platforms.includes(platform));
  const unresolvedP0s = platformBugs.filter(
    (b) => b.severity === 'P0' && isBugActive(b),
  );
  if (unresolvedP0s.length > 0) {
    hardBlockers.push({
      ruleId: 'HB-1',
      title: `Unresolved P0 defect${unresolvedP0s.length > 1 ? 's' : ''}`,
      platform,
      observed: `${unresolvedP0s.length} open P0 (${unresolvedP0s.map((b) => b.id).join(', ')})`,
      threshold: '0 unresolved P0 bugs',
      linkedEntityIds: unresolvedP0s.map((b) => b.id),
      remediationHint: 'Verify fix on a new RC build or formally isolate before shipping.',
    });
  }

  // Open P1 warnings (non-blocking, prevents automatic GO if unmitigated)
  const unmitigatedP1s = platformBugs.filter(
    (b) => b.severity === 'P1' && b.status === 'open',
  );
  if (unmitigatedP1s.length > 0) {
    warnings.push({
      id: `WARN-P1-${platform}`,
      title: `${unmitigatedP1s.length} unmitigated P1 bug${unmitigatedP1s.length > 1 ? 's' : ''}`,
      platform,
      observed: unmitigatedP1s.map((b) => b.id).join(', '),
      target: '0 open P1s without verified workaround',
      linkedEntityIds: unmitigatedP1s.map((b) => b.id),
    });
  }

  // HB-2 / EV-1: Crash-free telemetry check
  if (snapshot.crashFreeSessionsPct === null) {
    evidenceGaps.push({
      ruleId: 'EV-1',
      title: 'Missing crash-free session telemetry',
      platform,
      observed: 'No data reported',
      required: `Crash-free sessions >= ${thresholds.crashFreeFloorPct.toFixed(2)}%`,
      remediationHint: 'Confirm crash SDK symbol upload and telemetry ingestion for this build.',
    });
  } else if (
    snapshot.sessions === null ||
    snapshot.sessions < thresholds.minSessionSampleForEvidence
  ) {
    evidenceGaps.push({
      ruleId: 'EV-2',
      title: 'Insufficient beta session sample size',
      platform,
      observed: `${snapshot.sessions !== null ? snapshot.sessions.toLocaleString() : 0} sessions`,
      required: `>= ${thresholds.minSessionSampleForEvidence.toLocaleString()} sessions`,
      remediationHint: 'Wait for additional dogfood/beta soak time before issuing GO.',
    });
    // Still flag hard blocker if the observed crash rate is already catastrophic below floor!
    if (snapshot.crashFreeSessionsPct < thresholds.crashFreeFloorPct) {
      hardBlockers.push({
        ruleId: 'HB-2',
        title: 'Crash-free sessions below critical floor',
        platform,
        observed: `${snapshot.crashFreeSessionsPct.toFixed(2)}% (low sample)`,
        threshold: `>= ${thresholds.crashFreeFloorPct.toFixed(2)}%`,
        linkedEntityIds: [],
        remediationHint: 'Investigate top crash clusters immediately before expanding rollout.',
      });
    }
  } else if (snapshot.crashFreeSessionsPct < thresholds.crashFreeFloorPct) {
    hardBlockers.push({
      ruleId: 'HB-2',
      title: 'Crash-free sessions below critical floor',
      platform,
      observed: `${snapshot.crashFreeSessionsPct.toFixed(2)}%`,
      threshold: `>= ${thresholds.crashFreeFloorPct.toFixed(2)}%`,
      linkedEntityIds: [],
      remediationHint: 'Resolve top crash stacks and verify recovery on next RC.',
    });
  } else if (snapshot.crashFreeSessionsPct < thresholds.crashFreeWarnPct) {
    warnings.push({
      id: `WARN-CF-${platform}`,
      title: 'Crash-free sessions below target',
      platform,
      observed: `${snapshot.crashFreeSessionsPct.toFixed(2)}%`,
      target: `>= ${thresholds.crashFreeWarnPct.toFixed(2)}%`,
      linkedEntityIds: [],
    });
  }

  // HB-3 & HB-4 & EV-3: QA suites
  if (snapshot.qaSuites.length === 0) {
    evidenceGaps.push({
      ruleId: 'EV-3',
      title: 'No QA suite results reported',
      platform,
      observed: '0 suites',
      required: 'Smoke, Critical Flows, and Regression results',
      remediationHint: 'Attach QA test execution report before sign-off.',
    });
  } else {
    for (const suite of snapshot.qaSuites) {
      const executed = getExecutedCount(suite);
      const passRate = getSuitePassRatePct(suite);
      const coverage = getSuiteCoveragePct(suite);
      const isGate = thresholds.gateSuites.includes(suite.key) || suite.isGateSuite;

      if (suite.mandatory && (suite.total === 0 || executed === 0)) {
        evidenceGaps.push({
          ruleId: 'EV-4',
          title: `Mandatory QA suite unexecuted: ${suite.label}`,
          platform,
          observed: '0 tests executed',
          required: isGate ? '100% pass & executed' : `>= ${thresholds.minRegressionCoveragePct}% executed`,
          remediationHint: `Execute ${suite.label} suite and re-evaluate release readiness.`,
        });
        continue;
      }

      if (isGate && (passRate === null || passRate < 100 || suite.blockerFailures > 0)) {
        hardBlockers.push({
          ruleId: 'HB-3',
          title: `Gate QA suite failed: ${suite.label}`,
          platform,
          observed: `${passRate !== null ? passRate.toFixed(1) : '0.0'}% pass (${suite.failed} failed, ${suite.blockerFailures} blocker)`,
          threshold: '100% pass, 0 blocker failures',
          linkedEntityIds: [suite.key],
          remediationHint: `Triage failing ${suite.label} cases and rerun after fix.`,
        });
      }

      if (suite.key === 'regression' && coverage !== null) {
        if (coverage < thresholds.minSuiteCoverageForEvidencePct) {
          evidenceGaps.push({
            ruleId: 'EV-5',
            title: 'Insufficient Regression QA coverage',
            platform,
            observed: `${coverage.toFixed(1)}% executed (${executed}/${suite.total})`,
            required: `>= ${thresholds.minRegressionCoveragePct}% executed`,
            remediationHint: 'Complete remaining regression test cases.',
          });
        } else if (coverage < thresholds.minRegressionCoveragePct) {
          hardBlockers.push({
            ruleId: 'HB-4',
            title: 'Regression coverage below release gate',
            platform,
            observed: `${coverage.toFixed(1)}% executed (${executed}/${suite.total})`,
            threshold: `>= ${thresholds.minRegressionCoveragePct}% executed`,
            linkedEntityIds: [suite.key],
            remediationHint: 'Finish pending regression suite tests or document approved waiver.',
          });
        }
      }
    }
  }

  // HB-5 & EV-6: Performance gates & missing telemetry
  const { perf } = snapshot;
  const missingPerfFields: string[] = [];
  if (perf.coldStartP95Ms === null) missingPerfFields.push('Cold Start p95');
  if (perf.jankRatePct === null) missingPerfFields.push('Jank Rate');
  if (perf.peakMemoryMb === null) missingPerfFields.push('Peak Memory');
  if (perf.binarySizeMb === null) missingPerfFields.push('Binary Size');

  if (missingPerfFields.length > 0) {
    evidenceGaps.push({
      ruleId: 'EV-6',
      title: 'Incomplete performance telemetry',
      platform,
      observed: `Missing: ${missingPerfFields.join(', ')}`,
      required: 'Cold Start p95, Jank, Memory, and Binary Size metrics',
      remediationHint: 'Run automated performance benchmark suite for this build.',
    });
  }

  if (perf.coldStartP95Ms !== null) {
    const csDeltaPct = safePctChange(perf.coldStartP95Ms, baseline?.perf.coldStartP95Ms ?? null);
    if (perf.coldStartP95Ms > thresholds.coldStartCeilingMs) {
      hardBlockers.push({
        ruleId: 'HB-5',
        title: 'Cold start p95 exceeds absolute ceiling',
        platform,
        observed: `${Math.round(perf.coldStartP95Ms).toLocaleString()} ms`,
        threshold: `<= ${thresholds.coldStartCeilingMs.toLocaleString()} ms`,
        linkedEntityIds: [],
        remediationHint: 'Profile app launch trace to eliminate blocking main-thread work.',
      });
    } else if (csDeltaPct !== null && csDeltaPct > thresholds.coldStartMaxRegressionPct) {
      hardBlockers.push({
        ruleId: 'HB-5',
        title: 'Severe cold start regression vs baseline',
        platform,
        observed: `+${csDeltaPct.toFixed(1)}% (${Math.round(perf.coldStartP95Ms).toLocaleString()} ms)`,
        threshold: `<= +${thresholds.coldStartMaxRegressionPct}% vs baseline`,
        linkedEntityIds: [],
        remediationHint: 'Bisect startup regressions introduced since the baseline release.',
      });
    } else if (perf.coldStartP95Ms > thresholds.coldStartTargetMs) {
      warnings.push({
        id: `WARN-CS-${platform}`,
        title: 'Cold start p95 above target',
        platform,
        observed: `${Math.round(perf.coldStartP95Ms).toLocaleString()} ms${csDeltaPct !== null ? ` (${csDeltaPct >= 0 ? '+' : ''}${csDeltaPct.toFixed(1)}% vs base)` : ''}`,
        target: `<= ${thresholds.coldStartTargetMs.toLocaleString()} ms`,
        linkedEntityIds: [],
      });
    }
  }

  if (perf.binarySizeMb !== null && baseline?.perf.binarySizeMb !== null && baseline?.perf.binarySizeMb !== undefined) {
    const sizeDeltaPct = safePctChange(perf.binarySizeMb, baseline.perf.binarySizeMb);
    if (sizeDeltaPct !== null && sizeDeltaPct > thresholds.binarySizeMaxGrowthPct) {
      hardBlockers.push({
        ruleId: 'HB-5',
        title: 'App binary size growth exceeds gate',
        platform,
        observed: `+${sizeDeltaPct.toFixed(1)}% (${perf.binarySizeMb.toFixed(1)} MB)`,
        threshold: `<= +${thresholds.binarySizeMaxGrowthPct}% vs baseline`,
        linkedEntityIds: [],
        remediationHint: 'Audit newly bundled assets, SDKs, or unstripped debug symbols.',
      });
    }
  }

  if (perf.jankRatePct !== null && perf.jankRatePct > thresholds.jankWarnPct) {
    warnings.push({
      id: `WARN-JANK-${platform}`,
      title: 'Frame drop / jank rate elevated',
      platform,
      observed: `${perf.jankRatePct.toFixed(1)}%`,
      target: `<= ${thresholds.jankWarnPct.toFixed(1)}%`,
      linkedEntityIds: [],
    });
  }

  // HB-6 & EV-7: Required compliance checks
  const relevantChecks = complianceChecks.filter(
    (c) => c.required && (c.platform === 'all' || c.platform === platform),
  );
  for (const check of relevantChecks) {
    if (check.status === 'fail') {
      hardBlockers.push({
        ruleId: 'HB-6',
        title: `Compliance gate failed: ${check.label}`,
        platform,
        observed: 'Failed',
        threshold: 'Required check must pass',
        linkedEntityIds: [check.id],
        remediationHint: check.details,
      });
    } else if (check.status === 'pending') {
      evidenceGaps.push({
        ruleId: 'EV-7',
        title: `Compliance check pending: ${check.label}`,
        platform,
        observed: 'Pending verification',
        required: 'Required check must be verified',
        remediationHint: check.details,
      });
    }
  }

  return { hardBlockers, evidenceGaps, warnings };
}
