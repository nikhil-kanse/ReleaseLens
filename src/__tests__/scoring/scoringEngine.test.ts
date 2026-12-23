import { describe, expect, it } from 'vitest';
import { SYNTHETIC_RELEASES } from '../../data/syntheticReleases';
import { DEMO_DEFAULT_POLICY, clonePolicy } from '../../domain/scoring/policy';
import { clamp, interpolateCurve, safePctChange } from '../../domain/scoring/curves';
import { evaluateRelease } from '../../domain/scoring/evaluateRelease';
import { applySimulation, EMPTY_SIMULATION } from '../../domain/scoring/simulation';
import { buildExportPayload, generateJsonBrief, generateMarkdownBrief } from '../../utils/exportBrief';
import type { ReleaseSnapshot } from '../../types/release';

function makeHealthyRelease(): ReleaseSnapshot {
  const base = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
  return structuredClone(base);
}

/** Same data under its own ID: a release is never compared with itself. */
function makeBaseline(): ReturnType<typeof makeHealthyRelease> {
  return { ...makeHealthyRelease(), id: 'healthy-baseline' };
}

describe('curves helpers', () => {
  it('clamps values cleanly and avoids NaN', () => {
    expect(clamp(120, 0, 100)).toBe(100);
    expect(clamp(-5, 0, 100)).toBe(0);
    expect(clamp(NaN, 0, 100)).toBe(0);
  });

  it('interpolates ascending and descending curves monotonically', () => {
    expect(interpolateCurve(99.85, DEMO_DEFAULT_POLICY.curves.crashFree)).toBe(100);
    expect(interpolateCurve(99.99, DEMO_DEFAULT_POLICY.curves.crashFree)).toBe(100);
    expect(interpolateCurve(97.0, DEMO_DEFAULT_POLICY.curves.crashFree)).toBe(0);
    expect(interpolateCurve(99.25, DEMO_DEFAULT_POLICY.curves.crashFree)).toBeCloseTo(57.5, 1);

    // Descending cold-start curve
    expect(interpolateCurve(1200, DEMO_DEFAULT_POLICY.curves.coldStartMs)).toBe(100);
    expect(interpolateCurve(4000, DEMO_DEFAULT_POLICY.curves.coldStartMs)).toBe(0);
    expect(interpolateCurve(2100, DEMO_DEFAULT_POLICY.curves.coldStartMs)).toBeCloseTo(71.5, 1);
  });

  it('handles null and zero denominators in safePctChange', () => {
    expect(safePctChange(null, 100)).toBeNull();
    expect(safePctChange(100, null)).toBeNull();
    expect(safePctChange(100, 0)).toBeNull();
    expect(safePctChange(120, 100)).toBeCloseTo(20, 5);
  });
});

