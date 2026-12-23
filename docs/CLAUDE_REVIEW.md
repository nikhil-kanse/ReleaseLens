# Independent Baseline Review: ReleaseLens

| | |
| :--- | :--- |
| **Baseline commit** | `7f2a8dc864a225543bdc502824712889214f8535` ("Initial ReleaseLens implementation by Antigravity") |
| **Review date** | 2026-12-23 |
| **Reviewer** | Claude Code (AI review; not human-verified) |
| **Models used** | Claude Opus 5.5 (`claude-opus-5-5`), then Claude Opus 5.6 (`claude-opus-5-6`) |
| **Scope** | Architecture, scoring, simulation, code quality, UI/UX and accessibility, tests, security |
| **Source changes** | None |

**Model split:** Opus 5.5 did the first pass: docs, types, `policy.ts`, `curves.ts`, and the first test, typecheck, build and audit run. The session then switched to Opus 5.6, which read the rest of the source, wrote and ran the probes, produced all the findings, and re-ran the checks recorded here.

## 1. Verdict

**ReleaseLens is well structured and works as a synthetic demo, but it is not safe for real release decisions yet.** An unresolved P0 or missing QA evidence can still produce `GO`.

**Keep the architecture; no rewrite is needed.** The scoring engine is pure, typed and separate from the UI, and `NO-GO` correctly outranks `HOLD`. The main weakness is that the engine trusts its input to be complete and valid.

## 2. Check results

| Check | Command | Result |
| :--- | :--- | :--- |
| Unit tests | `npx vitest run` | 19/19 pass, in 1 file |
| Typecheck | `npx tsc --noEmit` | 0 errors |
| Build | `npx vite build --outDir <temp>` | Passes, with a chunk-size warning: JS 774.83 kB (219.12 kB gzipped) |
| Dependency audit | `npm audit` (including dev) | 0 vulnerabilities |

Environment: Node v24.15.0, npm 11.12.1, macOS. The test count and bundle sizes match `docs/WALKTHROUGH.md`, apart from 0.01 kB in the gzipped CSS.

**Method and limits**

- Findings labelled "verified" come from a probe (section 8) or directly from the cited code.
- Unless noted, engine probes change one thing in a healthy v4.11.2 release, with baseline v4.11.0 and Android scope.
- UI probes ran in jsdom. No real browser, screen reader or performance profiling was used.
- Line numbers refer to the baseline commit.

**Severity:** *Critical* means a wrong `GO` in a core gate. *Major* means misleading output, a bypassed rule or a significant gap. *Minor* means limited impact.

## 3. Verified defects

### Critical

#### C1. Deferring a P0 clears the hard gate

- **Location:** `src/domain/scoring/blockers.ts:27-29`, `50-52`
- **Evidence:** A P0 marked `deferred` gives `GO` (90.5); the same bug marked `open` gives `NO-GO`. Simulating "Deferred" on rc.1's P0 removes HB-1, although rc.1 stays `NO-GO` because of its other blockers.
- **Impact:** Contradicts HB-1, "Unresolved P0 defect". The drawer says "deferred with waiver", but no waiver is recorded.
- **Fix:** Treat every P0 that is not `resolved` as blocking, or require a waiver with approver and reason.

#### C2. Missing evidence can pass as GO

- **Location:** `src/domain/scoring/blockers.ts:136-198`, `281-305`
- **Evidence:** Each of these returns `GO`: Smoke suite absent; Regression suite absent; only Accessibility reported; 1 of 46 Smoke tests executed; no compliance checks at all ("All" scope).
- **Impact:** The engine only checks the records it receives, so a failed upload looks like a pass. This breaks the documented `HOLD` rules.
- **Fix:** List required suites and checks in the policy, raise a gap for each absent one, and add a minimum coverage for gate suites.

### Major

#### M1. Malformed telemetry passes or crashes

- **Location:** `src/domain/scoring/blockers.ts:81`, `91-92`, `204-220`; `src/domain/scoring/scoreCategories.ts:169`
- **Evidence:** Cold start as `NaN` or `undefined` gives `GO`, as does `NaN` sessions. An `undefined` jank rate throws, and there is no error boundary.
- **Impact:** The fixtures do not trigger this, but a real API could.
- **Fix:** Validate data at the provider boundary and treat non-finite values as missing.

