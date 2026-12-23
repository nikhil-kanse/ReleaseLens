import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  FlaskConical,
  Gauge,
  OctagonX,
  PauseCircle,
  ShieldCheck,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import type { PlatformScope, PlatformSnapshot, ReleaseSnapshot } from '../../types/release';
import type { ScoreStatus, ScoringPolicy } from '../../types/scoring';
import { aggregateQaTotals } from '../../domain/scoring/scoreCategories';
import { isBugActive } from '../../domain/scoring/blockers';
import { safePctChange } from '../../domain/scoring/curves';
import { combinePlatformSnapshots } from '../../domain/scoring/evaluateRelease';
import { formatMs, formatPct, formatSignedDelta } from '../../utils/formatters';
import { Card } from '../ui/primitives';

interface KpiStripProps {
  release: ReleaseSnapshot;
  baseline: ReleaseSnapshot | null;
  scope: PlatformScope;
  policy: ScoringPolicy;
}

function getScopedSnapshot(r: ReleaseSnapshot, scope: PlatformScope): PlatformSnapshot {
  if (scope === 'android') return r.platforms.android;
  if (scope === 'ios') return r.platforms.ios;
  return combinePlatformSnapshots(r.platforms.android, r.platforms.ios);
}

function statusMeta(status: ScoreStatus) {
  switch (status) {
    case 'pass':
      return { color: 'var(--status-go)', Icon: CheckCircle2, label: 'Healthy' };
    case 'warn':
      return { color: 'var(--status-cond)', Icon: AlertTriangle, label: 'Watch' };
    case 'fail':
      return { color: 'var(--status-nogo)', Icon: OctagonX, label: 'Blocked' };
    case 'missing':
      return { color: 'var(--status-hold)', Icon: PauseCircle, label: 'Missing' };
  }
}

