import { FlaskConical, RotateCcw } from 'lucide-react';
import type { BugItem, BugStatus } from '../../types/release';
import type { ScoringPolicy } from '../../types/scoring';
import { BugStatusBadge, Drawer, PlatformBadge, SeverityBadge } from '../ui/primitives';

interface BugDetailDrawerProps {
  bug: BugItem | null;
  originalStatus: BugStatus | null;
  simulatedStatus: BugStatus | null;
  policy: ScoringPolicy;
  onClose: () => void;
  onSimulateStatus: (bugId: string, status: BugStatus | null) => void;
}

export function BugDetailDrawer({
  bug,
  originalStatus,
  simulatedStatus,
  policy,
  onClose,
  onSimulateStatus,
}: BugDetailDrawerProps) {
  if (!bug || !originalStatus) return null;

  const effectiveStatus = simulatedStatus ?? originalStatus;
  const isSimulated = simulatedStatus !== null && simulatedStatus !== originalStatus;

  const impactNote =
    bug.severity === 'P0'
      ? `Unresolved P0 triggers hard gate HB-1 (NO-GO override) and deducts −${policy.thresholds.p0Deduction} pts from Defect Posture.`
      : bug.severity === 'P1'
        ? `Open P1 prevents automatic GO and deducts −${policy.thresholds.p1OpenDeduction} pts; verified workaround reduces penalty to −${policy.thresholds.p1WorkaroundDeduction} pts.`
        : bug.isRegression
          ? `Active P2 regression deducts −${policy.thresholds.p2RegressionDeduction} pts from Defect Posture.`
          : 'Tracked P2 issue with zero weighted deduction under current policy.';

  const statusOptions: Array<{ value: BugStatus; label: string; desc: string }> = [
    { value: 'open', label: 'Open', desc: 'Active unresolved defect' },
    { value: 'workaround', label: 'Workaround', desc: 'Mitigated with verified workaround' },
    { value: 'resolved', label: 'Resolved', desc: 'Verified fixed in candidate build' },
    { value: 'deferred', label: 'Deferred', desc: 'Deferred (P0 & release-blockers still block)' },
  ];

  return (
    <Drawer
      open={Boolean(bug)}
      title={bug.id}
      subtitle={`${bug.area} · Owner: ${bug.owner} · Age: ${bug.ageDays}d`}
      onClose={onClose}
    >
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={bug.severity} />
            <BugStatusBadge status={effectiveStatus} simulated={isSimulated} />
            {bug.platforms.map((p) => (
              <PlatformBadge key={p} platform={p} />
            ))}
            {bug.isRegression && (
              <span className="rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                Regression
              </span>
            )}
          </div>
          <h3 className="text-base font-semibold leading-snug text-[var(--text-primary)]">
            {bug.title}
          </h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{bug.summary}</p>
        </div>

        {/* Score / Gate Impact */}
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Readiness Score &amp; Gate Impact
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-primary)]">{impactNote}</p>
        </div>

        {/* Interactive What-If Simulation */}
        <div className="rounded-xl border border-[var(--status-cond-border)] bg-[var(--status-cond-bg)]/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--status-cond)]">
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
              What-If Simulation
            </div>
            {isSimulated && (
              <button
                type="button"
                onClick={() => onSimulateStatus(bug.id, null)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-primary)] underline underline-offset-2"
              >
                <RotateCcw className="h-3 w-3" />
                Revert to {originalStatus}
              </button>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Test how changing this defect&apos;s status affects the Go/No-Go verdict. Original synthetic data is never modified.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {statusOptions.map((opt) => {
              const selected = effectiveStatus === opt.value;
              const isOrig = originalStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onSimulateStatus(bug.id, isOrig ? null : opt.value)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selected
                      ? 'border-[var(--platform-ios)] bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--platform-ios)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)]/60 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>{opt.label}</span>
                    {isOrig && (
                      <span className="font-mono-tabular text-[9px] uppercase text-[var(--text-muted)]">
                        Actual
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Metadata */}
        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-[var(--border-default)] p-3">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Affected</dt>
            <dd className="font-mono-tabular mt-1 font-medium text-[var(--text-primary)]">
              {bug.affectedVersion}
            </dd>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] p-3">
            <dt className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              {bug.fixedIn ? 'Fixed In' : 'Introduced In'}
            </dt>
            <dd className="font-mono-tabular mt-1 font-medium text-[var(--text-primary)]">
              {bug.fixedIn ?? bug.introducedIn ?? 'Unknown'}
            </dd>
          </div>
        </dl>

        {/* Reproduction Steps */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Reproduction Steps
          </h4>
          <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[var(--text-secondary)]">
            {bug.reproSteps.map((step, i) => (
              <li key={i} className="leading-relaxed">
                {step}
              </li>
            ))}
          </ol>
        </div>

        {bug.workaroundNote && (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Verified Workaround
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-primary)]">
              {bug.workaroundNote}
            </p>
          </div>
        )}
      </div>
    </Drawer>
  );
}