#### M2. Having no baseline silently skips the regression gates

- **Location:** `src/domain/scoring/blockers.ts:221-266`; `src/App.tsx:44-49`, `83-85`
- **Evidence:** Cold start +36% and binary size +58% give `NO-GO` with a baseline, but `GO` (89.2) without one. Switching rc.3 → v4.11.2 → rc.3 drops the baseline and raises rc.3 from 85 to 87. `?release=v4.11.2` compares the release with itself while the selector shows "None".
- **Impact:** A severe regression can go unnoticed after ordinary navigation.
- **Fix:** Raise an evidence gap when there is no baseline, restore a valid default, and reject self-comparison.

#### M3. The "explainable" breakdown does not add up to the score

- **Location:** `src/domain/scoring/evaluateRelease.ts:297-315`
- **Evidence ("All" scope):**

| Release | Score shown | Breakdown total |
| :--- | :---: | :---: |
| v4.12.0-rc.3 | 84.5 | 82.5 |
| v4.12.0-rc.2 | 90.1 | 86.5 |
| v4.12.0-rc.1 | 66.8 | 57.4 |

- **Impact:** The score averages the two platform scores, while the breakdown rescores merged data. This undermines FR-3.
- **Fix:** Derive the "All" breakdown from the two platform breakdowns.

#### M4. KPI cards hide a failing platform in "All" scope

- **Location:** `src/components/metrics/KpiStrip.tsx:28-32`, `75-107`
- **Evidence:** Crash-free shows "Healthy" for rc.2 although Android has too few sessions (EV-2). For rc.1 it shows "Watch" although Android fails HB-2, and cold start also shows "Watch" despite HB-5.
- **Impact:** The cards contradict the verdict and the rule that a healthy platform cannot mask a failing one.
- **Fix:** Use the worst platform status, taken from the engine's findings.

#### M5. Blocker flags are ignored

- **Location:** `src/domain/scoring/blockers.ts:164`; `src/components/scoring/ScoringRulesView.tsx:43`
- **Evidence:** Blocker failures in Regression and Upgrade still give `GO`, although the rules page says "any blocker-tagged test failure" forces `NO-GO`. A P1 with a workaround and `isReleaseBlocker: true` also gives `GO`.
- **Impact:** Items explicitly tagged as blockers do not block.
- **Fix:** Enforce both flags, or correct the rule text and remove the unused flag.

#### M6. Blocked tests count as executed

- **Location:** `src/domain/scoring/blockers.ts:11-13`
- **Evidence:** 200 passed and 50 blocked counts as 100% coverage and clears the 95% gate (result: `CONDITIONAL GO`).
- **Impact:** Tests that never produced a result satisfy the coverage gate.
- **Fix:** Exclude blocked tests from coverage, or document the definition.

#### M7. Policy inputs can disable gates

- **Location:** `src/components/scoring/ScoringRulesView.tsx:136-152`, `251-260`
- **Evidence:** Clearing the crash-free floor sets it to 0 and removes HB-2. Typing −50 is accepted. A conditional minimum above the GO minimum, or all-zero weights, produces misleading `NO-GO`s.
- **Impact:** Ordinary editing can switch off a hard gate without warning.
- **Fix:** Keep a draft value, check ranges and cross-field rules, and apply only valid policies.

#### M8. Exports do not say what was simulated

- **Location:** `src/utils/exportBrief.ts:42-65`, `78-83`
- **Evidence:** After simulating RL-412 as resolved, the exports give only a count of 1 override. Neither names it.
- **Impact:** A shared brief cannot be audited or reproduced.
- **Fix:** Include each override with its original and simulated value, plus the original verdict and score.

#### M9. The bug drawer does not manage focus

- **Location:** `src/components/ui/primitives.tsx:216-254`
- **Evidence:** On opening, focus stays on the table row behind the `aria-modal` dialog. The code has no focus trap or focus return.
- **Impact:** Keyboard and screen-reader users are left outside the dialog.
- **Fix:** Use a native `<dialog>` or an accessible dialog component.

#### M10. Tests miss the risky paths

