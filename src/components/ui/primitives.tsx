import { useEffect, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  OctagonX,
  PauseCircle,
  Smartphone,
  X,
} from 'lucide-react';
import type { Platform, PlatformScope, Severity, BugStatus } from '../../types/release';
import type { Verdict } from '../../types/scoring';
import { verdictDisplayLabel } from '../../utils/formatters';

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-sm transition-colors ${className}`}
    >
      {children}
    </section>
  );
}

export function VerdictIcon({ verdict, className = 'w-4 h-4' }: { verdict: Verdict; className?: string }) {
  switch (verdict) {
    case 'GO':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'CONDITIONAL_GO':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'HOLD':
      return <PauseCircle className={className} aria-hidden="true" />;
    case 'NO_GO':
      return <OctagonX className={className} aria-hidden="true" />;
  }
}

export function verdictStyles(verdict: Verdict): {
  color: string;
  bg: string;
  border: string;
} {
  switch (verdict) {
    case 'GO':
      return {
        color: 'var(--status-go)',
        bg: 'var(--status-go-bg)',
        border: 'var(--status-go-border)',
      };
    case 'CONDITIONAL_GO':
      return {
        color: 'var(--status-cond)',
        bg: 'var(--status-cond-bg)',
        border: 'var(--status-cond-border)',
      };
    case 'HOLD':
      return {
        color: 'var(--status-hold)',
        bg: 'var(--status-hold-bg)',
        border: 'var(--status-hold-border)',
      };
    case 'NO_GO':
      return {
        color: 'var(--status-nogo)',
        bg: 'var(--status-nogo-bg)',
        border: 'var(--status-nogo-border)',
      };
  }
}

export function VerdictBadge({
  verdict,
  size = 'sm',
}: {
  verdict: Verdict;
  size?: 'sm' | 'lg';
}) {
  const s = verdictStyles(verdict);
  const sizeClass =
    size === 'lg'
      ? 'px-3.5 py-1.5 text-sm font-semibold gap-2 tracking-wide'
      : 'px-2.5 py-1 text-xs font-semibold gap-1.5 tracking-wide';

  return (
    <span
      className={`inline-flex items-center rounded-full border whitespace-nowrap ${sizeClass}`}
      style={{ color: s.color, backgroundColor: s.bg, borderColor: s.border }}
    >
      <VerdictIcon verdict={verdict} className={size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
      {verdictDisplayLabel(verdict)}
    </span>
  );
}

export function PlatformBadge({ platform }: { platform: PlatformScope | Platform }) {
  if (platform === 'all') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
        <Smartphone className="h-3 w-3" aria-hidden="true" />
        All
      </span>
    );
  }
  const isAndroid = platform === 'android';
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium"
      style={{
        color: isAndroid ? 'var(--platform-android)' : 'var(--platform-ios)',
        backgroundColor: isAndroid ? 'var(--platform-android-bg)' : 'var(--platform-ios-bg)',
        borderColor: isAndroid ? 'var(--platform-android-border)' : 'var(--platform-ios-border)',
      }}
    >
      <Smartphone className="h-3 w-3" aria-hidden="true" />
      {isAndroid ? 'Android' : 'iOS'}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const styles: Record<Severity, { color: string; bg: string; border: string }> = {
    P0: {
      color: 'var(--status-nogo)',
      bg: 'var(--status-nogo-bg)',
      border: 'var(--status-nogo-border)',
    },
    P1: {
      color: 'var(--status-cond)',
      bg: 'var(--status-cond-bg)',
      border: 'var(--status-cond-border)',
    },
    P2: {
      color: 'var(--text-secondary)',
      bg: 'var(--bg-subtle)',
      border: 'var(--border-default)',
    },
  };
  const s = styles[severity] ?? {
    color: 'var(--status-hold)',
    bg: 'var(--status-hold-bg)',
    border: 'var(--status-hold-border)',
  };
  return (
    <span
      className="font-mono-tabular inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold"
      style={{ color: s.color, backgroundColor: s.bg, borderColor: s.border }}
    >
      {severity || 'Unknown'}
    </span>
  );
}

export function BugStatusBadge({
  status,
  simulated = false,
}: {
  status: BugStatus;
  simulated?: boolean;
}) {
  const map: Record<BugStatus, { label: string; color: string; bg: string; border: string }> = {
    open: {
      label: 'Open',
      color: 'var(--status-nogo)',
      bg: 'var(--status-nogo-bg)',
      border: 'var(--status-nogo-border)',
    },
    workaround: {
      label: 'Workaround',
      color: 'var(--status-cond)',
      bg: 'var(--status-cond-bg)',
      border: 'var(--status-cond-border)',
    },
    resolved: {
      label: 'Resolved',
      color: 'var(--status-go)',
      bg: 'var(--status-go-bg)',
      border: 'var(--status-go-border)',
    },
    deferred: {
      label: 'Deferred',
      color: 'var(--status-hold)',
      bg: 'var(--status-hold-bg)',
      border: 'var(--status-hold-border)',
    },
  };
  const m = map[status] ?? {
    label: status ? `Unknown (${status})` : 'Unknown',
    color: 'var(--status-hold)',
    bg: 'var(--status-hold-bg)',
    border: 'var(--status-hold-border)',
  };
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ color: m.color, backgroundColor: m.bg, borderColor: m.border }}
    >
      {m.label}
      {simulated && (
        <span className="font-mono-tabular text-[9px] uppercase tracking-wider opacity-85">
          (Sim)
        </span>
      )}
    </span>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Close drawer backdrop"
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-default)] px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details panel"
            className="rounded-lg border border-[var(--border-default)] p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </aside>
    </div>
  );
}
