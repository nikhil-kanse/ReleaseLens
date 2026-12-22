import { CheckCircle2, FlaskConical, OctagonX, PauseCircle } from 'lucide-react';
import type { ComplianceCheck, ReleaseSnapshot, SimulationState } from '../../types/release';
import { aggregateQaTotals } from '../../domain/scoring/scoreCategories';
import { safePctChange } from '../../domain/scoring/curves';
import { formatCount, formatMb, formatMs, formatPct, formatSignedDelta } from '../../utils/formatters';
import { Card, PlatformBadge } from '../ui/primitives';

interface ComparisonViewProps {
  release: ReleaseSnapshot;
  originalRelease: ReleaseSnapshot;
  baseline: ReleaseSnapshot | null;
  simulation: SimulationState;
  onSimulateCompliance: (checkId: string, status: ComplianceCheck['status'] | null) => void;
}

export function ComparisonView({
  release,
  originalRelease,
  baseline,
  simulation,
  onSimulateCompliance,
}: ComparisonViewProps) {
  const android = release.platforms.android;
  const ios = release.platforms.ios;
  const baseA = baseline?.platforms.android ?? null;
  const baseI = baseline?.platforms.ios ?? null;

  const qaA = aggregateQaTotals(android.qaSuites);
  const qaI = aggregateQaTotals(ios.qaSuites);

  const rows = [
    {
      label: 'Beta Sessions',
      androidVal: formatCount(android.sessions),
      androidBase: formatSignedDelta(safePctChange(android.sessions, baseA?.sessions ?? null), 1, '%'),
      iosVal: formatCount(ios.sessions),
      iosBase: formatSignedDelta(safePctChange(ios.sessions, baseI?.sessions ?? null), 1, '%'),
    },
    {
      label: 'Crash-Free Sessions',
      androidVal: formatPct(android.crashFreeSessionsPct, 2),
      androidBase:
        baseA?.crashFreeSessionsPct !== null && baseA?.crashFreeSessionsPct !== undefined && android.crashFreeSessionsPct !== null
          ? formatSignedDelta(android.crashFreeSessionsPct - baseA.crashFreeSessionsPct, 2, ' pts')
          : '—',
      iosVal: formatPct(ios.crashFreeSessionsPct, 2),
      iosBase:
        baseI?.crashFreeSessionsPct !== null && baseI?.crashFreeSessionsPct !== undefined && ios.crashFreeSessionsPct !== null
          ? formatSignedDelta(ios.crashFreeSessionsPct - baseI.crashFreeSessionsPct, 2, ' pts')
          : '—',
    },
    {
      label: 'QA Pass Rate',
      androidVal: formatPct(qaA.passRatePct, 1),
      androidBase: `${qaA.coveragePct?.toFixed(0) ?? 0}% cov`,
      iosVal: formatPct(qaI.passRatePct, 1),
      iosBase: `${qaI.coveragePct?.toFixed(0) ?? 0}% cov`,
    },
    {
      label: 'Cold Start p95',
      androidVal: formatMs(android.perf.coldStartP95Ms),
      androidBase: formatSignedDelta(safePctChange(android.perf.coldStartP95Ms, baseA?.perf.coldStartP95Ms ?? null), 1, '%'),
      iosVal: formatMs(ios.perf.coldStartP95Ms),
      iosBase: formatSignedDelta(safePctChange(ios.perf.coldStartP95Ms, baseI?.perf.coldStartP95Ms ?? null), 1, '%'),
    },
    {
      label: 'Cold Start p50',
      androidVal: formatMs(android.perf.coldStartP50Ms),
      androidBase: formatSignedDelta(safePctChange(android.perf.coldStartP50Ms, baseA?.perf.coldStartP50Ms ?? null), 1, '%'),
      iosVal: formatMs(ios.perf.coldStartP50Ms),
      iosBase: formatSignedDelta(safePctChange(ios.perf.coldStartP50Ms, baseI?.perf.coldStartP50Ms ?? null), 1, '%'),
    },
    {
      label: 'Jank / Frame Drops',
      androidVal: formatPct(android.perf.jankRatePct, 1),
      androidBase:
        baseA?.perf.jankRatePct !== null && baseA?.perf.jankRatePct !== undefined && android.perf.jankRatePct !== null
          ? formatSignedDelta(android.perf.jankRatePct - baseA.perf.jankRatePct, 1, ' pts')
          : '—',
      iosVal: formatPct(ios.perf.jankRatePct, 1),
      iosBase: baseI?.perf.jankRatePct !== null && baseI?.perf.jankRatePct !== undefined && ios.perf.jankRatePct !== null ? formatSignedDelta(ios.perf.jankRatePct - baseI.perf.jankRatePct, 1, ' pts') : '—',
    },
    {
      label: 'Peak Memory',
      androidVal: android.perf.peakMemoryMb !== null ? `${Math.round(android.perf.peakMemoryMb)} MB` : '—',
      androidBase: formatSignedDelta(safePctChange(android.perf.peakMemoryMb, baseA?.perf.peakMemoryMb ?? null), 1, '%'),
      iosVal: ios.perf.peakMemoryMb !== null ? `${Math.round(ios.perf.peakMemoryMb)} MB` : '—',
      iosBase: formatSignedDelta(safePctChange(ios.perf.peakMemoryMb, baseI?.perf.peakMemoryMb ?? null), 1, '%'),
    },
    {
      label: 'Binary Size',
      androidVal: formatMb(android.perf.binarySizeMb),
      androidBase: formatSignedDelta(safePctChange(android.perf.binarySizeMb, baseA?.perf.binarySizeMb ?? null), 1, '%'),
      iosVal: formatMb(ios.perf.binarySizeMb),
      iosBase: formatSignedDelta(safePctChange(ios.perf.binarySizeMb, baseI?.perf.binarySizeMb ?? null), 1, '%'),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Side-by-Side Platform Comparison
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {release.version} Android vs iOS telemetry {baseline ? `with deltas against ${baseline.version}` : '(no baseline selected)'}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-default)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <th className="pb-3 pr-4">Metric</th>
                <th className="pb-3 px-3 text-right">
                  <PlatformBadge platform="android" />
                </th>
                <th className="pb-3 px-3 text-right">Android Δ</th>
                <th className="pb-3 px-3 text-right">
                  <PlatformBadge platform="ios" />
                </th>
                <th className="pb-3 pl-3 text-right">iOS Δ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]/70">
              {rows.map((r) => (
                <tr key={r.label} className="hover:bg-[var(--bg-hover)]/40">
                  <td className="py-3 pr-4 font-medium text-[var(--text-primary)]">{r.label}</td>
                  <td className="font-mono-tabular py-3 px-3 text-right font-semibold text-[var(--text-primary)]">
                    {r.androidVal}
                  </td>
                  <td className="font-mono-tabular py-3 px-3 text-right text-[var(--text-secondary)]">
                    {r.androidBase}
                  </td>
                  <td className="font-mono-tabular py-3 px-3 text-right font-semibold text-[var(--text-primary)]">
                    {r.iosVal}
                  </td>
                  <td className="font-mono-tabular py-3 pl-3 text-right text-[var(--text-secondary)]">
                    {r.iosBase}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Compliance Gates with What-If toggles */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Store, Security &amp; Compliance Gates
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Required checks trigger NO-GO when failed or HOLD when pending. Toggle status to simulate remediation.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-cond-border)] bg-[var(--status-cond-bg)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--status-cond)]">
            <FlaskConical className="h-3 w-3" />
            Simulation ready
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {release.complianceChecks.map((check) => {
            const orig = originalRelease.complianceChecks.find((c) => c.id === check.id);
            const isSim = Boolean(simulation.complianceOverrides[check.id]);
            const Icon =
              check.status === 'pass'
                ? CheckCircle2
                : check.status === 'fail'
                  ? OctagonX
                  : PauseCircle;
            const color =
              check.status === 'pass'
                ? 'var(--status-go)'
                : check.status === 'fail'
                  ? 'var(--status-nogo)'
                  : 'var(--status-hold)';

            return (
              <div
                key={check.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <PlatformBadge platform={check.platform} />
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase"
                      style={{ color }}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {check.status}
                      {isSim && ' (Sim)'}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{check.label}</div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    {check.details}
                  </p>
                </div>

                <div className="flex gap-1.5 border-t border-[var(--border-default)] pt-2.5">
                  {(['pass', 'pending', 'fail'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        onSimulateCompliance(check.id, orig?.status === st ? null : st)
                      }
                      className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-medium capitalize transition ${
                        check.status === st
                          ? 'border-[var(--platform-ios)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Release Notes */}
      <Card>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Candidate Context &amp; Notes
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{release.notes}</p>
        <div className="font-mono-tabular mt-3 flex flex-wrap gap-3 text-[11px] text-[var(--text-muted)]">
          <span>Branch: {release.branch}</span>
          <span>Commit: {release.commitSha}</span>
          <span>Date: {release.releaseDate}</span>
        </div>
      </Card>
    </div>
  );
}
