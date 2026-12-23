import type { ReleaseSnapshot } from '../../types/release';

/** True for a real calendar day written as YYYY-MM-DD, so 2026-02-31 is rejected. */
export function isValidReleaseDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  // Some engines roll impossible days over to the next month, so compare the round trip.
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/**
 * The only baseline rule: a different, already released version with a valid date that is not
 * newer than the release. Used by the scoring engine, the baseline selector and App.
 */
export function isEligibleBaseline(release: ReleaseSnapshot, baseline: ReleaseSnapshot): boolean {
  return (
    baseline.id !== release.id &&
    baseline.status === 'released' &&
    isValidReleaseDate(baseline.releaseDate) &&
    isValidReleaseDate(release.releaseDate) &&
    baseline.releaseDate <= release.releaseDate
  );
}
