import { describe, expect, it } from 'vitest';
import { SYNTHETIC_RELEASES } from '../../data/syntheticReleases';
import { DEMO_DEFAULT_POLICY } from '../../domain/scoring/policy';
import { evaluateRelease } from '../../domain/scoring/evaluateRelease';
import { describeScoreFailures } from '../../domain/scoring/narrative';
import { normalizeRelease } from '../../domain/scoring/normalizeRelease';
import type { PlatformScope, ReleaseSnapshot } from '../../types/release';

function healthyCandidate(): ReleaseSnapshot {
  const base = structuredClone(SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!);
  base.id = 'v4.12.0-test';
  base.version = 'v4.12.0-test';
  base.status = 'candidate';
  base.releaseDate = '2026-12-20';
  return base;
}

function shippedBaseline(): ReleaseSnapshot {
  return structuredClone(SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.0')!);
}

describe('Phase 2: missing platform records', () => {
  it('produces HOLD instead of crashing when android platform record is missing', () => {
    const release = healthyCandidate();
    // @ts-expect-error testing malformed runtime input
    delete release.platforms.android;

    const result = evaluateRelease(release, shippedBaseline(), 'all', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('HOLD');
    expect(result.evidenceGaps.length).toBeGreaterThan(0);
    expect(Number.isFinite(result.compositeScore)).toBe(true);
  });

  it('produces HOLD instead of crashing when platforms object itself is missing', () => {
    const release = healthyCandidate();
    // @ts-expect-error testing malformed runtime input
    delete release.platforms;

    const result = evaluateRelease(release, shippedBaseline(), 'ios', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('HOLD');
    expect(result.evidenceGaps.length).toBeGreaterThan(0);
  });
});

describe('Phase 2: platform and severity normalization', () => {
  it('normalizes recognized case variants (Android, IOS, p0) and blocks on P0', () => {
    const release = healthyCandidate();
    release.bugs.push({
      id: 'RL-CASE-1',
      title: 'Case-variant P0',
      // @ts-expect-error testing case variant
      severity: 'p0',
      status: 'open',
      // @ts-expect-error testing case variant
      platforms: ['Android'],
      owner: 'Test',
      area: 'Core',
      ageDays: 1,
      isRegression: true,
      isReleaseBlocker: false,
      affectedVersion: release.version,
      summary: 'Test',
      reproSteps: ['Step'],
    });

    const result = evaluateRelease(release, shippedBaseline(), 'android', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('NO_GO');
    expect(result.hardBlockers.some((b) => b.ruleId === 'HB-1' && b.platform === 'android')).toBe(true);
  });

  it('never silently drops unknown platform or severity values (produces HOLD)', () => {
    const releaseBadPlat = healthyCandidate();
    releaseBadPlat.bugs.push({
      id: 'RL-BAD-PLAT',
      title: 'Unknown platform bug',
      severity: 'P1',
      status: 'open',
      // @ts-expect-error testing unknown platform
      platforms: ['web'],
      owner: 'Test',
      area: 'Core',
      ageDays: 1,
      isRegression: false,
      isReleaseBlocker: false,
      affectedVersion: releaseBadPlat.version,
      summary: 'Test',
      reproSteps: ['Step'],
    });

    const resPlat = evaluateRelease(releaseBadPlat, shippedBaseline(), 'all', DEMO_DEFAULT_POLICY);
    expect(resPlat.verdict).toBe('HOLD');

    const releaseBadSev = healthyCandidate();
    releaseBadSev.bugs.push({
      id: 'RL-BAD-SEV',
      title: 'Unknown severity bug',
      // @ts-expect-error testing unknown severity
      severity: 'P9',
      status: 'open',
      platforms: ['android'],
      owner: 'Test',
      area: 'Core',
      ageDays: 1,
      isRegression: false,
      isReleaseBlocker: false,
      affectedVersion: releaseBadSev.version,
      summary: 'Test',
      reproSteps: ['Step'],
    });

    const resSev = evaluateRelease(releaseBadSev, shippedBaseline(), 'android', DEMO_DEFAULT_POLICY);
    expect(resSev.verdict).toBe('HOLD');
  });

  it('prioritizes known unresolved P0/blocker (NO_GO) over unknown/missing evidence (HOLD)', () => {
    const release = healthyCandidate();
    release.bugs.push(
      {
        id: 'RL-BAD-PLAT',
        title: 'Unknown platform bug',
        severity: 'P1',
        status: 'open',
        // @ts-expect-error testing unknown platform
        platforms: ['web'],
        owner: 'Test',
        area: 'Core',
        ageDays: 1,
        isRegression: false,
        isReleaseBlocker: false,
        affectedVersion: release.version,
        summary: 'Test',
        reproSteps: ['Step'],
      },
      {
        id: 'RL-REAL-P0',
        title: 'Real P0 crash',
        severity: 'P0',
        status: 'open',
        platforms: ['ios'],
        owner: 'Test',
        area: 'Auth',
        ageDays: 1,
        isRegression: true,
        isReleaseBlocker: true,
        affectedVersion: release.version,
        summary: 'Test',
        reproSteps: ['Step'],
      },
    );

    const result = evaluateRelease(release, shippedBaseline(), 'all', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('NO_GO');
    expect(result.hardBlockers.some((b) => b.ruleId === 'HB-1')).toBe(true);
  });
});

describe('Phase 2: invalid candidate baselines', () => {
  it('rejects candidate baseline that is not previously shipped (status: candidate)', () => {
    const release = healthyCandidate();
    const candidateBase = healthyCandidate();
    candidateBase.id = 'v4.11.9-rc.1';
    candidateBase.version = 'v4.11.9-rc.1';
    candidateBase.releaseDate = '2026-12-01';

    const result = evaluateRelease(release, candidateBase, 'all', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('HOLD');
    expect(result.evidenceGaps.some((g) => g.ruleId === 'EV-8')).toBe(true);
  });

  it('rejects candidate baseline that is newer than the candidate release', () => {
    const release = healthyCandidate();
    release.releaseDate = '2026-11-15';
    const newerShipped = shippedBaseline();
    newerShipped.releaseDate = '2026-12-25';

    const result = evaluateRelease(release, newerShipped, 'all', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('HOLD');
    expect(result.evidenceGaps.some((g) => g.ruleId === 'EV-8')).toBe(true);
  });
});

describe('Phase 2: NO-GO explanation cites failing platform and rule', () => {
  it('cites the failing platform and ruleId in narrativeSummary', () => {
    const rc1 = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.12.0-rc.1')!;
    const base = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
    const result = evaluateRelease(rc1, base, 'all', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('NO_GO');
    expect(result.narrativeSummary).toMatch(/HB-\d/);
    expect(result.narrativeSummary.toLowerCase()).toContain('android');
  });
});

describe('Phase 2: bug status, null entries, and undefined baseline', () => {
  it('normalizes case-variant bug status (Resolved) and treats unknown status on P0 as NO_GO + EV-9', () => {
    const release = healthyCandidate();
    release.bugs.push({
      id: 'RL-RES',
      title: 'Resolved P0',
      severity: 'P0',
      // @ts-expect-error testing case variant
      status: 'Resolved',
      platforms: ['android'],
      owner: 'Test',
      area: 'Core',
      ageDays: 1,
      isRegression: false,
      isReleaseBlocker: true,
      affectedVersion: release.version,
      summary: 'Test',
      reproSteps: ['Step'],
    });
    expect(evaluateRelease(release, shippedBaseline(), 'android', DEMO_DEFAULT_POLICY).verdict).toBe('GO');

    const releaseUnknownStatus = healthyCandidate();
    releaseUnknownStatus.bugs.push({
      id: 'RL-UNK-ST',
      title: 'Unknown status P0',
      severity: 'P0',
      // @ts-expect-error testing unknown status
      status: 'triaging',
      platforms: ['android'],
      owner: 'Test',
      area: 'Core',
      ageDays: 1,
      isRegression: false,
      isReleaseBlocker: false,
      affectedVersion: releaseUnknownStatus.version,
      summary: 'Test',
      reproSteps: ['Step'],
    });
    const res = evaluateRelease(releaseUnknownStatus, shippedBaseline(), 'android', DEMO_DEFAULT_POLICY);
    expect(res.verdict).toBe('NO_GO');
    expect(res.evidenceGaps.some((g) => g.ruleId === 'EV-9')).toBe(true);
  });

  it('treats unresolved P0 on unknown platform as NO_GO overall', () => {
    const release = healthyCandidate();
    release.bugs.push({
      id: 'RL-UNK-PLAT-P0',
      title: 'P0 on unknown platform',
      severity: 'P0',
      status: 'open',
      // @ts-expect-error testing unknown platform
      platforms: ['web'],
      owner: 'Test',
      area: 'Core',
      ageDays: 1,
      isRegression: false,
      isReleaseBlocker: true,
      affectedVersion: release.version,
      summary: 'Test',
      reproSteps: ['Step'],
    });
    const res = evaluateRelease(release, shippedBaseline(), 'all', DEMO_DEFAULT_POLICY);
    expect(res.verdict).toBe('NO_GO');
    expect(res.hardBlockers.some((b) => b.ruleId === 'HB-1')).toBe(true);
  });

  it('treats an undefined baseline as no baseline', () => {
    const res = evaluateRelease(healthyCandidate(), undefined, 'all', DEMO_DEFAULT_POLICY);
    expect(res.verdict).toBe('HOLD');
    expect(res.evidenceGaps.some((g) => g.ruleId === 'EV-8')).toBe(true);
  });
});

// Regression tests for the must-fix items in docs/PHASE2_REVIEW.md.

// Malformed input is untyped by nature, so these helpers edit the snapshots as plain data.
type Edit = (data: any) => void;
const noEdit: Edit = () => {};

function evaluateWith(editRelease: Edit, editBaseline: Edit = noEdit, scope: PlatformScope = 'all') {
  const release = healthyCandidate();
  const baseline = shippedBaseline();
  editRelease(release);
  editBaseline(baseline);
  return evaluateRelease(release, baseline, scope, DEMO_DEFAULT_POLICY);
}
type Result = ReturnType<typeof evaluateWith>;
const blockerIds = (r: Result) => [...new Set(r.hardBlockers.map((b) => b.ruleId))];
const gapIds = (r: Result) => [...new Set(r.evidenceGaps.map((g) => g.ruleId))];

const addBug =
  (fields: object): Edit =>
  (r) =>
    r.bugs.push({
      ...structuredClone(SYNTHETIC_RELEASES[0]!.bugs[0]!),
      id: 'RL-X',
      severity: 'P1',
      status: 'open',
      platforms: ['android'],
      isReleaseBlocker: false,
      ...fields,
    });

const UNREADABLE: Array<[string, string, Edit]> = [
  ['bug list missing', 'EV-9', (r) => delete r.bugs],
  ['bug list null', 'EV-9', (r) => (r.bugs = null)],
  ['bug list not a list', 'EV-9', (r) => (r.bugs = { 0: 'RL-1' })],
  ['null bug entry', 'EV-9', (r) => r.bugs.push(null)],
  ['text bug entry', 'EV-9', (r) => r.bugs.push('RL-1 P0 crash')],
  ['bug without a release-blocker flag', 'EV-9', addBug({ severity: 'P2', isReleaseBlocker: undefined })],
  ['null QA suite entry', 'EV-3', (r) => r.platforms.ios.qaSuites.push(null)],
  ['text QA suite entry', 'EV-3', (r) => r.platforms.ios.qaSuites.push('smoke')],
  ['QA suite entry with a NaN key', 'EV-3', (r) => (r.platforms.ios.qaSuites.at(-1).key = NaN)],
  ['null compliance entry', 'EV-7', (r) => r.complianceChecks.push(null)],
  [
    'failed compliance check on an unknown platform',
    'EV-7',
    (r) => r.complianceChecks.push({ id: 'CMP-9', label: 'Extra', platform: 'web', required: true, status: 'fail', details: '' }),
  ],
  ['trend list missing', 'EV-6', (r) => delete r.platforms.ios.trendHistory],
  ['null trend entry', 'EV-6', (r) => r.platforms.ios.trendHistory.push(null)],
  ['empty trend entry', 'EV-6', (r) => r.platforms.ios.trendHistory.push({})],
  ['trend entry with a NaN metric', 'EV-6', (r) => (r.platforms.ios.trendHistory[0].jankRatePct = NaN)],
];

describe('Phase 2 must-fix: unreadable data is HOLD, never GO or a crash', () => {
  it('control: the untouched candidate is GO', () => {
    const result = evaluateWith(noEdit);
    expect(result.verdict).toBe('GO');
    expect(result.evidenceGaps).toEqual([]);
  });

  it.each(UNREADABLE)('%s -> HOLD (%s)', (_name, ruleId, edit) => {
    const result = evaluateWith(edit);
    expect(result.verdict).toBe('HOLD');
    expect(gapIds(result)).toEqual([ruleId]);
    expect(Number.isFinite(result.compositeScore)).toBe(true);
  });

  it.each(UNREADABLE)('%s stays HOLD when the data was already normalized (%s)', (_name, ruleId, edit) => {
    const release = healthyCandidate();
    edit(release);
    const once = normalizeRelease(release);
    const result = evaluateRelease(once, shippedBaseline(), 'all', DEMO_DEFAULT_POLICY);
    expect(result.verdict).toBe('HOLD');
    expect(gapIds(result)).toEqual([ruleId]);
  });

  it.each(UNREADABLE.filter(([name]) => !name.startsWith('bug list')))(
    'a known P0 still gives NO-GO with: %s',
    (_name, _ruleId, edit) => {
      const result = evaluateWith((r) => {
        addBug({ severity: 'P0' })(r);
        edit(r);
      });
      expect(result.verdict).toBe('NO_GO');
      expect(blockerIds(result)).toEqual(['HB-1']);
    },
  );

  it.each([
    ['a platform case variant', { platform: 'iOS', required: true }],
    ['no required flag', { platform: 'ios' }],
  ])('a failed compliance check with %s is NO-GO', (_name, fields) => {
    const result = evaluateWith((r) =>
      r.complianceChecks.push({ id: 'CMP-9', label: 'Extra', status: 'fail', details: '', ...fields }),
    );
    expect(result.verdict).toBe('NO_GO');
    expect(blockerIds(result)).toEqual(['HB-6']);
  });

  it('unreadable entries in the baseline do not crash the evaluation', () => {
    const result = evaluateWith(noEdit, (b) => {
      b.bugs = [null];
      b.complianceChecks = [null];
      b.platforms.ios.qaSuites.push(null);
      b.platforms.ios.trendHistory.push(null);
    });
    expect(result.verdict).toBe('GO');
  });
});

describe('Phase 2 must-fix: blockers on an unknown platform', () => {
  const statuses = ['open', 'workaround', 'deferred'];
  it.each(statuses)('%s P0 on an unknown platform is NO-GO', (status) => {
    const result = evaluateWith(addBug({ severity: 'P0', status, platforms: ['web'] }));
    expect(result.verdict).toBe('NO_GO');
    expect(blockerIds(result)).toEqual(['HB-1']);
  });

  it.each(statuses)('%s release blocker on an unknown platform is NO-GO', (status) => {
    const result = evaluateWith(addBug({ isReleaseBlocker: true, status, platforms: ['web'] }));
    expect(result.verdict).toBe('NO_GO');
    expect(blockerIds(result)).toEqual(['HB-1']);
  });

  it('an ordinary bug on an unknown platform is only HOLD', () => {
    const result = evaluateWith(addBug({ platforms: ['web'] }));
    expect(result.verdict).toBe('HOLD');
    expect(gapIds(result)).toEqual(['EV-9']);
  });
});

describe('Phase 2 must-fix: baseline eligibility', () => {
  const INVALID_DATES = [undefined, null, '', 'not-a-date', '12/25/2025', '2025-13-01', '2026-02-29', '2026-02-31', '2026-04-31', 1_760_000_000_000];

  it.each(INVALID_DATES)('rejects a baseline dated %s', (releaseDate) => {
    const result = evaluateWith(noEdit, (b) => (b.releaseDate = releaseDate));
    expect(result.baselineId).toBeNull();
    expect(result.verdict).toBe('HOLD');
    expect(gapIds(result)).toEqual(['EV-8']);
  });

  // 2027-02-31 sorts after the baseline date, so only the calendar check can reject it.
  it.each([...INVALID_DATES, '2027-02-31'])('rejects any baseline for a candidate dated %s', (releaseDate) => {
    const result = evaluateWith((r) => (r.releaseDate = releaseDate));
    expect(result.baselineId).toBeNull();
    expect(result.verdict).toBe('HOLD');
    expect(gapIds(result)).toEqual(['EV-8']);
  });

  it.each(['2027-02-31', 'not-a-date', undefined])(
    'an already released version dated %s is HOLD, with or without a baseline',
    (releaseDate) => {
      const release = healthyCandidate();
      release.status = 'released';
      release.releaseDate = releaseDate as string;
      for (const baseline of [null, shippedBaseline()]) {
        const result = evaluateRelease(release, baseline, 'all', DEMO_DEFAULT_POLICY);
        expect(result.verdict).toBe('HOLD');
        expect(gapIds(result)).toEqual(['EV-8']);
      }
    },
  );

  it.each(['2024-02-29', '2026-12-20'])('control: accepts a baseline dated %s', (releaseDate) => {
    const result = evaluateWith(noEdit, (b) => (b.releaseDate = releaseDate));
    expect(result.baselineId).toBe('v4.11.0');
    expect(result.verdict).toBe('GO');
  });

  it('never compares a released version with itself', () => {
    const released = SYNTHETIC_RELEASES.find((r) => r.id === 'v4.11.2')!;
    const result = evaluateRelease(released, released, 'all', DEMO_DEFAULT_POLICY);
    expect(result.baselineId).toBeNull();
    expect(gapIds(result)).toEqual(['EV-8']);
  });

  it('does not let an ineligible baseline hide a severe regression in a released version', () => {
    const release = healthyCandidate();
    release.status = 'released';
    release.platforms.android.perf.coldStartP95Ms = 2_390;
    const baseline = shippedBaseline();
    baseline.releaseDate = '2026-02-31';
    expect(evaluateRelease(release, baseline, 'all', DEMO_DEFAULT_POLICY).verdict).toBe('HOLD');
  });
});

describe('Phase 2 must-fix: score-based NO-GO explanation', () => {
  const weaken =
    (platform: 'android' | 'ios'): Edit =>
    (r) => {
      r.platforms[platform].crashFreeSessionsPct = 99;
      r.platforms[platform].perf.jankRatePct = 6;
      r.platforms[platform].perf.peakMemoryMb = 650;
      for (let i = 0; i < 6; i++) addBug({ id: `RL-${platform}-${i}`, platforms: [platform] })(r);
    };

  it.each([
    ['android', 'Android', 'iOS'],
    ['ios', 'iOS', 'Android'],
  ] as const)('names %s, its own score and the threshold', (platform, label, healthy) => {
    for (const scope of ['all', platform] as const) {
      const result = evaluateWith(weaken(platform), noEdit, scope);
      const failing = result.platformEvaluations?.[platform] ?? result;
      expect(result.verdict).toBe('NO_GO');
      expect(result.hardBlockers).toEqual([]);
      const expected = `${label} score (${Math.round(failing.compositeScore)}/100)`;
      for (const text of [result.narrativeSummary, result.verdictReason]) {
        expect(text).toContain(expected);
        expect(text).toContain('minimum of 70');
        expect(text).not.toContain(healthy);
      }
    }
  });

  it('names both platforms when both fail', () => {
    const result = evaluateWith((r) => {
      weaken('android')(r);
      weaken('ios')(r);
    });
    const { android, ios } = result.platformEvaluations!;
    for (const text of [result.narrativeSummary, result.verdictReason]) {
      expect(text).toContain(`Android score (${Math.round(android.compositeScore)}/100)`);
      expect(text).toContain(`iOS score (${Math.round(ios.compositeScore)}/100)`);
    }
  });

  it.each([
    [69.96, '69.9'],
    [69.5, '69.5'],
    [69.4, '69'],
  ])('never shows a failing score rounded up to the threshold: %s', (compositeScore, shown) => {
    expect(describeScoreFailures([{ platform: 'ios', compositeScore, breakdown: [] }], 70)).toBe(
      `iOS score (${shown}/100) below the minimum of 70`,
    );
  });
});
