import type {
  BugItem,
  ComplianceCheck,
  DataIssue,
  Platform,
  PlatformSnapshot,
  PlatformScope,
  QaSuiteResult,
  ReleaseSnapshot,
  Severity,
  TrendPoint,
} from '../../types/release';
import { isValidReleaseDate } from './baseline';

/** Returns null (missing evidence) unless value is a finite number within [min, max]. */
function metric(value: unknown, min = 0, max = Infinity): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

/** For measurements where zero is as impossible as a negative value. */
function positiveMetric(value: unknown): number | null {
  return metric(value, Number.MIN_VALUE);
}

/** Text that is always safe to render and search. */
function text(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  return value === undefined || value === null ? fallback : String(value);
}

/** Unknown enum values are kept, so the rules can report them, but only as plain text. */
function plain<T>(value: T): T {
  return typeof value === 'object' && value !== null ? (String(value) as T) : value;
}

function isRecord(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Splits a list into usable records and the number of entries that cannot be read. */
function readRecords<T>(list: unknown): { records: T[]; unreadable: number } {
  const entries: unknown[] = Array.isArray(list) ? list : [];
  const records = entries.filter(isRecord) as T[];
  return { records, unreadable: entries.length - records.length };
}

const unreadableText = (count: number) => `${count} unreadable entr${count === 1 ? 'y' : 'ies'}`;

/** QA counts must be whole, non-negative and no larger than the suite itself. */
export function hasValidSuiteCounts(suite: QaSuiteResult): boolean {
  const { total, passed, failed, blocked, skipped, blockerFailures } = suite;
  return (
    [total, passed, failed, blocked, skipped, blockerFailures].every(
      (n) => Number.isInteger(n) && n >= 0,
    ) && passed + failed + blocked + skipped <= total
  );
}

function emptyPlatformSnapshot(platform: Platform): PlatformSnapshot {
  return {
    platform,
    buildNumber: 'missing',
    sessions: null,
    crashFreeSessionsPct: null,
    crashFreeUsersPct: null,
    qaSuites: [],
    perf: {
      coldStartP95Ms: null,
      coldStartP50Ms: null,
      jankRatePct: null,
      peakMemoryMb: null,
      binarySizeMb: null,
    },
    trendHistory: [],
  };
}

/** A trend point needs a build. A metric may be absent, but a value that is present must be usable. */
function isValidTrendPoint(point: TrendPoint): boolean {
  const isAbsentOr = (value: unknown, normalized: number | null) =>
    value === undefined || value === null || normalized !== null;
  return (
    typeof point.build === 'string' &&
    isAbsentOr(point.crashFreeSessionsPct, metric(point.crashFreeSessionsPct, 0, 100)) &&
    isAbsentOr(point.coldStartP95Ms, positiveMetric(point.coldStartP95Ms)) &&
    isAbsentOr(point.jankRatePct, metric(point.jankRatePct, 0, 100)) &&
    isAbsentOr(point.peakMemoryMb, positiveMetric(point.peakMemoryMb))
  );
}

function normalizeSnapshot(
  snapshot: PlatformSnapshot | undefined | null,
  platform: Platform,
  issues: DataIssue[],
): PlatformSnapshot {
  if (!snapshot || typeof snapshot !== 'object') {
    return emptyPlatformSnapshot(platform);
  }

  const suites = readRecords<QaSuiteResult>(snapshot.qaSuites);
  const badSuites =
    suites.unreadable + suites.records.filter((suite) => typeof suite.key !== 'string').length;
  if (badSuites > 0) {
    issues.push({
      ruleId: 'EV-3',
      platform,
      title: 'Unreadable QA suite results',
      observed: unreadableText(badSuites),
    });
  }

  const trend = readRecords<TrendPoint>(snapshot.trendHistory);
  const badTrendPoints =
    trend.unreadable + trend.records.filter((point) => !isValidTrendPoint(point)).length;
  if (!Array.isArray(snapshot.trendHistory) || badTrendPoints > 0) {
    issues.push({
      ruleId: 'EV-6',
      platform,
      title: 'Unreadable performance trend data',
      observed: badTrendPoints > 0 ? unreadableText(badTrendPoints) : 'No trend list reported',
    });
  }

  return {
    ...snapshot,
    platform,
    sessions: metric(snapshot.sessions),
    crashFreeSessionsPct: metric(snapshot.crashFreeSessionsPct, 0, 100),
    crashFreeUsersPct: metric(snapshot.crashFreeUsersPct, 0, 100),
    qaSuites: suites.records.map((suite) => ({
      ...suite,
      key: text(suite.key, 'unknown') as QaSuiteResult['key'],
      label: text(suite.label, text(suite.key, 'Unknown suite')),
      total: plain(suite.total),
    })),
    perf: {
      coldStartP95Ms: positiveMetric(snapshot.perf?.coldStartP95Ms),
      coldStartP50Ms: positiveMetric(snapshot.perf?.coldStartP50Ms),
      jankRatePct: metric(snapshot.perf?.jankRatePct, 0, 100),
      peakMemoryMb: positiveMetric(snapshot.perf?.peakMemoryMb),
      binarySizeMb: positiveMetric(snapshot.perf?.binarySizeMb),
    },
    trendHistory: trend.records.map((point) => ({
      ...point,
      build: text(point.build, 'Unknown build'),
      date: text(point.date),
      crashFreeSessionsPct: metric(point.crashFreeSessionsPct, 0, 100),
      coldStartP95Ms: positiveMetric(point.coldStartP95Ms),
      jankRatePct: metric(point.jankRatePct, 0, 100),
      peakMemoryMb: positiveMetric(point.peakMemoryMb),
    })),
  };
}

/** Recognizes case variants of a platform name; anything else is returned unchanged. */
function normalizePlatform<T>(value: T): T | PlatformScope {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return lower === 'android' || lower === 'ios' || lower === 'all' ? lower : value;
}

function normalizeBug(bug: BugItem, index: number): BugItem {
  const rawSev = typeof bug.severity === 'string' ? bug.severity.trim().toUpperCase() : '';
  const severity: Severity =
    rawSev === 'P0' || rawSev === 'P1' || rawSev === 'P2' ? rawSev : plain(bug.severity);

  const rawStatus = typeof bug.status === 'string' ? bug.status.trim().toLowerCase() : '';
  const status =
    rawStatus === 'open' ||
    rawStatus === 'workaround' ||
    rawStatus === 'resolved' ||
    rawStatus === 'deferred'
      ? rawStatus
      : plain(bug.status);

  const rawPlatforms = Array.isArray(bug.platforms) ? bug.platforms.filter(Boolean) : [];
  const platforms: Platform[] =
    rawPlatforms.length === 0
      ? ['android', 'ios']
      : Array.from(new Set(rawPlatforms.map((p) => plain(normalizePlatform(p)) as Platform)));

  return {
    ...bug,
    id: text(bug.id, `Unknown-${index + 1}`),
    title: text(bug.title, 'Untitled defect'),
    owner: text(bug.owner, 'Unknown'),
    area: text(bug.area, 'Unknown'),
    summary: text(bug.summary),
    ageDays: plain(bug.ageDays),
    affectedVersion: plain(bug.affectedVersion),
    introducedIn: plain(bug.introducedIn),
    fixedIn: plain(bug.fixedIn),
    workaroundNote: plain(bug.workaroundNote),
    reproSteps: (Array.isArray(bug.reproSteps) ? bug.reproSteps : []).map((step) => text(step)),
    severity,
    status,
    platforms,
  };
}

function normalizeCheck(check: ComplianceCheck, index: number): ComplianceCheck {
  return {
    ...check,
    id: text(check.id, `Unknown-${index + 1}`),
    label: text(check.label, 'Unnamed check'),
    details: text(check.details),
    platform: plain(normalizePlatform(check.platform)),
    status: plain(check.status),
    // Only an explicit false makes a check optional
    required: check.required !== false,
  };
}

/**
 * Turns malformed telemetry (undefined, NaN, wrong type, impossible values, missing platform
 * records) into null/empty snapshots so evidence rules report HOLD instead of crashing.
 * Normalizes recognized platform/severity/status case variants while preserving unknown values so
 * blockers.ts can flag them as evidence gaps. Entries that cannot be read at all are removed and
 * recorded in `dataIssues`, which survives repeated normalization, so they still give HOLD.
 */
export function normalizeRelease(release: ReleaseSnapshot): ReleaseSnapshot {
  const issues: DataIssue[] = [];

  const bugs = readRecords<BugItem>(release.bugs);
  if (!Array.isArray(release.bugs) || bugs.unreadable > 0) {
    issues.push({
      ruleId: 'EV-9',
      platform: 'all',
      title: 'Unreadable defect data',
      observed: bugs.unreadable > 0 ? unreadableText(bugs.unreadable) : 'No bug list reported',
    });
  }

  const checks = readRecords<ComplianceCheck>(release.complianceChecks);
  if (checks.unreadable > 0) {
    issues.push({
      ruleId: 'EV-7',
      platform: 'all',
      title: 'Unreadable compliance records',
      observed: unreadableText(checks.unreadable),
    });
  }

  if (!isValidReleaseDate(release.releaseDate)) {
    issues.push({
      ruleId: 'EV-8',
      platform: 'all',
      title: 'Invalid release date',
      observed: text(release.releaseDate) || 'No date reported',
    });
  }

  const platforms = {
    android: normalizeSnapshot(release.platforms?.android, 'android', issues),
    ios: normalizeSnapshot(release.platforms?.ios, 'ios', issues),
  };

  // Already-normalized data reports the same date issue again, so keep one of each.
  const known = release.dataIssues ?? [];
  const isKnown = (issue: DataIssue) =>
    known.some((k) => k.title === issue.title && k.platform === issue.platform);

  return {
    ...release,
    releaseDate: text(release.releaseDate),
    bugs: bugs.records.map(normalizeBug),
    complianceChecks: checks.records.map(normalizeCheck),
    platforms,
    dataIssues: [...known, ...issues.filter((issue) => !isKnown(issue))],
  };
}