describe('synthetic demo releases verdict mapping', () => {
  const baseline = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;

  it('evaluates v4.12.0-rc.3 as CONDITIONAL_GO', () => {
    const rc3 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.3')!;
    const evalAll = evaluateRelease(rc3, baseline, 'all', DEMO_DEFAULT_POLICY);
    expect(evalAll.verdict).toBe('CONDITIONAL_GO');
    expect(evalAll.hardBlockers).toHaveLength(0);
    expect(evalAll.evidenceGaps).toHaveLength(0);
    expect(evalAll.compositeScore).toBeGreaterThanOrEqual(70);
    expect(Number.isNaN(evalAll.compositeScore)).toBe(false);
    expect(Math.round(evalAll.compositeScore)).toBe(84);
    expect(evalAll.verdictReason).toContain('70–84');
  });

  it('does not cite the 70–84 band when a sub-85 score rounds up to 85', () => {
    const rc3 = structuredClone(SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.3')!);
    rc3.platforms.android.crashFreeSessionsPct = 99.57;
    const evalAll = evaluateRelease(rc3, baseline, 'all', DEMO_DEFAULT_POLICY);
    expect(evalAll.compositeScore).toBeLessThan(85);
    expect(Math.round(evalAll.compositeScore)).toBe(85);
    expect(evalAll.verdictReason).toContain('just below 85');
  });

  it('evaluates v4.12.0-rc.2 as HOLD due to missing/insufficient evidence', () => {
    const rc2 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.2')!;
    const evalAll = evaluateRelease(rc2, baseline, 'all', DEMO_DEFAULT_POLICY);
    expect(evalAll.verdict).toBe('HOLD');
    expect(evalAll.hardBlockers).toHaveLength(0);
    expect(evalAll.evidenceGaps.length).toBeGreaterThanOrEqual(3);
    expect(evalAll.hasSufficientEvidence).toBe(false);
  });

  it('evaluates v4.12.0-rc.1 as NO_GO even though iOS passes', () => {
    const rc1 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.1')!;
    const evalAll = evaluateRelease(rc1, baseline, 'all', DEMO_DEFAULT_POLICY);
    const evalAndroid = evaluateRelease(rc1, baseline, 'android', DEMO_DEFAULT_POLICY);
    const evalIos = evaluateRelease(rc1, baseline, 'ios', DEMO_DEFAULT_POLICY);

    expect(evalAndroid.verdict).toBe('NO_GO');
    expect(evalIos.verdict).toBe('NO_GO'); // shared dependency CVE fails HB-6
    expect(evalAll.verdict).toBe('NO_GO');
    expect(evalAndroid.hardBlockers.some((b) => b.ruleId === 'HB-1')).toBe(true);
    expect(evalAndroid.hardBlockers.some((b) => b.ruleId === 'HB-2')).toBe(true);
    expect(evalAndroid.hardBlockers.some((b) => b.ruleId === 'HB-3')).toBe(true);
  });

  it('evaluates shipped v4.11.2 and v4.11.0 as GO', () => {
    const r4112 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
    const r4110 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.0')!;
    expect(evaluateRelease(r4112, r4110, 'all', DEMO_DEFAULT_POLICY).verdict).toBe('GO');
    expect(evaluateRelease(r4110, null, 'all', DEMO_DEFAULT_POLICY).verdict).toBe('GO');
  });
});

describe('hard blockers override score & HOLD evidence rules', () => {
  it('forces NO_GO when an unresolved P0 bug exists even if all metrics are perfect', () => {
    const release = makeHealthyRelease();
    const baseline = makeBaseline();
    release.bugs.push({
      id: 'RL-999',
      title: 'Critical payment crash',
      severity: 'P0',
      status: 'open',
      platforms: ['ios'],
      owner: 'Test',
      area: 'Payments',
      ageDays: 1,
      isRegression: true,
      isReleaseBlocker: true,
      affectedVersion: release.version,
      summary: 'Test',
      reproSteps: ['Repro'],
    });

    const evalIos = evaluateRelease(release, baseline, 'ios', DEMO_DEFAULT_POLICY);
    expect(evalIos.verdict).toBe('NO_GO');
    expect(evalIos.compositeScore).toBeGreaterThanOrEqual(80);
    expect(evalIos.hardBlockers.some((b) => b.ruleId === 'HB-1')).toBe(true);
    expect(evalIos.verdictReason).toContain('overrides score');
  });

  it('triggers NO_GO on crash-free below 99.0% boundary and avoids blocking at exact 99.0%', () => {
    const baseline = makeBaseline();
    const below = makeHealthyRelease();
    below.platforms.android.crashFreeSessionsPct = 98.99;
    expect(evaluateRelease(below, baseline, 'android', DEMO_DEFAULT_POLICY).verdict).toBe('NO_GO');

    const exact = makeHealthyRelease();
    exact.platforms.android.crashFreeSessionsPct = 99.0;
    const exactEval = evaluateRelease(exact, baseline, 'android', DEMO_DEFAULT_POLICY);
    expect(exactEval.hardBlockers.some((b) => b.ruleId === 'HB-2')).toBe(false);
  });

  it('triggers NO_GO when Smoke QA gate has a single failure', () => {
    const baseline = makeBaseline();
    const release = makeHealthyRelease();
    const smoke = release.platforms.android.qaSuites.find((s) => s.key === 'smoke')!;
    smoke.passed -= 1;
    smoke.failed += 1;

    const result = evaluateRelease(release, baseline, 'android', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('NO_GO');
    expect(result.hardBlockers.some((b) => b.ruleId === 'HB-3')).toBe(true);
  });

  it('triggers NO_GO when cold start exceeds absolute ceiling or >25% regression', () => {
    const baseline = makeBaseline();
    const release = makeHealthyRelease();
    release.platforms.android.perf.coldStartP95Ms = 3_050;
    const r1 = evaluateRelease(release, baseline, 'android', DEMO_DEFAULT_POLICY);
    expect(r1.verdict).toBe('NO_GO');
    expect(r1.hardBlockers.some((b) => b.ruleId === 'HB-5')).toBe(true);

    const release2 = makeHealthyRelease();
    baseline.platforms.android.perf.coldStartP95Ms = 1_600;
    release2.platforms.android.perf.coldStartP95Ms = 2_050; // +28.1% > 25%
    const r2 = evaluateRelease(release2, baseline, 'android', DEMO_DEFAULT_POLICY);
    expect(r2.verdict).toBe('NO_GO');
    expect(r2.hardBlockers.some((b) => b.ruleId === 'HB-5')).toBe(true);
  });

  it('results in HOLD when crash-free telemetry is null or session sample is insufficient', () => {
    const baseline = makeBaseline();
    const rNull = makeHealthyRelease();
    rNull.platforms.ios.crashFreeSessionsPct = null;
    const evalNull = evaluateRelease(rNull, baseline, 'ios', DEMO_DEFAULT_POLICY);
    expect(evalNull.verdict).toBe('HOLD');
    expect(evalNull.evidenceGaps.some((g) => g.ruleId === 'EV-1')).toBe(true);
    expect(Number.isNaN(evalNull.compositeScore)).toBe(false);

    const rLow = makeHealthyRelease();
    rLow.platforms.ios.sessions = 500;
    const evalLow = evaluateRelease(rLow, baseline, 'ios', DEMO_DEFAULT_POLICY);
    expect(evalLow.verdict).toBe('HOLD');
    expect(evalLow.evidenceGaps.some((g) => g.ruleId === 'EV-2')).toBe(true);
  });

  it('results in HOLD when mandatory QA suite has 0 executed tests (no NaN)', () => {
    const baseline = makeBaseline();
    const release = makeHealthyRelease();
    const upgrade = release.platforms.android.qaSuites.find((s) => s.key === 'upgradeMigration')!;
    upgrade.passed = 0;
    upgrade.failed = 0;
    upgrade.blocked = 0;
    upgrade.skipped = upgrade.total;

    const evalAndroid = evaluateRelease(release, baseline, 'android', DEMO_DEFAULT_POLICY);
    expect(evalAndroid.verdict).toBe('HOLD');
    expect(evalAndroid.evidenceGaps.some((g) => g.ruleId === 'EV-4')).toBe(true);
    expect(Number.isFinite(evalAndroid.compositeScore)).toBe(true);
  });

  it('prioritizes NO_GO over HOLD when both hard blocker and evidence gap exist', () => {
    const baseline = makeBaseline();
    const release = makeHealthyRelease();
    release.platforms.android.perf.coldStartP95Ms = null; // HOLD gap
    release.bugs.push({
      id: 'RL-888',
      title: 'Critical auth bypass',
      severity: 'P0',
      status: 'open',
      platforms: ['android'],
      owner: 'Sec',
      area: 'Auth',
      ageDays: 1,
      isRegression: true,
      isReleaseBlocker: true,
      affectedVersion: release.version,
      summary: 'Blocker',
      reproSteps: ['Step 1'],
    });

    const result = evaluateRelease(release, baseline, 'android', DEMO_DEFAULT_POLICY);
    expect(result.hardBlockers.length).toBeGreaterThan(0);
    expect(result.evidenceGaps.length).toBeGreaterThan(0);
    expect(result.verdict).toBe('NO_GO');
  });

  it('renormalizes weights cleanly when baseline is missing', () => {
    const release = makeHealthyRelease();
    const result = evaluateRelease(release, null, 'all', DEMO_DEFAULT_POLICY);
    const effSum = result.breakdown.reduce((s, c) => s + c.effectiveWeight, 0);
    expect(effSum).toBeCloseTo(100, 4);
    expect(result.breakdown.find((c) => c.key === 'baselineDelta')?.subScore).toBeNull();
  });

  it('deduplicates shared bugs across Android and iOS in All view', () => {
    const baseline = makeBaseline();
    const release = makeHealthyRelease();
    release.bugs.push({
      id: 'RL-SHARED',
      title: 'Shared P1 issue',
      severity: 'P1',
      status: 'open',
      platforms: ['android', 'ios'],
      owner: 'Team',
      area: 'Core',
      ageDays: 2,
      isRegression: true,
      isReleaseBlocker: false,
      affectedVersion: release.version,
      summary: 'Shared',
      reproSteps: ['Step'],
    });
    const evalAll = evaluateRelease(release, baseline, 'all', DEMO_DEFAULT_POLICY);
    const defectCat = evalAll.breakdown.find((c) => c.key === 'defectPosture')!;
    expect(defectCat.subScore).toBe(100 - DEMO_DEFAULT_POLICY.thresholds.p1OpenDeduction);
  });
});

describe('configurable policy and immutable what-if simulation', () => {
  it('responds to custom policy thresholds without mutating demo defaults', () => {
    const rc3 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.3')!;
    const baseline = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
    const strict = clonePolicy(DEMO_DEFAULT_POLICY);
    strict.thresholds.crashFreeFloorPct = 99.6; // rc.3 Android is 99.56% -> now NO_GO!

    expect(evaluateRelease(rc3, baseline, 'all', DEMO_DEFAULT_POLICY).verdict).toBe('CONDITIONAL_GO');
    expect(evaluateRelease(rc3, baseline, 'all', strict).verdict).toBe('NO_GO');
    expect(DEMO_DEFAULT_POLICY.thresholds.crashFreeFloorPct).toBe(99.0);
  });

  it('applies simulation overrides immutably and never mutates original release data', () => {
    const rc3 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.3')!;
    const baseline = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
    const originalStatus = rc3.bugs.find((b) => b.id === 'RL-412')!.status;

    const sim = {
      ...EMPTY_SIMULATION,
      bugStatusOverrides: { 'RL-412': 'resolved' as const },
    };
    const simulated = applySimulation(rc3, sim);

    expect(rc3.bugs.find((b) => b.id === 'RL-412')!.status).toBe(originalStatus);
    expect(simulated.bugs.find((b) => b.id === 'RL-412')!.status).toBe('resolved');

    const origEval = evaluateRelease(rc3, baseline, 'all', DEMO_DEFAULT_POLICY);
    const simEval = evaluateRelease(simulated, baseline, 'all', DEMO_DEFAULT_POLICY);
    expect(simEval.compositeScore).toBeGreaterThan(origEval.compositeScore);
  });

  it('generates valid Markdown and JSON export briefs', () => {
    const rc3 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.3')!;
    const baseline = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
    const evaluation = evaluateRelease(rc3, baseline, 'all', DEMO_DEFAULT_POLICY);
    const payload = buildExportPayload({
      release: rc3,
      baseline,
      scope: 'all',
      evaluation,
      policy: DEMO_DEFAULT_POLICY,
      simulationActive: true,
      simulationChangeCount: 1,
    });

    const md = generateMarkdownBrief(payload);
    expect(md).toContain('ReleaseLens Readiness Brief — v4.12.0-rc.3');
    expect(md).toContain('WHAT-IF SIMULATION ACTIVE');
    expect(md).toContain('CONDITIONAL GO');

    const parsed = JSON.parse(generateJsonBrief(payload));
    expect(parsed.dataSource).toBe('synthetic-demo');
    expect(parsed.simulationActive).toBe(true);
    expect(parsed.evaluation.verdict).toBe('CONDITIONAL_GO');
  });
});
