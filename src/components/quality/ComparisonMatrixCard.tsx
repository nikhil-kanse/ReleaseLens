import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { PlatformScope, ReleaseSnapshot } from '../../types/release';
import { aggregateQaTotals } from '../../domain/scoring/scoreCategories';
import { safePctChange } from '../../domain/scoring/curves';
import { combinePlatformSnapshots } from '../../domain/scoring/evaluateRelease';
import { formatMb, formatMs, formatPct, formatSignedDelta } from '../../utils/formatters';
import { Card } from '../ui/primitives';

interface ComparisonMatrixCardProps {
  release: ReleaseSnapshot;
  baseline: ReleaseSnapshot | null;
  scope: PlatformScope;
}

interface MetricRow {
  label: string;
  baselineVal: string;
  currentVal: string;
  delta: string;
  favorable: boolean | null;
}

export function ComparisonMatrixCard({
  release,
  baseline,
  scope,
}: ComparisonMatrixCardProps) {
  const cur =
    scope === 'android'
      ? release.platforms.android
      : scope === 'ios'
        ? release.platforms.ios
        : combinePlatformSnapshots(release.platforms.android, release.platforms.ios);

  const base = baseline
    ? scope === 'android'
      ? baseline.platforms.android
      : scope === 'ios'
        ? baseline.platforms.ios
        : combinePlatformSnapshots(baseline.platforms.android, baseline.platforms.ios)
    : null;

  const curQa = aggregateQaTotals(cur.qaSuites);
  const baseQa = base ? aggregateQaTotals(base.qaSuites) : null;

  const cfDiff =
    cur.crashFreeSessionsPct !== null && base?.crashFreeSessionsPct !== null && base?.crashFreeSessionsPct !== undefined
      ? cur.crashFreeSessionsPct - base.crashFreeSessionsPct
      : null;

  const qaDiff =
    curQa.passRatePct !== null && baseQa?.passRatePct !== null && baseQa?.passRatePct !== undefined
      ? curQa.passRatePct - baseQa.passRatePct
      : null;

  const csDiff = safePctChange(cur.perf.coldStartP95Ms, base?.perf.coldStartP95Ms ?? null);
  const jankDiff =
    cur.perf.jankRatePct !== null && base?.perf.jankRatePct !== null && base?.perf.jankRatePct !== undefined
      ? cur.perf.jankRatePct - base.perf.jankRatePct
      : null;
  const memDiff = safePctChange(cur.perf.peakMemoryMb, base?.perf.peakMemoryMb ?? null);
  const sizeDiff = safePctChange(cur.perf.binarySizeMb, base?.perf.binarySizeMb ?? null);

  const rows: MetricRow[] = [
    {
      label: 'Crash-Free Sessions',
      baselineVal: formatPct(base?.crashFreeSessionsPct ?? null, 2),
      currentVal: formatPct(cur.crashFreeSessionsPct, 2),
      delta: cfDiff !== null ? formatSignedDelta(cfDiff, 2, ' pts') : '—',
      favorable: cfDiff === null ? null : Math.abs(cfDiff) < 0.01 ? null : cfDiff > 0,
    },
    {
      label: 'QA Pass Rate',
      baselineVal: formatPct(baseQa?.passRatePct ?? null, 1),
      currentVal: formatPct(curQa.passRatePct, 1),
      delta: qaDiff !== null ? formatSignedDelta(qaDiff, 1, ' pts') : '—',
      favorable: qaDiff === null ? null : Math.abs(qaDiff) < 0.1 ? null : qaDiff > 0,
    },
    {
      label: 'Cold Start p95',
      baselineVal: formatMs(base?.perf.coldStartP95Ms ?? null),
      currentVal: formatMs(cur.perf.coldStartP95Ms),
      delta: csDiff !== null ? formatSignedDelta(csDiff, 1, '%') : '—',
      favorable: csDiff === null ? null : Math.abs(csDiff) < 1 ? null : csDiff < 0,
    },
    {
      label: 'Jank / Frame Drops',
      baselineVal: formatPct(base?.perf.jankRatePct ?? null, 1),
      currentVal: formatPct(cur.perf.jankRatePct, 1),
      delta: jankDiff !== null ? formatSignedDelta(jankDiff, 1, ' pts') : '—',
      favorable: jankDiff === null ? null : Math.abs(jankDiff) < 0.05 ? null : jankDiff < 0,
    },
    {
      label: 'Peak Memory',
      baselineVal: base?.perf.peakMemoryMb !== null && base?.perf.peakMemoryMb !== undefined ? `${Math.round(base.perf.peakMemoryMb)} MB` : '—',
      currentVal: cur.perf.peakMemoryMb !== null ? `${Math.round(cur.perf.peakMemoryMb)} MB` : '—',
      delta: memDiff !== null ? formatSignedDelta(memDiff, 1, '%') : '—',
      favorable: memDiff === null ? null : Math.abs(memDiff) < 1 ? null : memDiff < 0,
    },
    {
      label: 'Binary Size',
      baselineVal: formatMb(base?.perf.binarySizeMb ?? null),
      currentVal: formatMb(cur.perf.binarySizeMb),
      delta: sizeDiff !== null ? formatSignedDelta(sizeDiff, 1, '%') : '—',
      favorable: sizeDiff === null ? null : Math.abs(sizeDiff) < 0.5 ? null : sizeDiff < 0,
    },
  ];

  return (
    <Card className="flex h-full flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Previous Release Comparison
        </h3>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          {baseline
            ? `${release.version} compared against baseline ${baseline.version}`
            : 'No baseline selected — pick a baseline release above to compare deltas'}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-default)] text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              <th className="pb-2.5 pr-3">Metric</th>
              <th className="pb-2.5 px-2 text-right font-mono">
                {baseline ? baseline.version : 'Baseline'}
              </th>
              <th className="pb-2.5 px-2 text-right font-mono">{release.version}</th>
              <th className="pb-2.5 pl-2 text-right">Delta</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]/70">
            {rows.map((r) => {
              const color =
                r.favorable === true
                  ? 'var(--status-go)'
                  : r.favorable === false
                    ? 'var(--status-nogo)'
                    : 'var(--text-muted)';
              const Icon =
                r.favorable === true
                  ? ArrowUpRight
                  : r.favorable === false
                    ? ArrowDownRight
                    : Minus;
              return (
                <tr key={r.label} className="transition hover:bg-[var(--bg-hover)]/40">
                  <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{r.label}</td>
                  <td className="font-mono-tabular py-2.5 px-2 text-right text-[var(--text-secondary)]">
                    {r.baselineVal}
                  </td>
                  <td className="font-mono-tabular py-2.5 px-2 text-right font-semibold text-[var(--text-primary)]">
                    {r.currentVal}
                  </td>
                  <td className="font-mono-tabular py-2.5 pl-2 text-right">
                    <span
                      className="inline-flex items-center justify-end gap-0.5 font-semibold"
                      style={{ color }}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {r.delta}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
