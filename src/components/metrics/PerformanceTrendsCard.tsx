import { useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PlatformScope, ReleaseSnapshot } from '../../types/release';
import type { ScoringPolicy } from '../../types/scoring';
import { Card } from '../ui/primitives';

type MetricTab = 'crashFree' | 'coldStart' | 'jank' | 'memory';

interface PerformanceTrendsCardProps {
  release: ReleaseSnapshot;
  scope: PlatformScope;
  policy: ScoringPolicy;
}

interface ChartRow {
  build: string;
  date: string;
  android: number | null;
  ios: number | null;
}

export function PerformanceTrendsCard({
  release,
  scope,
  policy,
}: PerformanceTrendsCardProps) {
  const [metric, setMetric] = useState<MetricTab>('coldStart');

  const config: Record<
    MetricTab,
    {
      label: string;
      unit: string;
      threshold: number;
      thresholdLabel: string;
      domain: [number | 'auto', number | 'auto'];
      format: (v: number) => string;
    }
  > = {
    crashFree: {
      label: 'Crash-Free %',
      unit: '%',
      threshold: policy.thresholds.crashFreeWarnPct,
      thresholdLabel: `Target ${policy.thresholds.crashFreeWarnPct.toFixed(2)}%`,
      domain: [98.5, 100],
      format: (v) => `${v.toFixed(2)}%`,
    },
    coldStart: {
      label: 'Cold Start p95',
      unit: ' ms',
      threshold: policy.thresholds.coldStartTargetMs,
      thresholdLabel: `SLA ${policy.thresholds.coldStartTargetMs.toLocaleString()} ms`,
      domain: ['auto', 'auto'],
      format: (v) => `${Math.round(v).toLocaleString()} ms`,
    },
    jank: {
      label: 'Jank Rate',
      unit: '%',
      threshold: policy.thresholds.jankTargetPct,
      thresholdLabel: `Target ${policy.thresholds.jankTargetPct.toFixed(1)}%`,
      domain: [0, 'auto'],
      format: (v) => `${v.toFixed(1)}%`,
    },
    memory: {
      label: 'Peak Memory',
      unit: ' MB',
      threshold: policy.thresholds.peakMemoryTargetMb,
      thresholdLabel: `Target ${policy.thresholds.peakMemoryTargetMb} MB`,
      domain: [300, 'auto'],
      format: (v) => `${Math.round(v)} MB`,
    },
  };

  const active = config[metric];
  const androidHistory = release.platforms.android.trendHistory;
  const iosHistory = release.platforms.ios.trendHistory;

  const buildOrder = Array.from(
    new Set([...androidHistory.map((p) => p.build), ...iosHistory.map((p) => p.build)]),
  );

  const pickValue = (p: (typeof androidHistory)[number] | undefined): number | null => {
    if (!p) return null;
    switch (metric) {
      case 'crashFree':
        return p.crashFreeSessionsPct;
      case 'coldStart':
        return p.coldStartP95Ms;
      case 'jank':
        return p.jankRatePct;
      case 'memory':
        return p.peakMemoryMb;
    }
  };

  const chartData: ChartRow[] = buildOrder.map((build) => {
    const a = androidHistory.find((p) => p.build === build);
    const i = iosHistory.find((p) => p.build === build);
    return {
      build,
      date: a?.date ?? i?.date ?? '',
      android: pickValue(a),
      ios: pickValue(i),
    };
  });

  const showAndroid = scope === 'all' || scope === 'android';
  const showIos = scope === 'all' || scope === 'ios';

  const tabs: Array<{ id: MetricTab; label: string }> = [
    { id: 'coldStart', label: 'Cold Start' },
    { id: 'crashFree', label: 'Crash-Free' },
    { id: 'jank', label: 'Jank Rate' },
    { id: 'memory', label: 'Memory' },
  ];

  return (
    <Card className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Performance &amp; Stability Trends
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Build-over-build trajectory against configured demo SLA threshold
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Trend metric selector"
          className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
        >
          {tabs.map((t) => {
            const isSelected = metric === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => setMetric(t.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  isSelected
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 36, left: 6, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="build"
              padding={{ left: 10, right: 16 }}
              tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              axisLine={{ stroke: 'var(--chart-grid)' }}
              tickLine={false}
            />
            <YAxis
              domain={active.domain}
              tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }}
              axisLine={false}
              tickLine={false}
              width={64}
              tickFormatter={(v: number) =>
                metric === 'crashFree'
                  ? `${v.toFixed(1)}%`
                  : metric === 'jank'
                    ? `${v.toFixed(1)}%`
                    : metric === 'coldStart'
                      ? `${v}ms`
                      : `${v}MB`
              }
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'var(--chart-tooltip-bg)',
                borderColor: 'var(--chart-tooltip-border)',
                borderRadius: 10,
                fontSize: 12,
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
              }}
              labelStyle={{ color: 'var(--text-secondary)', marginBottom: 4 }}
              formatter={(value: unknown, name: unknown) => {
                if (value === null || value === undefined) return ['Missing', String(name)];
                return [active.format(Number(value)), name === 'android' ? 'Android' : 'iOS'];
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
              formatter={(val) => (val === 'android' ? 'Android' : 'iOS')}
            />
            <ReferenceLine
              y={active.threshold}
              stroke="var(--text-muted)"
              strokeDasharray="5 5"
              label={{
                value: active.thresholdLabel,
                position: 'insideTopRight',
                fill: 'var(--text-muted)',
                fontSize: 10,
              }}
            />
            {showAndroid && (
              <Line
                type="monotone"
                dataKey="android"
                name="android"
                stroke="var(--platform-android)"
                strokeWidth={2.5}
                dot={{ r: 4, strokeWidth: 2, fill: 'var(--bg-surface)' }}
                activeDot={{ r: 6 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
            {showIos && (
              <Line
                type="monotone"
                dataKey="ios"
                name="ios"
                stroke="var(--platform-ios)"
                strokeWidth={2.5}
                dot={{ r: 4, strokeWidth: 2, fill: 'var(--bg-surface)' }}
                activeDot={{ r: 6 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
