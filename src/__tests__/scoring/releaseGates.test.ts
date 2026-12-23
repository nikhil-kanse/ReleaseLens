import { describe, expect, it } from 'vitest';
import { SYNTHETIC_RELEASES } from '../../data/syntheticReleases';
import { getSuiteCoveragePct } from '../../domain/scoring/blockers';
import { evaluateRelease } from '../../domain/scoring/evaluateRelease';
import { DEMO_DEFAULT_POLICY } from '../../domain/scoring/policy';
import { applySimulation, EMPTY_SIMULATION } from '../../domain/scoring/simulation';
import type {
  BugItem,
  BugStatus,
  PlatformScope,
  QaSuiteKey,
  ReleaseSnapshot,
} from '../../types/release';

// Regression tests for docs/CLAUDE_REVIEW.md findings C1, C2, M1, M2, M5 and M6.
// Tests prefixed "control:" pin behaviour that must not change.

function release(id: string): ReleaseSnapshot {
  return structuredClone(SYNTHETIC_RELEASES.find((r) => r.id === id)!);
}

/** A candidate with complete, healthy evidence: GO unless a test breaks something. */
function healthyCandidate(change: (r: ReleaseSnapshot) => void = () => {}): ReleaseSnapshot {
  const r = release('v4.11.2');
  r.id = 'v4.11.3-rc.1';
  r.status = 'candidate';
  change(r);
  return r;
}

function evaluate(
  r: ReleaseSnapshot,
  scope: PlatformScope = 'android',
  baseline: ReleaseSnapshot | null = release('v4.11.0'),
) {
  const result = evaluateRelease(r, baseline, scope, DEMO_DEFAULT_POLICY);
  return {
    ...result,
    blockerIds: result.hardBlockers.map((b) => b.ruleId),
    gapIds: result.evidenceGaps.map((g) => g.ruleId),
  };
}

function suiteOf(r: ReleaseSnapshot, key: QaSuiteKey) {
  return r.platforms.android.qaSuites.find((s) => s.key === key)!;
}

function bug(overrides: Partial<BugItem>): BugItem {
  return {
    id: 'RL-900',
    title: 'Test defect',
    severity: 'P1',
    status: 'open',
    platforms: ['android'],
    owner: 'Test',
    area: 'Test',
    ageDays: 1,
    isRegression: false,
    isReleaseBlocker: false,
    affectedVersion: 'v4.11.3-rc.1',
    summary: 'Test',
    reproSteps: [],
    ...overrides,
  };
}

it.each(['android', 'ios', 'all'] as const)('control: healthy candidate is GO (%s)', (scope) => {
  expect(evaluate(healthyCandidate(), scope).verdict).toBe('GO');
});

describe('C1: every unresolved P0 blocks release', () => {
  it.each(['android', 'all'] as const)('blocks a deferred P0 (%s)', (scope) => {
    const result = evaluate(
      healthyCandidate((r) => r.bugs.push(bug({ severity: 'P0', status: 'deferred' }))),
      scope,
    );
    expect(result.verdict).toBe('NO_GO');
    expect(result.blockerIds).toContain('HB-1');
    expect(result.breakdown.find((c) => c.key === 'defectPosture')!.status).toBe('fail');
  });

  it('keeps HB-1 when a P0 is deferred through what-if simulation', () => {
    const simulated = applySimulation(release('v4.12.0-rc.1'), {
      ...EMPTY_SIMULATION,
      bugStatusOverrides: { 'RL-401': 'deferred' },
    });
    const hb1 = evaluate(simulated).hardBlockers.filter((b) => b.ruleId === 'HB-1');
    expect(hb1.flatMap((b) => b.linkedEntityIds)).toContain('RL-401');
  });

  it.each(['android', 'ios', 'all'] as const)('blocks a P0 with no platform listed (%s)', (scope) => {
    const r = healthyCandidate((c) => c.bugs.push(bug({ severity: 'P0', platforms: [] })));
    expect(evaluate(r, scope).verdict).toBe('NO_GO');
  });

  it('control: a resolved P0 does not block', () => {
    const r = healthyCandidate((c) => c.bugs.push(bug({ severity: 'P0', status: 'resolved' })));
    expect(evaluate(r).verdict).toBe('GO');
  });

  it('control: a deferred, unflagged P1 does not block', () => {
    const r = healthyCandidate((c) => c.bugs.push(bug({ status: 'deferred' })));
    expect(evaluate(r).verdict).toBe('GO');
  });
});

