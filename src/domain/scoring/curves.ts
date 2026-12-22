import type { CurvePoint } from '../../types/scoring';

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Piecewise linear interpolation across ordered CurvePoints (ascending by .value).
 * Supports both ascending curves (higher value = higher score) and descending curves
 * (higher value = lower score, e.g., latency or jank).
 */
export function interpolateCurve(value: number, points: CurvePoint[]): number {
  if (points.length === 0 || !Number.isFinite(value)) return 0;
  if (points.length === 1) return clamp(points[0]!.score, 0, 100);

  const sorted = [...points].sort((a, b) => a.value - b.value);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;

  if (value <= first.value) return clamp(first.score, 0, 100);
  if (value >= last.value) return clamp(last.score, 0, 100);

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const start = sorted[i]!;
    const end = sorted[i + 1]!;
    if (value >= start.value && value <= end.value) {
      const span = end.value - start.value;
      if (span === 0) return clamp(end.score, 0, 100);
      const ratio = (value - start.value) / span;
      return clamp(start.score + ratio * (end.score - start.score), 0, 100);
    }
  }

  return clamp(last.score, 0, 100);
}

export function safePctChange(current: number | null, baseline: number | null): number | null {
  if (current === null || baseline === null) return null;
  if (!Number.isFinite(current) || !Number.isFinite(baseline) || baseline === 0) return null;
  return ((current - baseline) / baseline) * 100;
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
