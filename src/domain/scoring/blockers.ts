import type {
  BugItem,
  ComplianceCheck,
  DataIssue,
  Platform,
  PlatformScope,
  PlatformSnapshot,
  QaSuiteKey,
  QaSuiteResult,
} from '../../types/release';
import type { BlockerFinding, EvidenceGap, ScoringPolicy, WarningFinding } from '../../types/scoring';
import { safePctChange } from './curves';
import { hasValidSuiteCounts } from './normalizeRelease';

export const SUITE_LABELS: Record<QaSuiteKey, string> = {
  smoke: 'Smoke',
  criticalFlows: 'Critical Flows',
  regression: 'Regression',
  upgradeMigration: 'Upgrade / Migration',
  accessibility: 'Accessibility',
};

/** Tests that produced a result. Blocked tests never ran, so they are not coverage. */
export function getExecutedCount(suite: QaSuiteResult): number {
  return suite.passed + suite.failed;
}

/** Pass-rate denominator: blocked tests still count against the pass rate. */
export function getAttemptedCount(suite: QaSuiteResult): number {
  return getExecutedCount(suite) + suite.blocked;
}

export function getSuiteCoveragePct(suite: QaSuiteResult): number | null {
  if (suite.total <= 0) return null;
  const executed = getExecutedCount(suite);
  return (executed / suite.total) * 100;
}

export function getSuitePassRatePct(suite: QaSuiteResult): number | null {
  const attempted = getAttemptedCount(suite);
  if (!(attempted > 0) || !Number.isFinite(suite.passed)) return null;
  return (suite.passed / attempted) * 100;
}

/** Deferring removes a bug from the active set, except for a P0: v1 has no waivers. */
export function isBugActive(bug: BugItem): boolean {
  if (bug.status === 'resolved') return false;
  return bug.status !== 'deferred' || bug.severity === 'P0';
}