describe('C2: missing required evidence is HOLD', () => {
  it.each(['smoke', 'criticalFlows', 'regression', 'upgradeMigration'] as const)(
    'holds when the required %s suite is absent',
    (key) => {
      const result = evaluate(
        healthyCandidate((r) => {
          const p = r.platforms.android;
          p.qaSuites = p.qaSuites.filter((s) => s.key !== key);
        }),
      );
      expect(result.verdict).toBe('HOLD');
      expect(result.gapIds).toContain('EV-3');
    },
  );

  it('does not let a healthy platform hide a suite missing on the other', () => {
    const r = healthyCandidate((c) => {
      const p = c.platforms.android;
      p.qaSuites = p.qaSuites.filter((s) => s.key !== 'smoke');
    });
    expect(evaluate(r, 'all').verdict).toBe('HOLD');
  });

  it.each(['smoke', 'criticalFlows'] as const)('holds when gate suite %s is partly skipped', (key) => {
    const r = healthyCandidate((c) => {
      const s = suiteOf(c, key);
      s.passed -= 1;
      s.skipped += 1;
    });
    const result = evaluate(r);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-5');
  });

  it('holds when a required non-gate suite is barely executed', () => {
    const r = healthyCandidate((c) => {
      const s = suiteOf(c, 'upgradeMigration');
      s.skipped = s.total - 1;
      s.passed = 1;
    });
    expect(evaluate(r).verdict).toBe('HOLD');
  });

  it.each(['android', 'ios', 'all'] as const)('holds when no compliance records exist (%s)', (scope) => {
    const result = evaluate(healthyCandidate((r) => { r.complianceChecks = []; }), scope);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-7');
  });

  it('holds only the platform whose compliance record is missing', () => {
    const r = healthyCandidate((c) => {
      c.complianceChecks = c.complianceChecks.filter((k) => k.id !== 'CMP-2');
    });
    expect(evaluate(r, 'ios').verdict).toBe('HOLD');
    expect(evaluate(r, 'android').verdict).toBe('GO');
  });

  it('holds when a required compliance status is malformed', () => {
    const r = healthyCandidate((c) => {
      c.complianceChecks[0]!.status = undefined as never;
    });
    expect(evaluate(r).verdict).toBe('HOLD');
  });

  it('does not let a record opt out of a policy-required check', () => {
    const r = healthyCandidate((c) => {
      Object.assign(c.complianceChecks[0]!, { required: false, status: 'fail' });
    });
    expect(evaluate(r).blockerIds).toContain('HB-6');
  });

  it('control: an absent optional suite does not hold', () => {
    const r = healthyCandidate((c) => {
      const p = c.platforms.android;
      p.qaSuites = p.qaSuites.filter((s) => s.key !== 'accessibility');
    });
    expect(evaluate(r).verdict).toBe('GO');
  });

  it('control: a hard blocker still outranks missing evidence', () => {
    const r = healthyCandidate((c) => {
      c.complianceChecks = [];
      c.platforms.android.crashFreeSessionsPct = 98;
    });
    expect(evaluate(r).verdict).toBe('NO_GO');
  });
});

describe('M1: malformed telemetry is treated as missing evidence', () => {
  const perfFields = ['coldStartP95Ms', 'jankRatePct', 'peakMemoryMb', 'binarySizeMb'] as const;
  const malformed: Array<[string, unknown]> = [
    ['NaN', NaN],
    ['undefined', undefined],
    ['a string', '1200'],
    ['negative', -1],
  ];

  for (const field of perfFields) {
    it.each(malformed)(`holds when ${field} is %s`, (_label, value) => {
      const r = healthyCandidate((c) => {
        c.platforms.android.perf[field] = value as number;
      });
      const result = evaluate(r);
      expect(result.verdict).toBe('HOLD');
      expect(result.gapIds).toContain('EV-6');
      expect(Number.isFinite(result.compositeScore)).toBe(true);
    });
  }

  it.each([...malformed, ['over 100%', 120] as [string, unknown]])(
    'holds when crash-free sessions is %s',
    (_label, value) => {
      const r = healthyCandidate((c) => {
        c.platforms.android.crashFreeSessionsPct = value as number;
      });
      const result = evaluate(r);
      expect(result.verdict).toBe('HOLD');
      expect(result.gapIds).toContain('EV-1');
    },
  );

  it.each(malformed)('holds when the session count is %s', (_label, value) => {
    const r = healthyCandidate((c) => {
      c.platforms.android.sessions = value as number;
    });
    const result = evaluate(r);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-2');
  });

  it.each([
    ['NaN passed', { passed: NaN }],
    ['undefined failed', { failed: undefined as never }],
    ['negative skipped', { skipped: -1 }],
    ['NaN blockerFailures', { blockerFailures: NaN }],
    ['more results than tests', { passed: 500 }],
  ])('holds when suite counts are malformed: %s', (_label, counts) => {
    const r = healthyCandidate((c) => Object.assign(suiteOf(c, 'smoke'), counts));
    const result = evaluate(r);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-3');
  });

  it('does not mutate the release while normalizing it', () => {
    const r = healthyCandidate((c) => { c.platforms.android.perf.coldStartP95Ms = NaN; });
    const before = structuredClone(r);
    evaluate(r, 'all');
    expect(r).toEqual(before);
  });
});

