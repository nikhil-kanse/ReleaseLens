import type {
  BugItem,
  Platform,
  PlatformSnapshot,
  QaSuiteResult,
  ReleaseSnapshot,
  Severity,
} from '../../types/release';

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

function normalizeSnapshot(
  snapshot: PlatformSnapshot | undefined | null,
  platform: Platform,
): PlatformSnapshot {
  if (!snapshot || typeof snapshot !== 'object') {
    return emptyPlatformSnapshot(platform);
  }
  return {
    ...snapshot,
    platform,
    sessions: metric(snapshot.sessions),
    crashFreeSessionsPct: metric(snapshot.crashFreeSessionsPct, 0, 100),
    crashFreeUsersPct: metric(snapshot.crashFreeUsersPct, 0, 100),
    qaSuites: Array.isArray(snapshot.qaSuites) ? snapshot.qaSuites : [],
    perf: {
      coldStartP95Ms: positiveMetric(snapshot.perf?.coldStartP95Ms),
      coldStartP50Ms: positiveMetric(snapshot.perf?.coldStartP50Ms),
      jankRatePct: metric(snapshot.perf?.jankRatePct, 0, 100),
      peakMemoryMb: positiveMetric(snapshot.perf?.peakMemoryMb),
      binarySizeMb: positiveMetric(snapshot.perf?.binarySizeMb),
    },
    trendHistory: (Array.isArray(snapshot.trendHistory) ? snapshot.trendHistory : []).map(
      (point) => ({
        ...point,
        crashFreeSessionsPct: metric(point.crashFreeSessionsPct, 0, 100),
        coldStartP95Ms: positiveMetric(point.coldStartP95Ms),
        jankRatePct: metric(point.jankRatePct, 0, 100),
        peakMemoryMb: positiveMetric(point.peakMemoryMb),
      }),
    ),
  };
}

function normalizeBug(bug: BugItem | null | undefined): BugItem | null {
  if (!bug || typeof bug !== 'object') return null;

  const rawSev = typeof bug.severity === 'string' ? bug.severity.trim().toUpperCase() : '';
  const severity: Severity =
    rawSev === 'P0' || rawSev === 'P1' || rawSev === 'P2'
      ? rawSev
      : (bug.severity as Severity);

  const rawStatus = typeof bug.status === 'string' ? bug.status.trim().toLowerCase() : '';
  const status =
    rawStatus === 'open' ||
    rawStatus === 'workaround' ||
    rawStatus === 'resolved' ||
    rawStatus === 'deferred'
      ? rawStatus
      : (bug.status as BugItem['status']);

  const rawPlatforms = Array.isArray(bug.platforms) ? bug.platforms.filter(Boolean) : [];
  const platforms: Platform[] =
    rawPlatforms.length === 0
      ? ['android', 'ios']
      : Array.from(
          new Set(
            rawPlatforms.map((p) => {
              const lower = typeof p === 'string' ? p.trim().toLowerCase() : '';
              return lower === 'android' || lower === 'ios' ? (lower as Platform) : p;
            }),
          ),
        );

  return {
    ...bug,
    severity,
    status,
    platforms,
  };
}

/**
 * Turns malformed telemetry (undefined, NaN, wrong type, impossible values, missing platform
 * records) into null/empty snapshots so evidence rules report HOLD instead of crashing.
 * Normalizes recognized platform/severity/status case variants while preserving unknown values so
 * blockers.ts can flag them as evidence gaps. Filters null list entries safely.
 */
export function normalizeRelease(release: ReleaseSnapshot): ReleaseSnapshot {
  return {
    ...release,
    bugs: (Array.isArray(release.bugs) ? release.bugs : [])
      .map(normalizeBug)
      .filter((b): b is BugItem => b !== null),
    complianceChecks: (Array.isArray(release.complianceChecks) ? release.complianceChecks : []).filter(
      (c) => Boolean(c && typeof c === 'object'),
    ),
    platforms: {
      android: normalizeSnapshot(release.platforms?.android, 'android'),
      ios: normalizeSnapshot(release.platforms?.ios, 'ios'),
    },
  };
}
