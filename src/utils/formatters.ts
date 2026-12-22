import type { Verdict } from '../types/scoring';

export function formatPct(value: number | null, decimals = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

export function formatMs(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${Math.round(value).toLocaleString()} ms`;
}

export function formatMb(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(1)} MB`;
}

export function formatCount(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString();
}

export function formatSignedDelta(
  value: number | null,
  decimals = 2,
  suffix = '',
): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}${suffix}`;
}

export function verdictDisplayLabel(verdict: Verdict): string {
  switch (verdict) {
    case 'GO':
      return 'GO';
    case 'CONDITIONAL_GO':
      return 'CONDITIONAL GO';
    case 'HOLD':
      return 'HOLD';
    case 'NO_GO':
      return 'NO-GO';
  }
}

export function platformDisplayLabel(platform: 'all' | 'android' | 'ios'): string {
  switch (platform) {
    case 'all':
      return 'All Platforms';
    case 'android':
      return 'Android';
    case 'ios':
      return 'iOS';
  }
}