- **Location:** `src/__tests__/scoring/scoringEngine.test.ts`
- **Evidence:** There are no component, hook or App tests, although React Testing Library is installed. HB-4, the binary-size gate, EV-3, EV-5, EV-6, EV-7 and compliance overrides have no direct assertions.
- **Impact:** None of the defects above is caught.
- **Fix:** Add table-driven tests for every rule and boundary, plus UI tests for the main flows.

### Minor

| Finding | Location | Evidence and impact | Fix |
| :--- | :--- | :--- | :--- |
| False "Copied" message | `src/App.tsx:158-163`, `src/components/layout/TopBar.tsx:83-90` | Shows success even with no clipboard API | Await the result and show errors |
| Low contrast | `src/index.css:20-45`, `62`, `69` | Light amber 3.07:1, cyan 3.54:1, green 3.58:1, red 4.28:1; muted text on subtle backgrounds 4.34:1 (light) and 4.36:1 (dark). WCAG AA needs 4.5:1 for small text | Adjust the tokens |
| Missing control states | `src/components/layout/TopBar.tsx:124-177`, `src/components/bugs/BugDetailDrawer.tsx:105` | No `aria-expanded`, `aria-current` or `aria-pressed`; the export button has no name on small screens | Add ARIA states and a label |
| External font requests | `index.html:7-12` | Calls Google Fonts despite the "zero backend or external APIs" footer | Self-host the fonts |
| Inconsistent sort | `src/components/bugs/BugsTableCard.tsx:39` | Two resolved bugs each sort after the other | Compare resolved state, then age |
| Hard-coded QA limits | `src/components/metrics/KpiStrip.tsx:90-92` | The 94/97 limits ignore the policy | Move them into the policy |
| Unused simulation and data fields | `src/types/release.ts:95`, `104` | `crashFreeOverrides` has no UI; `resolvedBugIdsSincePrior` is never read | Wire up or remove |
| Outdated documentation | `docs/WALKTHROUGH.md` (section 4), `src/data/syntheticReleases.ts:9` | Lists Escape not closing the export menu as a limitation (it closed in jsdom); calls rc.1 iOS healthy (it is `NO-GO` through HB-6) | Correct both |

## 4. Suggestions (not defects)

- **Major – data provider:** `src/data/dataProvider.ts` is synchronous and `src/App.tsx` imports the synthetic provider directly. A real API would need UI changes, despite the comment there. Inject an async provider with loading and error states.
- **Major – CI:** There is no CI or linting. Run typecheck, tests, build and audit on every PR.
- **Minor – cross-platform p95:** `src/domain/scoring/evaluateRelease.ts:180` averages p95 values, which is not a true p95. Show the platforms separately or use the worst.
- **Minor – scoring curves:** Changing cold-start or crash-free thresholds moves gates and warnings but not the score. Link them or explain this in the UI.
- **Minor – performance:** Lazy-load the charts and secondary tabs.
- **Minor – maintainability:** Share the scope-selection logic repeated in `KpiStrip`, `QaSuitesCard` and `ComparisonMatrixCard`.
- **Minor – security:** No unsafe HTML rendering was found. Add a Content Security Policy before hosting.

## 5. Requirements check

| Requirement | Status | Note |
| :--- | :--- | :--- |
| FR-1 Release and baseline selector | Met | Baseline handling defects are in M2 |
| FR-2 Platform scope filter | Partly met | M4 |
| FR-3 Explainable recommendation | Partly met | C1, C2, M3 |
| FR-4 Crash-free KPI and trend | Met | "All" scope status is covered by M4 |
| FR-5 QA rates and coverage | Met | Coverage definition is covered by M6 |
| FR-6 Bug table and drawer | Met | Accessibility is covered by M9 |
| FR-7 Performance trends | Met | |
| FR-8 Release comparison | Met | |
| FR-9 Configurable rules | Partly met | M7; only 6 thresholds are editable |
| FR-10 Export brief | Partly met | M8 |
| FR-11 Non-mutating simulation | Met | Fixtures unchanged in the probe |

"Met" is based on code review and existing tests, except FR-11, which was also probed.

## 6. Prioritized improvements