export function KpiStrip({ release, baseline, scope, policy }: KpiStripProps) {
  const current = getScopedSnapshot(release, scope);
  const base = baseline ? getScopedSnapshot(baseline, scope) : null;

  const qa = aggregateQaTotals(current.qaSuites);
  const baseQa = base ? aggregateQaTotals(base.qaSuites) : null;

  const scopedBugs =
    scope === 'all'
      ? release.bugs
      : release.bugs.filter((b) => b.platforms.includes(scope));
  const activeP0 = scopedBugs.filter((b) => b.severity === 'P0' && isBugActive(b)).length;
  const activeP1 = scopedBugs.filter((b) => b.severity === 'P1' && isBugActive(b)).length;
  const activeP1Open = scopedBugs.filter((b) => b.severity === 'P1' && b.status === 'open').length;
  const activeP2 = scopedBugs.filter((b) => b.severity === 'P2' && isBugActive(b)).length;

  const cfDiff =
    current.crashFreeSessionsPct !== null && base?.crashFreeSessionsPct !== null && base?.crashFreeSessionsPct !== undefined
      ? current.crashFreeSessionsPct - base.crashFreeSessionsPct
      : null;

  const qaDiff =
    qa.passRatePct !== null && baseQa?.passRatePct !== null && baseQa?.passRatePct !== undefined
      ? qa.passRatePct - baseQa.passRatePct
      : null;

  const csDiffPct = safePctChange(current.perf.coldStartP95Ms, base?.perf.coldStartP95Ms ?? null);

  const cfStatus: ScoreStatus =
    current.crashFreeSessionsPct === null ||
    (current.sessions !== null && current.sessions < policy.thresholds.minSessionSampleForEvidence)
      ? 'missing'
      : current.crashFreeSessionsPct < policy.thresholds.crashFreeFloorPct
        ? 'fail'
        : current.crashFreeSessionsPct < policy.thresholds.crashFreeWarnPct
          ? 'warn'
          : 'pass';

  const qaStatus: ScoreStatus =
    qa.passRatePct === null
      ? 'missing'
      : qa.coveragePct !== null && qa.coveragePct < policy.thresholds.minSuiteCoverageForEvidencePct
        ? 'missing'
        : qa.passRatePct < 94
          ? 'fail'
          : qa.passRatePct < 97
            ? 'warn'
            : 'pass';

  const bugStatus: ScoreStatus =
    activeP0 > 0 ? 'fail' : activeP1Open > 0 ? 'warn' : 'pass';

  const csStatus: ScoreStatus =
    current.perf.coldStartP95Ms === null
      ? 'missing'
      : current.perf.coldStartP95Ms > policy.thresholds.coldStartCeilingMs ||
          (csDiffPct !== null && csDiffPct > policy.thresholds.coldStartMaxRegressionPct)
        ? 'fail'
        : current.perf.coldStartP95Ms > policy.thresholds.coldStartTargetMs
          ? 'warn'
          : 'pass';

  const cfSpark = current.trendHistory
    .filter((t) => t.crashFreeSessionsPct !== null)
    .map((t) => ({ x: t.build, y: t.crashFreeSessionsPct }));

  const csSpark = current.trendHistory
    .filter((t) => t.coldStartP95Ms !== null)
    .map((t) => ({ x: t.build, y: t.coldStartP95Ms }));

  const cards = [
    {
      title: 'Crash-Free Sessions',
      Icon: ShieldCheck,
      value: formatPct(current.crashFreeSessionsPct, 2),
      sub:
        current.sessions !== null
          ? `${current.sessions.toLocaleString()} sessions · CF users ${formatPct(current.crashFreeUsersPct, 2)}`
          : 'No session telemetry',
      target: `Target >= ${policy.thresholds.crashFreeWarnPct.toFixed(2)}%`,
      deltaLabel: cfDiff !== null ? `${formatSignedDelta(cfDiff, 2, ' pts')} vs base` : 'No baseline',
      deltaGood: cfDiff === null ? null : cfDiff >= 0,
      status: cfStatus,
      spark: cfSpark,
      sparkDomain: ['dataMin - 0.15', '100'] as [string, string],
    },
    {
      title: 'QA Pass Rate',
      Icon: FlaskConical,
      value: formatPct(qa.passRatePct, 1),
      sub:
        qa.total > 0
          ? `${qa.passed}/${qa.attempted} passed · ${qa.coveragePct?.toFixed(0) ?? 0}% executed`
          : 'No QA suites reported',
      target: `Gate: Smoke & Critical = 100%`,
      deltaLabel: qaDiff !== null ? `${formatSignedDelta(qaDiff, 1, ' pts')} vs base` : 'No baseline',
      deltaGood: qaDiff === null ? null : qaDiff >= 0,
      status: qaStatus,
      spark: [],
      sparkDomain: undefined,
    },
    {
      title: 'Active Critical Bugs',
      Icon: Bug,
      value: `${activeP0} P0 / ${activeP1} P1`,
      sub: `${activeP1Open} unmitigated P1 · ${activeP2} open P2`,
      target: 'Gate: 0 unresolved P0 bugs',
      deltaLabel:
        base !== null
          ? `${scopedBugs.filter((b) => b.status === 'resolved').length} resolved tracked`
          : 'Deduplicated across scope',
      deltaGood: activeP0 === 0 && activeP1Open === 0 ? true : activeP0 > 0 ? false : null,
      status: bugStatus,
      spark: [],
      sparkDomain: undefined,
    },
    {
      title: 'Cold Start p95',
      Icon: Gauge,
      value: formatMs(current.perf.coldStartP95Ms),
      sub: `Jank ${formatPct(current.perf.jankRatePct, 1)} · Peak mem ${current.perf.peakMemoryMb !== null ? `${Math.round(current.perf.peakMemoryMb)} MB` : '—'}`,
      target: `Target <= ${policy.thresholds.coldStartTargetMs.toLocaleString()} ms`,
      deltaLabel: csDiffPct !== null ? `${formatSignedDelta(csDiffPct, 1, '%')} vs base` : 'No baseline',
      deltaGood: csDiffPct === null ? null : csDiffPct <= 0,
      status: csStatus,
      spark: csSpark,
      sparkDomain: ['dataMin - 100', 'dataMax + 100'] as [string, string],
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const meta = statusMeta(card.status);
        const StatusIcon = meta.Icon;
        const MainIcon = card.Icon;
        return (
          <Card key={card.title} className="flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                <MainIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                {card.title}
              </div>
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: meta.color }}
              >
                <StatusIcon className="h-3 w-3" aria-hidden="true" />
                {meta.label}
              </span>
            </div>

            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono-tabular text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  {card.value}
                </div>
                <div className="mt-1 truncate text-[11px] text-[var(--text-muted)]">{card.sub}</div>
              </div>

              {card.spark.length >= 2 && (
                <div className="h-10 w-20 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={card.spark}>
                      <Line
                        type="monotone"
                        dataKey="y"
                        stroke={meta.color}
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-2.5 text-[11px]">
              <span className="truncate text-[var(--text-muted)]">{card.target}</span>
              <span
                className="font-mono-tabular shrink-0 font-medium"
                style={{
                  color:
                    card.deltaGood === true
                      ? 'var(--status-go)'
                      : card.deltaGood === false
                        ? 'var(--status-nogo)'
                        : 'var(--text-secondary)',
                }}
              >
                {card.deltaLabel}
              </span>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
