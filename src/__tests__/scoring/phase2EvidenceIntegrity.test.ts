import { describe, expect, it } from 'vitest';
import { SYNTHETIC_RELEASES } from '../../data/syntheticReleases';
import { DEMO_DEFAULT_POLICY } from '../../domain/scoring/policy';
import { evaluateRelease } from '../../domain/scoring/evaluateRelease';
import type { ReleaseSnapshot } from '../../types/release';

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

  it('handles undefined baseline, null list entries, and invalid releaseDate without crashing', () => {
    const release = healthyCandidate();
    release.releaseDate = 'not-a-date';
    // @ts-expect-error testing null entries
    release.bugs.push(null);
    // @ts-expect-error testing null entries
    release.complianceChecks.push(null);

    const res = evaluateRelease(release, undefined, 'all', DEMO_DEFAULT_POLICY);
    expect(res.verdict).toBe('HOLD');
    expect(res.evidenceGaps.some((g) => g.ruleId === 'EV-8')).toBe(true);
  });
});