export function evaluatePlatformBlockersAndEvidence(
  platform: Platform,
  snapshot: PlatformSnapshot,
  baseline: PlatformSnapshot | null,
  bugs: BugItem[],
  complianceChecks: ComplianceCheck[],
  policy: ScoringPolicy,
  baselineRequired: boolean,
  dataIssues: DataIssue[] = [],
): {
  hardBlockers: BlockerFinding[];
  evidenceGaps: EvidenceGap[];
  warnings: WarningFinding[];
} {
  const { thresholds } = policy;
  const hardBlockers: BlockerFinding[] = [];
  const evidenceGaps: EvidenceGap[] = [];
  const warnings: WarningFinding[] = [];

  // EV-3, EV-6, EV-7, EV-8 & EV-9: Input that normalization could not read
  for (const issue of dataIssues) {
    if (issue.platform !== 'all' && issue.platform !== platform) continue;
    evidenceGaps.push({
      ruleId: issue.ruleId,
      title: issue.title,
      platform,
      observed: issue.observed,
      required: 'Complete, readable release data',
      remediationHint: 'Re-export the release data and re-evaluate.',
    });
  }

  // EV-9: Malformed defect metadata (unknown severity, status, platform, or flag) must never silently pass
  const validSeverities = new Set(['P0', 'P1', 'P2']);
  const validPlatforms = new Set(['android', 'ios']);
  const validStatuses = new Set(['open', 'workaround', 'resolved', 'deferred']);
  for (const bug of bugs) {
    const hasBadSeverity = !validSeverities.has(bug.severity);
    const hasBadPlatform = bug.platforms.some((p) => !validPlatforms.has(p));
    const hasBadStatus = !validStatuses.has(bug.status);
    const hasBadFlag = typeof bug.isReleaseBlocker !== 'boolean';
    if (hasBadSeverity || hasBadPlatform || hasBadStatus || hasBadFlag) {
      evidenceGaps.push({
        ruleId: 'EV-9',
        title: `Malformed defect metadata (${bug.id})`,
        platform,
        observed: [
          hasBadSeverity ? `severity=${String(bug.severity)}` : '',
          hasBadStatus ? `status=${String(bug.status)}` : '',
          hasBadPlatform ? `platforms=${bug.platforms.join(',')}` : '',
          hasBadFlag ? `isReleaseBlocker=${String(bug.isReleaseBlocker)}` : '',
        ]
          .filter(Boolean)
          .join(', '),
        required: 'Valid severity (P0/P1/P2), status, platform (android/ios), and release-blocker flag',
        remediationHint: 'Fix malformed defect fields before authorizing release.',
      });
    }
  }

  // Known unresolved P0 or explicit release blocker on an unknown platform still blocks overall
  const unknownPlatformBlockers = bugs.filter(
    (b) =>
      b.platforms.some((p) => !validPlatforms.has(p)) &&
      (b.severity === 'P0' || b.isReleaseBlocker) &&
      b.status !== 'resolved',
  );
  if (unknownPlatformBlockers.length > 0) {
    hardBlockers.push({
      ruleId: 'HB-1',
      title: `Unresolved blocker on unknown platform`,
      platform: 'all',
      observed: `${unknownPlatformBlockers.map((b) => b.id).join(', ')}`,
      threshold: '0 unresolved P0 or release-blocker bugs',
      linkedEntityIds: unknownPlatformBlockers.map((b) => b.id),
      remediationHint: 'Resolve blocker and assign valid target platform.',
    });
  }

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
      observed: `${unresolvedP0s.length} unresolved P0 (${unresolvedP0s.map((b) => b.id).join(', ')})`,
      threshold: '0 unresolved P0 bugs',
      linkedEntityIds: unresolvedP0s.map((b) => b.id),
      remediationHint: 'Verify the fix on a new RC build. Deferring a P0 does not clear this gate.',
    });
  }

  // HB-1: Any other unresolved defect explicitly flagged as a release blocker
  const flaggedBlockers = platformBugs.filter(
    (b) => b.isReleaseBlocker && b.severity !== 'P0' && b.status !== 'resolved',
  );
  if (flaggedBlockers.length > 0) {
    hardBlockers.push({
      ruleId: 'HB-1',
      title: `Unresolved release-blocker defect${flaggedBlockers.length > 1 ? 's' : ''}`,
      platform,
      observed: flaggedBlockers.map((b) => `${b.id} (${b.severity}, ${b.status})`).join(', '),
      threshold: '0 unresolved bugs flagged as release blockers',
      linkedEntityIds: flaggedBlockers.map((b) => b.id),
      remediationHint: 'Verify fix on a new RC build, or remove the flag if it was set in error.',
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

  // EV-3: Required QA suites that were never reported
  const missingSuites = thresholds.requiredSuites.filter(
    (key) => !snapshot.qaSuites.some((s) => s.key === key),
  );
  if (missingSuites.length > 0) {
    evidenceGaps.push({
      ruleId: 'EV-3',
      title: 'Required QA suite results missing',
      platform,
      observed: `Missing: ${missingSuites.map((key) => SUITE_LABELS[key]).join(', ')}`,
      required: `Results for ${thresholds.requiredSuites.map((key) => SUITE_LABELS[key]).join(', ')}`,
      remediationHint: 'Attach QA test execution report before sign-off.',
    });
  }

  // HB-3, HB-4, EV-3, EV-4 & EV-5: Reported QA suites
  for (const suite of snapshot.qaSuites) {
    const isGate = thresholds.gateSuites.includes(suite.key) || suite.isGateSuite;
    const isRequired = isGate || suite.mandatory || thresholds.requiredSuites.includes(suite.key);

    if (suite.blockerFailures > 0 || (isGate && (suite.failed > 0 || suite.blocked > 0))) {
      const passRate = getSuitePassRatePct(suite);
      hardBlockers.push({
        ruleId: 'HB-3',
        title: `${isGate ? 'Gate QA suite failed' : 'Blocker-tagged QA failure'}: ${suite.label}`,
        platform,
        observed: `${passRate !== null ? `${passRate.toFixed(1)}% pass` : 'Pass rate unknown'} (${suite.failed} failed, ${suite.blockerFailures} blocker)`,
        threshold: isGate ? '100% pass, 0 blocker failures' : '0 blocker failures',
        linkedEntityIds: [suite.key],
        remediationHint: `Triage failing ${suite.label} cases and rerun after fix.`,
      });
    }

    if (!hasValidSuiteCounts(suite)) {
      evidenceGaps.push({
        ruleId: 'EV-3',
        title: `Malformed QA suite results: ${suite.label}`,
        platform,
        observed: 'Test counts are missing, invalid or inconsistent',
        required: 'Whole, non-negative counts that do not exceed the suite total',
        remediationHint: `Re-export the ${suite.label} execution report.`,
      });
      continue;
    }
    if (!isRequired) continue;

    const executed = getExecutedCount(suite);
    const coverage = getSuiteCoveragePct(suite);
    const requiredCoverage = isGate
      ? '100% pass & executed'
      : `>= ${suite.key === 'regression' ? thresholds.minRegressionCoveragePct : thresholds.minSuiteCoverageForEvidencePct}% executed`;

    if (coverage === null || executed === 0) {
      evidenceGaps.push({
        ruleId: 'EV-4',
        title: `Mandatory QA suite unexecuted: ${suite.label}`,
        platform,
        observed: '0 tests executed',
        required: requiredCoverage,
        remediationHint: `Execute ${suite.label} suite and re-evaluate release readiness.`,
      });
    } else if (coverage < (isGate ? 100 : thresholds.minSuiteCoverageForEvidencePct)) {
      evidenceGaps.push({
        ruleId: 'EV-5',
        title: `Insufficient ${suite.label} QA coverage`,
        platform,
        observed: `${coverage.toFixed(1)}% executed (${executed}/${suite.total})`,
        required: requiredCoverage,
        remediationHint: `Complete remaining ${suite.label} test cases.`,
      });
    } else if (suite.key === 'regression' && coverage < thresholds.minRegressionCoveragePct) {
      hardBlockers.push({
        ruleId: 'HB-4',
        title: 'Regression coverage below release gate',
        platform,
        observed: `${coverage.toFixed(1)}% executed (${executed}/${suite.total})`,
        threshold: `>= ${thresholds.minRegressionCoveragePct}% executed`,
        linkedEntityIds: [suite.key],
        remediationHint: 'Finish the pending and blocked regression tests.',
      });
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

  // EV-8: The HB-5 regression gates need a baseline that carries both gated metrics
  if (baselineRequired) {
    const missingBaselineFields: string[] = [];
    if (baseline && baseline.perf.coldStartP95Ms === null) missingBaselineFields.push('Cold Start p95');
    if (baseline && baseline.perf.binarySizeMb === null) missingBaselineFields.push('Binary Size');
    if (!baseline || missingBaselineFields.length > 0) {
      evidenceGaps.push({
        ruleId: 'EV-8',
        title: baseline ? 'Incomplete baseline telemetry' : 'No baseline release to compare against',
        platform,
        observed: baseline ? `Missing: ${missingBaselineFields.join(', ')}` : 'No usable baseline',
        required: 'A different, already released version that is not newer, with Cold Start p95 and Binary Size metrics',
        remediationHint: 'Select a released baseline with complete performance telemetry.',
      });
    }
  }

  // HB-6 & EV-7: Required compliance checks
  const appliesHere = (c: { platform: PlatformScope }) =>
    c.platform === 'all' || c.platform === platform;
  for (const check of complianceChecks) {
    if (['android', 'ios', 'all'].includes(check.platform)) continue;
    evidenceGaps.push({
      ruleId: 'EV-7',
      title: `Compliance check on an unknown platform: ${check.label}`,
      platform,
      observed: `platform=${String(check.platform)}`,
      required: 'Valid platform (android/ios/all)',
      remediationHint: 'Correct the platform of this compliance record.',
    });
  }
  const requiredChecks = thresholds.requiredComplianceChecks.filter(appliesHere);
  const platformChecks = complianceChecks.filter(appliesHere);

  for (const required of requiredChecks) {
    if (platformChecks.some((c) => c.id === required.id)) continue;
    evidenceGaps.push({
      ruleId: 'EV-7',
      title: `Compliance record missing: ${required.label}`,
      platform,
      observed: 'No record reported',
      required: 'Required check must be verified',
      remediationHint: `Run ${required.label} and attach the result.`,
    });
  }

  const relevantChecks = platformChecks.filter(
    (c) => c.required || requiredChecks.some((r) => r.id === c.id),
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
    } else if (check.status !== 'pass') {
      evidenceGaps.push({
        ruleId: 'EV-7',
        title: `Compliance check ${check.status === 'pending' ? 'pending' : 'status invalid'}: ${check.label}`,
        platform,
        observed: 'Pending verification',
        required: 'Required check must be verified',
        remediationHint: check.details,
      });
    }
  }

  return { hardBlockers, evidenceGaps, warnings };
}
