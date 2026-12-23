import type { PlatformSnapshot, QaSuiteResult, ReleaseSnapshot } from '../../types/release';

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

function normalizeSnapshot(snapshot: PlatformSnapshot): PlatformSnapshot {
  return {
    ...snapshot,
    sessions: metric(snapshot.sessions),
    crashFreeSessionsPct: metric(snapshot.crashFreeSessionsPct, 0, 100),
    crashFreeUsersPct: metric(snapshot.crashFreeUsersPct, 0, 100),
    qaSuites: snapshot.qaSuites ?? [],
    perf: {
      coldStartP95Ms: positiveMetric(snapshot.perf?.coldStartP95Ms),
      coldStartP50Ms: positiveMetric(snapshot.perf?.coldStartP50Ms),
      jankRatePct: metric(snapshot.perf?.jankRatePct, 0, 100),
      peakMemoryMb: positiveMetric(snapshot.perf?.peakMemoryMb),
      binarySizeMb: positiveMetric(snapshot.perf?.binarySizeMb),
    },
    trendHistory: (snapshot.trendHistory ?? []).map((point) => ({
      ...point,
      crashFreeSessionsPct: metric(point.crashFreeSessionsPct, 0, 100),
      coldStartP95Ms: positiveMetric(point.coldStartP95Ms),
      jankRatePct: metric(point.jankRatePct, 0, 100),
      peakMemoryMb: positiveMetric(point.peakMemoryMb),
    })),
  };
}

/**
 * Turns malformed telemetry (undefined, NaN, wrong type, impossible values) into null, so the
 * evidence rules report it as missing. A bug with no platform recorded applies to both, so it can
 * never go unseen. Returns a new object; the input is never mutated.
 */
export function normalizeRelease(release: ReleaseSnapshot): ReleaseSnapshot {
  return {
    ...release,
    bugs: (release.bugs ?? []).map((bug) =>
      bug.platforms?.length ? bug : { ...bug, platforms: ['android', 'ios'] },
    ),
    complianceChecks: release.complianceChecks ?? [],
    platforms: {
      android: normalizeSnapshot(release.platforms.android),
      ios: normalizeSnapshot(release.platforms.ios),
    },
  };
}
