# Phase 2: Must-Fix Items

| | |
| :--- | :--- |
| **Scope** | The must-fix items in [`PHASE2_REVIEW.md`](./PHASE2_REVIEW.md), plus the acceptance criteria set for them |
| **Starting point** | `6aa0d1b` on `fix/phase-2-evidence-integrity` |
| **Date** | 2026-12-23 |
| **Implemented by** | Claude Code, Claude Opus 5.6 (`claude-opus-5-6`), the same model that wrote the review |

The current rules are in [`BLUEPRINT.md`](./BLUEPRINT.md) section 3.

## Test evidence

| Check | Before (`6aa0d1b` source) | After |
| :--- | :--- | :--- |
| Final test suite (232 tests, 4 files) | **71 fail**, 161 pass | **232 pass** |
| Original 119 tests, unmodified | 119 pass | 118 pass, 1 fails (see "Existing tests changed") |
| `tsc --noEmit` | 0 errors | 0 errors |
| `vite build` | Passes, JS 781.52 kB | Passes, JS 785.70 kB (existing chunk-size warning remains) |

No test marked `control:` failed on the old source. Tests per file: `phase2EvidenceIntegrity` 98, `releaseGates` 81, `releaseSelection` 33, `scoringEngine` 20.

| Test group | Failing before | Failing after |
| :--- | :---: | :---: |
| Unreadable data is HOLD, never GO or a crash (engine) | 34 of 46 | 0 |
| Unreadable data in the UI | 8 of 10 | 0 |
| Blockers on an unknown platform | 1 of 7 | 0 |
| Baseline eligibility (engine) | 9 of 28 | 0 |
| One baseline rule for selector, comparison and engine (App) | 5 of 6 | 0 |
| Score-based NO-GO explanation | 6 of 6 | 0 |
| Scoring Rules text matches the engine | 8 of 8 | 0 |

## Behaviour before and after

| Case | Before | After |
| :--- | :--- | :--- |
| Bug list missing, `null` or not a list | GO | HOLD (EV-9) |
| `null` or text bug entry | GO | HOLD (EV-9) |
| Bug without a release-blocker flag | GO | HOLD (EV-9) |
| `null` QA suite entry, or one with an invalid key | Crash | HOLD (EV-3) |
| `null` compliance entry | GO | HOLD (EV-7) |
| Failed required check on platform `"iOS"` | GO | NO-GO (HB-6) |
| Failed required check on platform `"web"` | GO | HOLD (EV-7) |
| Failed check with no `required` flag | GO | NO-GO (HB-6) |
| `null` trend entry | Crash | HOLD (EV-6) |
| Trend list missing, empty trend entry, or invalid trend value | GO | HOLD (EV-6) |
| Baseline dated `2026-02-31`, candidate dated `2027-02-31` | GO | HOLD (EV-8) |
| Deferred release blocker on `["web"]` | HOLD | NO-GO (HB-1) |
| Android 49, iOS 96, no hard blocker | "Weighted score (74/100) falls below the minimum release threshold" | "Android score (49/100) below the minimum of 70" |
| v4.11.2 vs rc.2, then switch to rc.3 | Selector "None", page compares with rc.2 | Both use v4.11.2 |

A known P0 still gives NO-GO when any of this other data is unreadable.

## Guard removal

Each guard was removed on its own in a scratch copy, the full suite was run, and the code was restored. All 232 tests passed again afterwards.

| Guard removed | Tests that fail | Example |
| :--- | :---: | :--- |
| Baseline date check | 7 | rejects a baseline dated 2026-02-29 |
| Candidate date check | 3 | shows no comparison when the candidate date is invalid |
| Self-comparison check | 5 | never compares a release with itself |
| Severity badge fallback | 1 | shows a bug with an unknown severity and status instead of crashing |
| Baseline selector filter | 3 | offers only eligible baselines for v4.12.0-rc.3 |
| App normalization | 10 | renders HOLD instead of crashing in the ios view |

With App normalization removed, the iOS view test fails with `TypeError: Cannot read properties of undefined (reading 'toLocaleString')`. With the code restored it shows HOLD. A further 25 rule changes were tested the same way, and all were caught.

## Corrupted-field check

Every field of a release was replaced with nine kinds of bad value (`undefined`, `null`, `NaN`, `{}`, `[]`, `[null]`, text, `-1`, a `Date`).

- **Engine:** 8,928 evaluations, no crashes. A release with a known P0, release blocker or open P1 reached GO only when its bug list was replaced by a valid empty list.
- **UI:** 6,402 page renders, 18 crashes. All 18 put an object in the release's own `version`, `branch`, `commitSha` or `notes`. This was outside the scope and is unchanged.

This script was a one-off check and is not part of the test suite.

## Real browser

Checked in headless Google Chrome against production builds, with no console errors on any page.

| Page | Result |
| :--- | :--- |
| rc.3 / rc.2 / rc.1 / v4.11.2 | CONDITIONAL GO / HOLD / NO-GO / GO, unchanged |
| `?release=v4.12.0-rc.3&baseline=v4.12.0-rc.2` | Selector and comparison both use v4.11.2 |
| Comparison and Scoring Rules tabs | Render; EV-3 to EV-9 show the new text |
| Missing bug list; `null` bug, suite, check or trend entry | HOLD |
| Candidate dated `2027-02-31` | HOLD, no baseline offered |
| iOS view with missing sessions and jank | HOLD |
| Deferred release blocker on an unknown platform | NO-GO |
| Android failing on score only | NO-GO, names Android, 49 and 70 |

## What changed

| File | Change |
| :--- | :--- |
| `src/domain/scoring/baseline.ts` (new) | The single baseline rule and calendar date check |
| `src/domain/scoring/normalizeRelease.ts`, `src/types/release.ts` | Unreadable data is recorded in `dataIssues` instead of being dropped |
| `src/domain/scoring/blockers.ts` | Reports `dataIssues`; deferred blockers on unknown platforms; compliance platform check; EV-9 flag check |
| `src/domain/scoring/evaluateRelease.ts` | Uses the shared baseline rule; collects failing platforms |
| `src/domain/scoring/narrative.ts` | Score-based NO-GO wording |
| `src/App.tsx`, `src/components/layout/TopBar.tsx` | Use the shared baseline rule |
| `src/components/scoring/ScoringRulesView.tsx` | Rule text |

## Behaviour to be aware of

- **Released versions follow the same baseline rule.** The selector no longer offers newer or candidate versions for them. They can still be viewed without a baseline, but if the engine is given an ineligible one the result is HOLD, so a rejected baseline cannot hide a regression.
- **Unreadable trend data gives HOLD**, even though trends do not feed the score. Absent trend values and an empty trend list are still allowed.
- **A compliance check is optional only if it says `required: false`.**

## Existing tests changed

- `scoringEngine.test.ts`: eight tests compared a release with a copy carrying the same ID, which the baseline rule now rejects. The copy has its own ID; no assertion changed.
- `phase2EvidenceIntegrity.test.ts`: the "invalid releaseDate" test passed no baseline, so it could not detect the date check. It is replaced by the new date and unreadable-entry tests.
- `releaseSelection.test.tsx`: the malformed telemetry test now also opens the iOS view and asserts HOLD.

## Not changed

These are listed under "Can follow later" in the review: one unknown-platform blocker is counted once per platform ("2 hard gates failed") and labelled "iOS" in the bug table, and EV-9 still applies to resolved bugs and to both platforms.