1. **Gate correctness:** C1, C2, M1, M2, M5 and M6, each with regression tests.
2. **Trustworthy output:** M3, M4, M7 and M8.
3. **Accessibility, UI tests and CI:** M9, M10 and the minor items.
4. **Before real data:** async provider, error handling and bundle splitting.

## 7. Open decisions

- **Can a P0 ever be waived?** Recommendation: no for now, because there is nowhere to record an approval.
- **Do blocked tests count towards coverage?** Recommendation: no.

No fixes had been approved or implemented when this document was written.

## 8. Reproduced probes

The probes were consolidated and re-run in full for this document. They print observed behaviour rather than asserting it, so a passing run does not mean the behaviour is correct.

**Correction:** the review first delivered in chat gave the M2 cold-start regression as +33%. The probe uses 1,760 → 2,390 ms, which is +36%. The finding is unchanged.

### How to run

Check out the baseline with dependencies installed. Save the four files below in an empty directory outside the repository, then run this from that directory:

```sh
export REPO=/path/to/ReleaseLens
ln -s "$REPO/node_modules" node_modules
npx vitest run --config vitest.config.mjs --reporter=verbose 2>/dev/null | grep '^PROBE'
node contrast.mjs
```

### Engine output

```text
PROBE control | unmodified: GO 90.5 HB=[] EV=[]
PROBE C1 | P0 open: NO_GO 80.5 HB=[HB-1] EV=[]
PROBE C1 | P0 workaround: NO_GO 80.5 HB=[HB-1] EV=[]
PROBE C1 | P0 deferred: GO 90.5 HB=[] EV=[]
PROBE C1 | rc.1 Android, RL-401 simulated deferred: NO_GO 44.2 HB=[HB-2,HB-3,HB-5,HB-6] EV=[]
PROBE C2 | Smoke suite absent: GO 90.3 HB=[] EV=[]
PROBE C2 | Regression suite absent: GO 91.1 HB=[] EV=[]
PROBE C2 | only Accessibility reported: GO 88.7 HB=[] EV=[]
PROBE C2 | Smoke 1/46 executed: GO 89.7 HB=[] EV=[]
PROBE C2 | no compliance checks (All): GO 93.6 HB=[] EV=[]
PROBE M1 | cold start NaN: GO 85.5 HB=[] EV=[]
PROBE M1 | cold start undefined: GO 85.5 HB=[] EV=[]
PROBE M1 | sessions NaN: GO 90.5 HB=[] EV=[]
PROBE M1 | crash-free NaN: NO_GO 62.7 HB=[] EV=[]
PROBE M1 | jank undefined: THROWS Cannot read properties of undefined (reading 'toFixed')
PROBE M2 | cold start 1760->2390 ms, size 56.8->90 MB, with baseline: NO_GO 85.5 HB=[HB-5,HB-5] EV=[]
PROBE M2 | same values, no baseline: GO 89.2 HB=[] EV=[]
PROBE M3 | v4.12.0-rc.3: score 84.5, breakdown total 82.5
PROBE M3 | v4.12.0-rc.2: score 90.1, breakdown total 86.5
PROBE M3 | v4.12.0-rc.1: score 66.8, breakdown total 57.4
PROBE M5 | blockerFailures: 3 Regression, 2 Upgrade: GO 90.5 HB=[] EV=[]
PROBE M5 | P1 workaround with isReleaseBlocker: GO 88.9 HB=[] EV=[]
PROBE M6 | Regression 200 passed, 50 blocked: CONDITIONAL_GO 75.8 HB=[] EV=[]
PROBE M7 | rc.3 Android, GO min 70 / conditional min 84: NO_GO 75.7 HB=[] EV=[]
PROBE M7 | v4.11.2 All, all weights 0: NO_GO 0.0 HB=[] EV=[]
PROBE M8 | export names RL-412: JSON false / Markdown false
PROBE FR-11 | fixtures unchanged after simulation: true
PROBE curves | rc.3 Android score, default vs moved thresholds: 75.7 vs 75.7
```

### UI output

