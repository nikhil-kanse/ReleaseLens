import type { PlatformScope, ReleaseSnapshot } from '../../types/release';
import { getExecutedCount, getSuiteCoveragePct, getSuitePassRatePct } from '../../domain/scoring/blockers';
import { combinePlatformSnapshots } from '../../domain/scoring/evaluateRelease';
import { Card } from '../ui/primitives';

interface QaSuitesCardProps {
  release: ReleaseSnapshot;
  scope: PlatformScope;
}

export function QaSuitesCard({ release, scope }: QaSuitesCardProps) {
  const snapshot =
    scope === 'android'
      ? release.platforms.android
      : scope === 'ios'
        ? release.platforms.ios
        : combinePlatformSnapshots(release.platforms.android, release.platforms.ios);

  return (
    <Card className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            QA Pass Rates by Suite
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Passed, failed, blocked, and skipped distribution across test suites
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10px] font-medium text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: 'var(--status-go)' }} />
            Passed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: 'var(--status-nogo)' }} />
            Failed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: 'var(--status-cond)' }} />
            Blocked
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[var(--border-strong)]" />
            Skipped
          </span>
        </div>
      </div>

      {snapshot.qaSuites.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
          No QA suite results reported for this scope (triggers HOLD).
        </div>
      ) : (
        <div className="space-y-4">
          {snapshot.qaSuites.map((suite) => {
            const total = Math.max(suite.total, 1);
            const passedPct = (suite.passed / total) * 100;
            const failedPct = (suite.failed / total) * 100;
            const blockedPct = (suite.blocked / total) * 100;
            const skippedPct = (suite.skipped / total) * 100;

            const executed = getExecutedCount(suite);
            const passRate = getSuitePassRatePct(suite);
            const coverage = getSuiteCoveragePct(suite);
            const gateFail = suite.isGateSuite && (passRate === null || passRate < 100);

            return (
              <div key={suite.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--text-primary)]">{suite.label}</span>
                    {suite.isGateSuite && (
                      <span className="rounded border border-[var(--border-strong)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Gate
                      </span>
                    )}
                    {suite.mandatory && executed === 0 && (
                      <span
                        className="rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
                        style={{
                          color: 'var(--status-hold)',
                          borderColor: 'var(--status-hold-border)',
                          backgroundColor: 'var(--status-hold-bg)',
                        }}
                      >
                        Unexecuted
                      </span>
                    )}
                  </div>

                  <div className="font-mono-tabular flex items-center gap-2.5 text-[11px]">
                    <span className="text-[var(--text-muted)]">
                      {executed}/{suite.total} ({coverage !== null ? `${coverage.toFixed(0)}%` : '0%'} cov)
                    </span>
                    <span
                      className="font-semibold"
                      style={{
                        color:
                          passRate === null
                            ? 'var(--status-hold)'
                            : gateFail || passRate < 90
                              ? 'var(--status-nogo)'
                              : passRate < 97
                                ? 'var(--status-cond)'
                                : 'var(--status-go)',
                      }}
                    >
                      {passRate !== null ? `${passRate.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  {passedPct > 0 && (
                    <div
                      title={`Passed: ${suite.passed}`}
                      style={{ width: `${passedPct}%`, backgroundColor: 'var(--status-go)' }}
                    />
                  )}
                  {failedPct > 0 && (
                    <div
                      title={`Failed: ${suite.failed}`}
                      style={{ width: `${failedPct}%`, backgroundColor: 'var(--status-nogo)' }}
                    />
                  )}
                  {blockedPct > 0 && (
                    <div
                      title={`Blocked: ${suite.blocked}`}
                      style={{ width: `${blockedPct}%`, backgroundColor: 'var(--status-cond)' }}
                    />
                  )}
                  {skippedPct > 0 && (
                    <div
                      title={`Skipped: ${suite.skipped}`}
                      className="bg-[var(--border-strong)]"
                      style={{ width: `${skippedPct}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
