import type { Platform, PlatformScope, QaSuiteKey } from './release';

export type Verdict = 'GO' | 'CONDITIONAL_GO' | 'HOLD' | 'NO_GO';

export type CategoryKey =
  | 'stability'
  | 'qaQuality'
  | 'defectPosture'
  | 'performance'
  | 'baselineDelta';

export type ScoreStatus = 'pass' | 'warn' | 'fail' | 'missing';

export interface CurvePoint {
  value: number;
  score: number;
}

export interface ScoringWeights {
  stability: number;
  qaQuality: number;
  defectPosture: number;
  performance: number;
  baselineDelta: number;
}

export interface RequiredComplianceCheck {
  id: string;
  label: string;
  platform: PlatformScope;
}

export interface ScoringThresholds {
  minSessionSampleForEvidence: number;
  crashFreeFloorPct: number;
  crashFreeWarnPct: number;
  crashFreeTargetPct: number;
  minRegressionCoveragePct: number;
  minSuiteCoverageForEvidencePct: number;
  gateSuites: QaSuiteKey[];
  requiredSuites: QaSuiteKey[];
  requiredComplianceChecks: RequiredComplianceCheck[];
  coldStartTargetMs: number;
  coldStartCeilingMs: number;
  coldStartMaxRegressionPct: number;
  jankTargetPct: number;
  jankWarnPct: number;
  peakMemoryTargetMb: number;
  binarySizeMaxGrowthPct: number;
  goMinScore: number;
  conditionalMinScore: number;
  p0Deduction: number;
  p1OpenDeduction: number;
  p1WorkaroundDeduction: number;
  p2RegressionDeduction: number;
}

export interface ScoringPolicy {
  id: string;
  name: string;
  version: string;
  isDemoDefaults: boolean;
  description: string;
  weights: ScoringWeights;
  thresholds: ScoringThresholds;
  curves: {
    crashFree: CurvePoint[];
    qaPassRate: CurvePoint[];
    coldStartMs: CurvePoint[];
    jankRatePct: CurvePoint[];
    peakMemoryMb: CurvePoint[];
  };
}

export interface BlockerFinding {
  ruleId: string;
  title: string;
  platform: PlatformScope;
  observed: string;
  threshold: string;
  linkedEntityIds: string[];
  remediationHint: string;
}

export interface EvidenceGap {
  ruleId: string;
  title: string;
  platform: PlatformScope;
  observed: string;
  required: string;
  remediationHint: string;
}

export interface WarningFinding {
  id: string;
  title: string;
  platform: PlatformScope;
  observed: string;
  target: string;
  linkedEntityIds: string[];
}

export interface CategoryScore {
  key: CategoryKey;
  label: string;
  weight: number;
  effectiveWeight: number;
  rawValue: string;
  subScore: number | null;
  weightedPoints: number;
  status: ScoreStatus;
  deltaLabel?: string;
  rationale: string;
}

export interface ReadinessEvaluation {
  releaseId: string;
  baselineId: string | null;
  scope: PlatformScope;
  verdict: Verdict;
  verdictReason: string;
  compositeScore: number;
  availableWeightPct: number;
  hasSufficientEvidence: boolean;
  platformEvaluations?: Record<Platform, ReadinessEvaluation>;
  hardBlockers: BlockerFinding[];
  evidenceGaps: EvidenceGap[];
  warnings: WarningFinding[];
  breakdown: CategoryScore[];
  narrativeSummary: string;
  recommendedRollout: string;
  policyVersion: string;
}