```text
PROBE M2 | rc.3 score 85 -> 87 after rc.3 -> v4.11.2 -> rc.3; ?release=v4.12.0-rc.3&baseline=none&platform=all&tab=overview
PROBE M2 | self-baseline: selector "None (No baseline)", card "v4.11.2 compared against baseline v4.11.2"
PROBE M4 | v4.12.0-rc.2 All: crash-free "Healthy", cold start "Missing"
PROBE M4 | v4.12.0-rc.1 All: crash-free "Watch", cold start "Watch"
PROBE M7 | floor 99: HB-2 present true
PROBE M7 | floor typed "": becomes 0, HB-2 present false
PROBE M7 | floor typed "-50": becomes -50, HB-2 present false
PROBE M9 | focus inside dialog: false (on TR)
PROBE minor | export button aria-expanded=null, aria-label=null
PROBE minor | section tab aria-current=null
PROBE minor | clipboard API undefined, "Copied" shown: true
PROBE minor | Escape closes export menu: true
```

### Contrast output

```text
PROBE contrast | light amber on amber tint: 3.07:1
PROBE contrast | light green on green tint: 3.58:1
PROBE contrast | light cyan on cyan tint: 3.54:1
PROBE contrast | light red on red tint: 4.28:1
PROBE contrast | light muted on subtle: 4.34:1
PROBE contrast | dark muted on subtle: 4.36:1
```

### Probe source

<details>
<summary><code>vitest.config.mjs</code></summary>

```js
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  cacheDir: './.cache',
  plugins: [react()],
  resolve: { alias: { '@repo': `${process.env.REPO}/src` } },
  server: { fs: { strict: false } },
  test: { globals: true, environment: 'jsdom', css: false, include: ['*.probe.{ts,tsx}'] },
});
```

</details>

<details>
<summary><code>engine.probe.ts</code></summary>