describe('M2: a candidate needs a usable baseline', () => {
  it.each(['android', 'ios', 'all'] as const)('holds a candidate with no baseline (%s)', (scope) => {
    const result = evaluate(healthyCandidate(), scope, null);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-8');
  });

  it('holds instead of hiding a severe regression when the baseline is absent', () => {
    const regressed = healthyCandidate((c) => {
      c.platforms.android.perf.coldStartP95Ms = 2_390;
      c.platforms.android.perf.binarySizeMb = 90;
    });
    expect(evaluate(regressed).blockerIds).toEqual(['HB-5', 'HB-5']);
    expect(evaluate(regressed, 'android', null).verdict).toBe('HOLD');
  });

  it('rejects a candidate compared with itself', () => {
    const r = healthyCandidate();
    const result = evaluate(r, 'android', structuredClone(r));
    expect(result.verdict).toBe('HOLD');
    expect(result.baselineId).toBeNull();
  });

  it.each([
    ['coldStartP95Ms', null],
    ['coldStartP95Ms', NaN],
    ['binarySizeMb', null],
    ['binarySizeMb', 0],
  ] as const)('holds when baseline %s is %s', (field, value) => {
    const baseline = release('v4.11.0');
    baseline.platforms.android.perf[field] = value;
    const result = evaluate(healthyCandidate(), 'android', baseline);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-8');
  });

  it('control: an already released version may be viewed without a baseline', () => {
    expect(evaluate(release('v4.11.0'), 'all', null).verdict).toBe('GO');
  });
});

describe('M5: blocker flags are enforced', () => {
  it.each(['regression', 'upgradeMigration', 'accessibility'] as const)(
    'blocks on a blocker-tagged failure in %s',
    (key) => {
      const result = evaluate(healthyCandidate((r) => { suiteOf(r, key).blockerFailures = 1; }));
      expect(result.verdict).toBe('NO_GO');
      expect(result.blockerIds).toContain('HB-3');
    },
  );

  it.each(['open', 'workaround', 'deferred'] as BugStatus[])(
    'blocks on a release-blocker P1 that is %s',
    (status) => {
      const result = evaluate(
        healthyCandidate((r) => r.bugs.push(bug({ status, isReleaseBlocker: true }))),
      );
      expect(result.verdict).toBe('NO_GO');
      expect(result.hardBlockers.flatMap((b) => b.linkedEntityIds)).toEqual(['RL-900']);
    },
  );

  it('control: a resolved release blocker does not block', () => {
    const r = healthyCandidate((c) =>
      c.bugs.push(bug({ status: 'resolved', isReleaseBlocker: true })),
    );
    expect(evaluate(r).verdict).toBe('GO');
  });

  it('control: a P0 that is also flagged is reported once', () => {
    const r = healthyCandidate((c) =>
      c.bugs.push(bug({ severity: 'P0', isReleaseBlocker: true })),
    );
    expect(evaluate(r).blockerIds).toEqual(['HB-1']);
  });
});

describe('M6: blocked tests are not executed coverage', () => {
  it('excludes blocked tests from suite coverage', () => {
    const s = suiteOf(healthyCandidate(), 'regression');
    Object.assign(s, { total: 100, passed: 70, failed: 10, blocked: 20, skipped: 0 });
    expect(getSuiteCoveragePct(s)).toBe(80);
  });

  it('fails the regression coverage gate when blocked tests leave it at 80%', () => {
    const r = healthyCandidate((c) =>
      Object.assign(suiteOf(c, 'regression'), { passed: 200, failed: 0, blocked: 50, skipped: 0 }),
    );
    const result = evaluate(r);
    expect(result.verdict).toBe('NO_GO');
    expect(result.blockerIds).toContain('HB-4');
  });

  it('holds when a required suite is entirely blocked', () => {
    const r = healthyCandidate((c) => {
      const s = suiteOf(c, 'upgradeMigration');
      Object.assign(s, { passed: 0, failed: 0, blocked: s.total, skipped: 0 });
    });
    const result = evaluate(r);
    expect(result.verdict).toBe('HOLD');
    expect(result.gapIds).toContain('EV-4');
  });

  it.each([1, 46])('control: %i blocked Smoke tests still fail the gate suite', (blocked) => {
    const r = healthyCandidate((c) => {
      const s = suiteOf(c, 'smoke');
      s.passed -= blocked;
      s.blocked += blocked;
    });
    const result = evaluate(r);
    expect(result.verdict).toBe('NO_GO');
    expect(result.blockerIds).toContain('HB-3');
  });
});
