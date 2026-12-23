# Phase 2: Evidence Integrity & Policy Alignment

> Historical record. Test counts and some rules have changed since; see [`PHASE2_MUST_FIX.md`](./PHASE2_MUST_FIX.md) and [`BLUEPRINT.md`](./BLUEPRINT.md) for the current state.

| | |
| :--- | :--- |
| **Branch** | `fix/phase-2-evidence-integrity` (from `main` after Phase 1 merge) |
| **Date** | 2026-12-23 |

## 1. Gaps Addressed (Test-First)

All gaps were reproduced with failing tests in `src/__tests__/scoring/phase2EvidenceIntegrity.test.ts` before implementation:

| Gap | Before | After |
| :--- | :--- | :--- |
| Missing `android` or `platforms` record | `TypeError: Cannot read properties of undefined` | `HOLD` (`EV-1`, `EV-3`, `EV-6`), zero crashes |
| Case-variant `['Android']` / `'p0'` | Silently ignored (`GO`) | Normalized to `['android']` / `'P0'` → `NO_GO` (`HB-1`) |
| Unknown `platforms: ['web']` or `severity: 'P9'` | Silently dropped (`CONDITIONAL_GO` / `GO`) | Flagged as `EV-9` (`HOLD`) |
| Unknown metadata + real `P0` | — | `NO_GO` (`HB-1`) takes precedence over `HOLD` (`EV-9`) |
| Candidate baseline with `status: 'candidate'` or newer `releaseDate` | Allowed (`GO`) | Rejected → `EV-8` (`HOLD`) |
| `NO-GO` explanation | Cited rule & platform | Verified `HB-1..6` + platform cited in `narrativeSummary` |
| In-app rules & drawer copy | `EV-1..7` / `"Explicitly deferred with waiver"` | Updated to `EV-1..9`, `EV-8` documented, `Deferred` clarifies P0 & release-blockers still block |

## 2. Check Results

- **Tests (`npm run test`):** `4 passed (4)` files · **`116 passed (116)`** tests (`phase2EvidenceIntegrity.test.ts`: 8, `scoringEngine.test.ts`: 20, `releaseGates.test.ts`: 81, `releaseSelection.test.tsx`: 7).
- **Typecheck & Build (`npm run build`):** `0` TypeScript errors (`tsc --noEmit && vite build`).
- **Browser Check (`http://localhost:5173/`):** Verified all 4 demo releases (`CONDITIONAL GO`, `NO-GO`, `HOLD`, `GO`), `Scoring Rules` tab (`EV-8`, `EV-9`, `HB-1`, `HB-3`), and `ScoreBreakdownCard` (`EV-1..9`) with `0` console errors.