```ts
import { it } from 'vitest';
import { SYNTHETIC_RELEASES as R } from '@repo/data/syntheticReleases';
import { DEMO_DEFAULT_POLICY as P, clonePolicy } from '@repo/domain/scoring/policy';
import { evaluateRelease as ev } from '@repo/domain/scoring/evaluateRelease';
import { applySimulation, EMPTY_SIMULATION } from '@repo/domain/scoring/simulation';
import { buildExportPayload, generateJsonBrief, generateMarkdownBrief } from '@repo/utils/exportBrief';

const get = (id: string): any => structuredClone(R.find((r) => r.id === id)!);
const log = (id: string, ...a: unknown[]) => console.log(`PROBE ${id} |`, ...a);
const fmt = (e: any) =>
  `${e.verdict} ${e.compositeScore.toFixed(1)} HB=[${e.hardBlockers.map((b: any) => b.ruleId)}] EV=[${e.evidenceGaps.map((g: any) => g.ruleId)}]`;
/** Mutate a clone of healthy v4.11.2 and evaluate it (default: Android, baseline v4.11.0). */
const healthy = (id: string, label: string, f: (r: any) => void, scope: any = 'android', base: any = get('v4.11.0')) => {
  const r = get('v4.11.2');
  f(r);
  try { log(id, `${label}: ${fmt(ev(r, base, scope, P))}`); } catch (e: any) { log(id, `${label}: THROWS ${e.message}`); }
};
const suite = (r: any, key: string) => r.platforms.android.qaSuites.find((s: any) => s.key === key);
const keep = (f: (key: string) => boolean) => (r: any) => {
  r.platforms.android.qaSuites = r.platforms.android.qaSuites.filter((s: any) => f(s.key));
};
const policy = (f: (p: any) => void) => { const p = clonePolicy(P); f(p); return p; };

it('engine probes', () => {
  const [rc3, rc2, rc1, v4112] = ['v4.12.0-rc.3', 'v4.12.0-rc.2', 'v4.12.0-rc.1', 'v4.11.2'].map(get);
  const p0 = (status: string) => (r: any) => r.bugs.push({ ...rc1.bugs[0], status });

  healthy('control', 'unmodified', () => {});
  for (const s of ['open', 'workaround', 'deferred']) healthy('C1', `P0 ${s}`, p0(s));
  const deferred = applySimulation(rc1, { ...EMPTY_SIMULATION, bugStatusOverrides: { 'RL-401': 'deferred' } });
  log('C1', 'rc.1 Android, RL-401 simulated deferred:', fmt(ev(deferred, v4112, 'android', P)));

  healthy('C2', 'Smoke suite absent', keep((k) => k !== 'smoke'));
  healthy('C2', 'Regression suite absent', keep((k) => k !== 'regression'));
  healthy('C2', 'only Accessibility reported', keep((k) => k === 'accessibility'));
  healthy('C2', 'Smoke 1/46 executed', (r) => { const s = suite(r, 'smoke'); s.passed = 1; s.skipped = s.total - 1; });
  healthy('C2', 'no compliance checks (All)', (r) => { r.complianceChecks = []; }, 'all');

  healthy('M1', 'cold start NaN', (r) => { r.platforms.android.perf.coldStartP95Ms = NaN; });
  healthy('M1', 'cold start undefined', (r) => { delete r.platforms.android.perf.coldStartP95Ms; });
  healthy('M1', 'sessions NaN', (r) => { r.platforms.android.sessions = NaN; });
  healthy('M1', 'crash-free NaN', (r) => { r.platforms.android.crashFreeSessionsPct = NaN; });
  healthy('M1', 'jank undefined', (r) => { delete r.platforms.android.perf.jankRatePct; });

  const regress = (r: any) => { r.platforms.android.perf.coldStartP95Ms = 2390; r.platforms.android.perf.binarySizeMb = 90; };
  healthy('M2', 'cold start 1760->2390 ms, size 56.8->90 MB, with baseline', regress);
  healthy('M2', 'same values, no baseline', regress, 'android', null);

  for (const r of [rc3, rc2, rc1]) {
    const e = ev(r, v4112, 'all', P);
    log('M3', `${r.id}: score ${e.compositeScore.toFixed(1)}, breakdown total ${e.breakdown.reduce((s, c) => s + c.weightedPoints, 0).toFixed(1)}`);
  }

  healthy('M5', 'blockerFailures: 3 Regression, 2 Upgrade', (r) => { suite(r, 'regression').blockerFailures = 3; suite(r, 'upgradeMigration').blockerFailures = 2; });
  healthy('M5', 'P1 workaround with isReleaseBlocker', (r) => r.bugs.push({ ...rc1.bugs[1], status: 'workaround', isReleaseBlocker: true }));
  healthy('M6', 'Regression 200 passed, 50 blocked', (r) => Object.assign(suite(r, 'regression'), { passed: 200, failed: 0, blocked: 50, skipped: 0 }));

  log('M7', 'rc.3 Android, GO min 70 / conditional min 84:', fmt(ev(rc3, v4112, 'android', policy((p) => { p.thresholds.goMinScore = 70; p.thresholds.conditionalMinScore = 84; }))));
  log('M7', 'v4.11.2 All, all weights 0:', fmt(ev(v4112, get('v4.11.0'), 'all', policy((p) => { for (const k in p.weights) p.weights[k] = 0; }))));

  const sim = applySimulation(rc3, { ...EMPTY_SIMULATION, bugStatusOverrides: { 'RL-412': 'resolved' } });
  const payload = buildExportPayload({ release: sim, baseline: v4112, scope: 'all', evaluation: ev(sim, v4112, 'all', P), policy: P, simulationActive: true, simulationChangeCount: 1 });
  log('M8', 'export names RL-412: JSON', generateJsonBrief(payload).includes('RL-412'), '/ Markdown', generateMarkdownBrief(payload).includes('RL-412'));

  const before = JSON.stringify(R);
  applySimulation(R[0]!, { bugStatusOverrides: { 'RL-412': 'resolved' }, complianceOverrides: { 'CMP-1': 'fail' }, crashFreeOverrides: { android: 90 } });
  log('FR-11', 'fixtures unchanged after simulation:', before === JSON.stringify(R));
  const moved = policy((p) => { p.thresholds.crashFreeWarnPct = 99.95; p.thresholds.coldStartTargetMs = 1000; p.thresholds.coldStartCeilingMs = 2200; });
  log('curves', 'rc.3 Android score, default vs moved thresholds:', ev(rc3, v4112, 'android', P).compositeScore.toFixed(1), 'vs', ev(rc3, v4112, 'android', moved).compositeScore.toFixed(1));
});
```

</details>

