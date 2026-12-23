# Phase 1: Release Gate Fixes

| | |
| :--- | :--- |
| **Scope** | C1, C2, M1, M2, M5 and M6 from [`CLAUDE_REVIEW.md`](./CLAUDE_REVIEW.md) |
| **Baseline** | `7f2a8dc` |
| **Date** | 2026-12-23 |
| **Implemented by** | Claude Code, Claude Opus 5.6 (`claude-opus-5-6`), the same model that produced the review findings |

All six defects were reproduced with newly written tests before any source change, and all six are fixed. The updated rules are in [`BLUEPRINT.md`](./BLUEPRINT.md) section 3.

## Decisions applied

- Any unresolved P0, including a deferred one, blocks release. There are no waivers in v1.
- Missing required QA suites, compliance records or baseline, and malformed telemetry, give `HOLD` unless a `NO-GO` blocker is present.
- Blocker-tagged test failures and release-blocker flags are enforced.
- Blocked tests do not count as executed coverage.

## Check results

| Check | Before | After |
| :--- | :--- | :--- |
| Original test suite | 19/19 pass | 18 pass unchanged; 1 updated (see "Effect on demo releases") |
| Final test suite (108 tests) | 73 fail, 35 pass | 108 pass |
| `tsc --noEmit` | 0 errors | 0 errors |
| `vite build` | Passes, JS 774.83 kB | Passes, JS 778.66 kB (existing chunk-size warning remains) |

"Before" for the final suite means the new tests run against the original source. No test marked `control:` failed there, so the failures come from the defects and not from the test setup. UI behaviour was tested in jsdom, not in a real browser.

## Verdicts before and after

Each row changes one thing in a healthy v4.11.2 copy marked as a candidate (baseline v4.11.0, Android scope unless noted).

| Finding | Case | Before | After |
| :--- | :--- | :--- | :--- |
| Control | Unmodified | GO 90.5 | GO 90.5 |
| C1 | Deferred P0 | GO 90.5 | NO-GO (HB-1) |
| C2 | Smoke suite absent | GO 90.3 | HOLD (EV-3) |
| C2 | Only Accessibility reported | GO 88.7 | HOLD (EV-3) |
| C2 | Smoke 1/46 executed | GO 89.7 | HOLD (EV-5) |
| C2 | Upgrade 1/34 executed | GO 89.9 | HOLD (EV-5) |
| C2 | No compliance records ("All") | GO 93.6 | HOLD (EV-7) |
| M1 | Cold start `NaN` | GO 85.5 | HOLD (EV-6) |
| M1 | Jank `undefined` | Crash | HOLD (EV-6) |
| M1 | Sessions `NaN` | GO 90.5 | HOLD (EV-2) |
| M1 | Crash-free 120% | GO 95.2 | HOLD (EV-1) |
| M1 | Smoke passed count `NaN` | GO 88.8 | HOLD (EV-3) |
| M2 | Severe regression, no baseline | GO 89.2 | HOLD (EV-8) |
| M2 | Baseline has no cold-start value | GO 90.8 | HOLD (EV-8) |
| M5 | Regression `blockerFailures: 1` | GO 90.5 | NO-GO (HB-3) |
| M5 | Release-blocker P1 with workaround | GO 88.9 | NO-GO (HB-1) |
| M6 | Regression: 200 passed, 50 blocked | CONDITIONAL GO 75.8 | NO-GO (HB-4) |

In the app, switching rc.3 → v4.11.2 → rc.3 now restores the default baseline, and a URL can no longer compare a release with itself.

## Effect on demo releases

With the default baseline, no demo release changes verdict.

- **v4.12.0-rc.3** moves from 84.52 to 84.49, so it now displays **84** instead of 85. This is a direct result of excluding blocked tests from coverage. One existing assertion relied on the old rounding and was updated; the "just below 85" wording it covered now has its own test.
- **v4.12.0-rc.3 without a baseline**, or against rc.2 (which has no Android cold-start data), changes from `CONDITIONAL GO` to `HOLD`.
- **v4.12.0-rc.1** stays `NO-GO` and lists more blockers, including HB-4 and its flagged P1.
- `WALKTHROUGH.md` and its screenshots describe the original build and were not changed.

## What changed

| File | Change |
| :--- | :--- |
| `src/domain/scoring/normalizeRelease.ts` (new) | Turns malformed telemetry into missing values |
| `src/domain/scoring/blockers.ts` | Gate and evidence rules, including the new EV-8 |
| `src/domain/scoring/evaluateRelease.ts` | Normalizes input; rejects self-comparison for candidates |
| `src/domain/scoring/scoreCategories.ts` | Coverage excludes blocked tests and malformed suites |
| `src/domain/scoring/policy.ts`, `src/types/scoring.ts` | Required suites and compliance checks |
| `src/App.tsx` | Baseline selection and normalized input only |
| `src/components/metrics/KpiStrip.tsx` | One word, so the "passed" count keeps its original denominator |

## Disagreements with the review

1. **M1, M2 and M5 are under-rated.** The review defines *Critical* as a wrong `GO` in a core gate. All three produced exactly that (see the table), so they should be Critical.
2. **M2's fix is too broad.** The review asks for a gap whenever there is no baseline. v4.11.0 is the oldest release and has nothing to compare with, so it could never be `GO`. The baseline is therefore required for candidates only. The review's own M2 probe modifies a *released* version, so that exact probe still returns `GO`; the same data marked as a candidate returns `HOLD`.
3. **M1 is partly overstated and partly understated.** `NaN` crash-free did not pass: it gave `NO-GO` through the low score. However, impossible values such as 120% and malformed QA counts also gave `GO`, which the review missed.
4. **C2 goes beyond the documented rules.** The blueprint covered missing QA suites, but not absent compliance records or partly executed gate suites. Those were gaps in the specification as well as the code.
5. **M5 and M6 were partly specification questions.** The blueprint limited HB-3 to Smoke and Critical Flows, while the rules page said "any" suite. Neither document defined whether blocked tests count as executed. The decisions above settle both.

## Interpretations to confirm

- **Required suites** are Smoke, Critical Flows, Regression and Upgrade/Migration. These are the suites every fixture marks mandatory. Accessibility stays optional.
- **Required compliance checks** are CMP-1, CMP-2 and CMP-3, matched by ID.
- **Coverage minimums:** gate suites need 100% executed. Other required suites need 80%, which extends the existing Regression evidence rule to Upgrade/Migration.
- **Blocked tests still lower the pass rate.** A blocked Smoke or Critical Flows test therefore stays `NO-GO`, as before, instead of softening to `HOLD`.
- **Release-blocker flags** block at any severity until the bug is resolved, including when deferred or worked around.
- **A bug with no platform listed** applies to both platforms, so a P0 cannot go unseen.

## Left for later phases

- The bug drawer still describes Deferred as "Explicitly deferred with waiver", which is no longer true for a P0.
- The Scoring Rules page does not mention EV-8 or the wider rules, and the score card still says "EV-1..7".
- KPI cards can still disagree with the verdict (M4), and the policy editor can still weaken gates (M7).
