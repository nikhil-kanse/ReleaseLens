import type { ScoringPolicy, ScoringWeights } from '../../types/scoring';

/**
 * DEMO DEFAULT SCORING POLICY
 * Explicitly separated from UI components and fully configurable at runtime.
 * Adjust these thresholds to match your engineering organization's SLA targets.
 */
export const DEMO_DEFAULT_POLICY: ScoringPolicy = {
  id: 'demo-default-v1',
  name: 'Mobile Release Gate (Demo Defaults)',
  version: '1.0-demo',
  isDemoDefaults: true,
  description:
    'Demo baseline policy prioritizing crash-free stability and non-negotiable P0/QA gates. Missing or insufficient telemetry triggers HOLD rather than assuming pass.',
  weights: {
    stability: 30,
    qaQuality: 25,
    defectPosture: 20,
    performance: 15,
    baselineDelta: 10,
  },
  thresholds: {
    minSessionSampleForEvidence: 10_000,
    crashFreeFloorPct: 99.0,
    crashFreeWarnPct: 99.5,
    crashFreeTargetPct: 99.85,
    minRegressionCoveragePct: 95,
    minSuiteCoverageForEvidencePct: 80,
    gateSuites: ['smoke', 'criticalFlows'],
    requiredSuites: ['smoke', 'criticalFlows', 'regression', 'upgradeMigration'],
    requiredComplianceChecks: [
      { id: 'CMP-1', label: 'Android Target SDK & Play Policy', platform: 'android' },
      { id: 'CMP-2', label: 'iOS Privacy Manifest & Entitlements', platform: 'ios' },
      { id: 'CMP-3', label: 'Dependency Vulnerability Scan', platform: 'all' },
    ],
    coldStartTargetMs: 1_800,
    coldStartCeilingMs: 3_000,
    coldStartMaxRegressionPct: 25,
    jankTargetPct: 1.8,
    jankWarnPct: 2.5,
    peakMemoryTargetMb: 420,
    binarySizeMaxGrowthPct: 15,
    goMinScore: 85,
    conditionalMinScore: 70,
    p0Deduction: 50,
    p1OpenDeduction: 15,
    p1WorkaroundDeduction: 8,
    p2RegressionDeduction: 3,
  },
  curves: {
    crashFree: [
      { value: 98.0, score: 0 },
      { value: 99.0, score: 40 },
      { value: 99.5, score: 75 },
      { value: 99.85, score: 100 },
    ],
    qaPassRate: [
      { value: 85.0, score: 0 },
      { value: 90.0, score: 40 },
      { value: 95.0, score: 75 },
      { value: 100.0, score: 100 },
    ],
    coldStartMs: [
      { value: 1_400, score: 100 },
      { value: 1_800, score: 88 },
      { value: 2_400, score: 55 },
      { value: 3_000, score: 20 },
      { value: 3_800, score: 0 },
    ],
    jankRatePct: [
      { value: 0.8, score: 100 },
      { value: 1.8, score: 85 },
      { value: 2.5, score: 60 },
      { value: 4.0, score: 20 },
      { value: 6.0, score: 0 },
    ],
    peakMemoryMb: [
      { value: 320, score: 100 },
      { value: 420, score: 82 },
      { value: 520, score: 50 },
      { value: 650, score: 10 },
    ],
  },
};

export function totalWeight(weights: ScoringWeights): number {
  return (
    weights.stability +
    weights.qaQuality +
    weights.defectPosture +
    weights.performance +
    weights.baselineDelta
  );
}

export function clonePolicy(policy: ScoringPolicy): ScoringPolicy {
  return {
    ...policy,
    weights: { ...policy.weights },
    thresholds: {
      ...policy.thresholds,
      gateSuites: [...policy.thresholds.gateSuites],
      requiredSuites: [...policy.thresholds.requiredSuites],
      requiredComplianceChecks: policy.thresholds.requiredComplianceChecks.map((c) => ({ ...c })),
    },
    curves: {
      crashFree: policy.curves.crashFree.map((p) => ({ ...p })),
      qaPassRate: policy.curves.qaPassRate.map((p) => ({ ...p })),
      coldStartMs: policy.curves.coldStartMs.map((p) => ({ ...p })),
      jankRatePct: policy.curves.jankRatePct.map((p) => ({ ...p })),
      peakMemoryMb: policy.curves.peakMemoryMb.map((p) => ({ ...p })),
    },
  };
}