<details>
<summary><code>ui.probe.tsx</code></summary>

```tsx
import { afterEach, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '@repo/App';

(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
afterEach(cleanup);
const log = (id: string, ...a: unknown[]) => console.log(`PROBE ${id} |`, ...a);
const open = (query = '') => { window.history.replaceState({}, '', `/${query}`); render(<App />); };
const banner = () => screen.getByLabelText('Release readiness recommendation').textContent!;
const score = () => banner().match(/Composite Score(\d+)/)![1];
const kpi = (title: string) => screen.getAllByText(title).map((e) => e.closest('section')).find(Boolean)!.textContent!.match(/Healthy|Watch|Blocked|Missing/)![0];

it('M2 baseline handling', () => {
  open();
  const release = screen.getByLabelText('Select release candidate');
  const start = score();
  fireEvent.change(release, { target: { value: 'v4.11.2' } });
  fireEvent.change(release, { target: { value: 'v4.12.0-rc.3' } });
  log('M2', `rc.3 score ${start} -> ${score()} after rc.3 -> v4.11.2 -> rc.3;`, window.location.search);
  cleanup();
  open('?release=v4.11.2');
  const select = screen.getByLabelText('Select comparison baseline') as HTMLSelectElement;
  log('M2', `self-baseline: selector "${select.selectedOptions[0]?.textContent}", card "${screen.getByText(/compared against baseline/).textContent}"`);
});

it('M4 KPI masking', () => {
  for (const id of ['v4.12.0-rc.2', 'v4.12.0-rc.1']) {
    open(`?release=${id}`);
    log('M4', `${id} All: crash-free "${kpi('Crash-Free Sessions')}", cold start "${kpi('Cold Start p95')}"`);
    cleanup();
  }
});

it('M7 policy inputs', () => {
  open('?release=v4.12.0-rc.1&baseline=v4.11.2&platform=android&tab=policy');
  const input = screen.getByLabelText('Crash-Free Floor (%)') as HTMLInputElement;
  log('M7', `floor ${input.value}: HB-2 present ${banner().includes('HB-2')}`);
  for (const value of ['', '-50']) {
    fireEvent.change(input, { target: { value } });
    log('M7', `floor typed "${value}": becomes ${input.value}, HB-2 present ${banner().includes('HB-2')}`);
  }
});

it('M9 drawer focus', () => {
  open();
  const row = screen.getByText('RL-412').closest('tr')!;
  row.focus();
  fireEvent.keyDown(row, { key: 'Enter' });
  log('M9', `focus inside dialog: ${screen.getByRole('dialog').contains(document.activeElement)} (on ${document.activeElement?.tagName})`);
});

it('minor: export menu', () => {
  open();
  const button = screen.getByText('Export Brief').closest('button')!;
  log('minor', `export button aria-expanded=${button.getAttribute('aria-expanded')}, aria-label=${button.getAttribute('aria-label')}`);
  log('minor', `section tab aria-current=${screen.getAllByText('Overview')[0]!.closest('button')!.getAttribute('aria-current')}`);
  fireEvent.click(button);
  fireEvent.click(screen.getByText('Copy Markdown Brief'));
  log('minor', `clipboard API ${typeof (navigator as any).clipboard}, "Copied" shown: ${Boolean(screen.queryByText('Copied Markdown!'))}`);
  fireEvent.keyDown(document.body, { key: 'Escape' });
  log('minor', `Escape closes export menu: ${screen.queryByRole('menu') === null}`);
});
```

</details>

<details>
<summary><code>contrast.mjs</code></summary>

```js
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return ((x + 0.05) / (y + 0.05)).toFixed(2); };
for (const [name, fg, bg] of [
  ['light amber on amber tint', '#d97706', '#fffbeb'], ['light green on green tint', '#059669', '#ecfdf5'],
  ['light cyan on cyan tint', '#0891b2', '#ecfeff'], ['light red on red tint', '#e11d48', '#fff1f2'],
  ['light muted on subtle', '#64748b', '#f1f5f9'], ['dark muted on subtle', '#7688a6', '#192338'],
]) console.log(`PROBE contrast | ${name}: ${ratio(fg, bg)}:1`);
```

</details>
