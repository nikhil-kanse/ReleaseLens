export type Platform = 'android' | 'ios';
export type PlatformScope = 'all' | Platform;

export type Severity = 'P0' | 'P1' | 'P2';
export type BugStatus = 'open' | 'workaround' | 'resolved' | 'deferred';

export type QaSuiteKey =
  | 'smoke'
  | 'criticalFlows'
  | 'regression'
  | 'upgradeMigration'
  | 'accessibility';

export interface QaSuiteResult {
  key: QaSuiteKey;
  label: string;
  mandatory: boolean;
  isGateSuite: boolean;
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  skipped: number;
  blockerFailures: number;
}

export interface PerformanceMetrics {
  coldStartP95Ms: number | null;
  coldStartP50Ms: number | null;
  jankRatePct: number | null;
  peakMemoryMb: number | null;
  binarySizeMb: number | null;
}

export interface ComplianceCheck {
  id: string;
  label: string;
  platform: PlatformScope;
  status: 'pass' | 'fail' | 'pending';
  required: boolean;
  details: string;
}

export interface TrendPoint {
  build: string;
  date: string;
  crashFreeSessionsPct: number | null;
  coldStartP95Ms: number | null;
  jankRatePct: number | null;
  peakMemoryMb: number | null;
}

export interface PlatformSnapshot {
  platform: Platform;
  buildNumber: string;
  sessions: number | null;
  crashFreeSessionsPct: number | null;
  crashFreeUsersPct: number | null;
  qaSuites: QaSuiteResult[];
  perf: PerformanceMetrics;
  trendHistory: TrendPoint[];
}

export interface BugItem {
  id: string;
  title: string;
  severity: Severity;
  status: BugStatus;
  platforms: Platform[];
  owner: string;
  area: string;
  ageDays: number;
  isRegression: boolean;
  isReleaseBlocker: boolean;
  affectedVersion: string;
  introducedIn?: string;
  fixedIn?: string;
  summary: string;
  reproSteps: string[];
  workaroundNote?: string;
}

/** Unreadable input found during normalization. Reported as an evidence gap under `ruleId`. */
export interface DataIssue {
  ruleId: 'EV-3' | 'EV-6' | 'EV-7' | 'EV-8' | 'EV-9';
  platform: PlatformScope;
  title: string;
  observed: string;
}

export interface ReleaseSnapshot {
  id: string;
  version: string;
  label: string;
  status: 'candidate' | 'released';
  releaseDate: string;
  branch: string;
  commitSha: string;
  notes: string;
  platforms: Record<Platform, PlatformSnapshot>;
  bugs: BugItem[];
  complianceChecks: ComplianceCheck[];
  resolvedBugIdsSincePrior?: string[];
  /** Set by normalizeRelease, never by a data provider. */
  dataIssues?: DataIssue[];
}

/**
 * Immutable simulation overlay. Original ReleaseSnapshot objects are never mutated.
 */
export interface SimulationState {
  bugStatusOverrides: Record<string, BugStatus>;
  complianceOverrides: Record<string, 'pass' | 'fail' | 'pending'>;
  crashFreeOverrides: Partial<Record<Platform, number>>;
}
