# Phase 2: Independent Review

| | |
| :--- | :--- |
| **Reviewed commit** | `6aa0d1b` on `fix/phase-2-evidence-integrity`, compared with `main` (`fe07e82`) and the earlier Phase 2 commit `267a1ef` |
| **Date** | 2026-12-23 |
| **Reviewer** | Claude Code, Claude Opus 5.6 (`claude-opus-5-6`) |
| **Method** | Clean `git archive` exports, malformed-data probes, mutation tests, headless Google Chrome. No project files were changed. |

**Recommendation at `6aa0d1b`: do not merge yet, but it is close.** It fixes the P1 false GO and the blank-page crashes reported on `267a1ef`. Three earlier must-fix items are still open, and it adds two new problems.

## Checks

| Check | Result |
| :--- | :--- |
| Full test suite | 119/119 pass |
| Typecheck and build | Both pass (JS 781.52 kB, 220.91 kB gzip) |
| rc.3 / rc.2 / rc.1 / v4.11.2 in Chrome | CONDITIONAL GO / HOLD / NO-GO / GO, no console errors |
| Phase 2 tests against `main` | 9 of 11 fail as they should; the other 2 already pass there |

## Status of the six must-fix items from the `267a1ef` review

| Item | Status at `6aa0d1b` |
| :--- | :--- |
| Open P1 giving GO | Fixed. `"Open"` gives CONDITIONAL GO; `"reopened"` or a missing status gives HOLD |
| Invalid dates | Mostly fixed. Impossible days such as `2026-02-31` still give GO |
| Invalid bug values blanking the page | Fixed, confirmed in Chrome |
| Misleading NO-GO message | Not fixed. It still says "74/100 falls below the minimum" and never names Android (49) |
| Weak App test | Not fixed. All tests still pass with the App's normalization removed |
| Rule text | Not fixed |

An unresolved P0 on an unknown platform now gives NO-GO, as recommended.

## Must fix before merge

1. **New false GO.** An unreadable (`null`) bug entry is silently dropped, so the release can get GO. `main` crashed here. It should be HOLD under EV-9 (`normalizeRelease.ts`, `normalizeBug`). A missing bug list, which also gives GO on `main`, is the same kind of fault and should be fixed with it.
2. **New baseline mismatch.** Open v4.11.2, choose rc.2 as its baseline, then switch to rc.3. The selector says "None" while the page says "compared against baseline v4.12.0-rc.2" and shows its deltas. The verdict is safely HOLD. `resolveBaselineId` in `App.tsx` needs the same eligibility rule as the engine and selector.
3. **NO-GO message.** Name the failing platform, its score and the minimum of 70 (`narrative.ts`).
4. **Tests.** See the mutation results below. The "invalid releaseDate" test passes no baseline, so it gets HOLD whatever the date is.
5. **Rule text.** The Scoring Rules page limits EV-5 to Regression, and omits absent or malformed suites and invalid status under EV-9. `BLUEPRINT.md` lacks EV-9 and the new baseline rules.

## Can follow later

- A failing extra required check with platform `"iOS"` is ignored and gives GO (also on `main`).
- A `null` QA suite entry blanks the page, and a `null` trend entry crashes the engine (also on `main`).
- Unknown-platform bugs: one P0 is counted as "2 hard gates failed", is labelled "iOS" in the table, and is not listed in the Android or iOS views. A deferred release blocker gives HOLD instead of NO-GO.
- EV-9 is too broad: a resolved bug with bad data still causes HOLD, and an Android-only bug also holds iOS.
- `PHASE2_EVIDENCE_INTEGRITY.md` still lists 116 tests.

## Reproduced probes

Each row changes one thing in a healthy v4.11.2 copy marked as a candidate dated 2026-12-20, with baseline v4.11.0 and "All" scope.

| Case | `main` | `6aa0d1b` |
| :--- | :--- | :--- |
| Bug list missing or `null` | GO 93.6 | GO 93.6 |
| `null` bug entry | Crash | GO 93.6 |
| Text instead of a bug entry | GO 93.6 | GO 93.6 |
| P0 on `["web"]` | GO 93.6 | NO-GO (HB-1) |
| Deferred release blocker on `["web"]` | GO 93.6 | HOLD (EV-9) |
| Baseline date `2026-02-31` | not run | GO 93.6 |
| Candidate date `2027-02-31` | not run | GO 93.6 |
| `null` QA suite or trend entry | not run | Crash |
| Android fails on score only (49), iOS healthy (96) | not run | NO-GO: "Weighted score (74/100) falls below the minimum release threshold" |

## Mutation tests at `6aa0d1b`

Each guard was removed on its own and the full suite was run.

| Guard removed | Suite |
| :--- | :--- |
| Status case normalization | Fails (good) |
| EV-9 for invalid status | Fails (good) |
| Unknown-platform blocker | Fails (good) |
| `null` bug filter | Fails (good) |
| Undefined-baseline handling | Fails (good) |
| Candidate-as-baseline check | Fails (good) |
| Newer-baseline check | Fails (good) |
| **Baseline date check** | Still passes |
| **Candidate date check** | Still passes |
| **Self-comparison check** | Still passes |
| **Severity badge fallback** | Still passes |
| **Baseline selector filter** | Still passes |
| **App normalization** | Still passes |
| Scoring Rules EV-8 text | Still passes |
| Score-only NO-GO message | Still passes |

The six guards in bold are the ones the follow-up work must cover with tests.
