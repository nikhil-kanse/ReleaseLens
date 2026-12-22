import { useMemo, useState } from 'react';
import { ChevronRight, Search, ShieldCheck } from 'lucide-react';
import type { BugItem, BugStatus, PlatformScope, Severity, SimulationState } from '../../types/release';
import { BugStatusBadge, Card, PlatformBadge, SeverityBadge } from '../ui/primitives';

interface BugsTableCardProps {
  bugs: BugItem[];
  scope: PlatformScope;
  simulation: SimulationState;
  onSelectBug: (bug: BugItem) => void;
}

export function BugsTableCard({ bugs, scope, simulation, onSelectBug }: BugsTableCardProps) {
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | Severity>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BugStatus>('ALL');
  const [blockersOnly, setBlockersOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bugs
      .filter((b) => (scope === 'all' ? true : b.platforms.includes(scope)))
      .filter((b) => (severityFilter === 'ALL' ? true : b.severity === severityFilter))
      .filter((b) => (statusFilter === 'ALL' ? true : b.status === statusFilter))
      .filter((b) => (blockersOnly ? b.isReleaseBlocker || b.severity === 'P0' : true))
      .filter((b) =>
        q === ''
          ? true
          : b.id.toLowerCase().includes(q) ||
            b.title.toLowerCase().includes(q) ||
            b.owner.toLowerCase().includes(q) ||
            b.area.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const sevRank: Record<Severity, number> = { P0: 0, P1: 1, P2: 2 };
        if (sevRank[a.severity] !== sevRank[b.severity]) {
          return sevRank[a.severity] - sevRank[b.severity];
        }
        return a.status === 'resolved' ? 1 : b.status === 'resolved' ? -1 : b.ageDays - a.ageDays;
      });
  }, [bugs, scope, severityFilter, statusFilter, blockersOnly, query]);

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Critical Bugs &amp; Release Gates
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Click any defect to inspect details or simulate a status change (read-only base data)
          </p>
        </div>

        <span className="font-mono-tabular rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
          Showing {filtered.length} of {bugs.length}
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, title, owner, or area..."
            aria-label="Search bugs"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--platform-ios)]"
          />
        </div>

        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as 'ALL' | Severity)}
          className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="ALL">All Severities</option>
          <option value="P0">P0 Critical</option>
          <option value="P1">P1 High</option>
          <option value="P2">P2 Medium</option>
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BugStatus)}
          className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
        >
          <option value="ALL">All Statuses</option>
          <option value="open">Open</option>
          <option value="workaround">Workaround</option>
          <option value="resolved">Resolved</option>
          <option value="deferred">Deferred</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] select-none">
          <input
            type="checkbox"
            checked={blockersOnly}
            onChange={(e) => setBlockersOnly(e.target.checked)}
            className="rounded accent-[var(--status-nogo)]"
          />
          Blockers only
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] py-8 text-center">
          <ShieldCheck className="h-6 w-6" style={{ color: 'var(--status-go)' }} aria-hidden="true" />
          <div className="text-xs font-medium text-[var(--text-primary)]">
            {bugs.length === 0
              ? 'Zero defects tracked for this release.'
              : 'No bugs match the current filters.'}
          </div>
          {bugs.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSeverityFilter('ALL');
                setStatusFilter('ALL');
                setBlockersOnly(false);
              }}
              className="text-xs font-medium text-[var(--platform-ios)] hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-default)] text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                <th className="pb-2.5 pr-3">ID</th>
                <th className="pb-2.5 pr-3">Title &amp; Area</th>
                <th className="pb-2.5 px-2">Platform</th>
                <th className="pb-2.5 px-2">Sev</th>
                <th className="pb-2.5 px-2">Status</th>
                <th className="pb-2.5 px-2">Owner</th>
                <th className="pb-2.5 pl-2 text-right">Age</th>
                <th className="w-6 pb-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]/70">
              {filtered.map((bug) => {
                const isSimulated = Boolean(simulation.bugStatusOverrides[bug.id]);
                return (
                  <tr
                    key={bug.id}
                    onClick={() => onSelectBug(bug)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectBug(bug);
                      }
                    }}
                    className="cursor-pointer transition hover:bg-[var(--bg-hover)]/60 focus:bg-[var(--bg-hover)]/60 focus:outline-none"
                  >
                    <td className="font-mono-tabular py-3 pr-3 font-semibold text-[var(--text-secondary)]">
                      {bug.id}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{bug.title}</span>
                        {bug.isRegression && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                            Regression
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{bug.area}</div>
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex flex-wrap gap-1">
                        {bug.platforms.map((p) => (
                          <PlatformBadge key={p} platform={p} />
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <SeverityBadge severity={bug.severity} />
                    </td>
                    <td className="py-3 px-2">
                      <BugStatusBadge status={bug.status} simulated={isSimulated} />
                    </td>
                    <td className="py-3 px-2 text-[var(--text-secondary)]">{bug.owner}</td>
                    <td className="font-mono-tabular py-3 pl-2 text-right text-[var(--text-muted)]">
                      {bug.ageDays}d
                    </td>
                    <td className="py-3 text-right text-[var(--text-muted)]">
                      <ChevronRight className="inline h-4 w-4" aria-hidden="true" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
