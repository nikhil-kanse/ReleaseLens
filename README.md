# ReleaseLens

> **Prototype Notice:** ReleaseLens is a **synthetic-data prototype** for mobile release readiness evaluation, **not** a production-ready release management system. All telemetry, QA suites, defects, and compliance checks are bundled local fixtures with zero backend, authentication, or external APIs.

An explainable mobile release readiness dashboard for **Android** and **iOS** engineering teams. Consolidates crash-free sessions, QA pass rates & coverage, critical defects, performance trends, and previous-release comparisons into a transparent **GO / CONDITIONAL GO / HOLD / NO-GO** recommendation.

---

## Screenshots

### Dark Theme (Default) — `v4.12.0-rc.3` vs `v4.11.2` (`CONDITIONAL GO`)
![ReleaseLens Dark Mode Overview](./docs/screenshots/overview_dark.png)

### Light Theme
![ReleaseLens Light Mode Overview](./docs/screenshots/overview_light.png)

---

## Architecture

```mermaid
flowchart TD
    Data["Synthetic Data Adapter<br/>(src/data/syntheticReleases.ts)"] --> Hook["App State & URL Sync<br/>(src/App.tsx, src/hooks/)"]
    Policy["Configurable Policy<br/>(src/domain/scoring/policy.ts)"] --> Engine["Pure Scoring Engine<br/>(normalizeRelease -> blockers -> scoreCategories -> evaluateRelease)"]
    Hook --> Engine
    Engine --> Eval["ReadinessEvaluation<br/>(Verdict, Score, Blockers, Gaps, Narrative)"]
    Eval --> UI["Presentation Components<br/>(Hero, KPIs, Charts, QA, Bugs, Rules)"]
    Eval --> Export["Brief Exporter<br/>(Markdown & JSON)"]
```

- **Strict separation:** Domain types (`src/types/`), pure scoring engine (`src/domain/scoring/`), synthetic fixtures (`src/data/`), and React UI (`src/components/`) are decoupled.
- **Hard-gate precedence:** Unresolved `P0` / `isReleaseBlocker` defects and failed hard gates (`HB-1..6`) override the weighted score (`NO-GO`). Missing, malformed, or insufficient evidence (`EV-1..9`) results in `HOLD` rather than assuming pass.

---

## Setup & Running Locally

```bash
npm install
npm run dev       # Start local Vite dev server (http://localhost:5173/)
npm run test      # Run all 232 Vitest unit & integration tests
npm run typecheck # Run strict TypeScript check (tsc --noEmit)
npm run build     # Typecheck + production Vite build
```

---

## Antigravity vs. Claude Code Workflow & Verified Results

ReleaseLens was built and hardened through an iterative **build → independent review → test-first fix** loop:

1. **Baseline (`7f2a8dc`):** Antigravity designed and implemented the v1 React + TypeScript dashboard, pure scoring engine, 4 demo scenarios, dark/light themes, What-If simulator, and Markdown/JSON exports (**19/19** unit tests).
2. **Phase 1 Review & Gate Fixes (`bd92b75` → `fe07e82`):** Claude Code audited `7f2a8dc` ([`docs/CLAUDE_REVIEW.md`](./docs/CLAUDE_REVIEW.md)), reproduced 6 critical/major gate soundness gaps, and fixed them with **108/108** passing tests.
3. **Phase 2 Evidence Integrity (`3d511e2`):** Antigravity & Claude Code hardened missing platform records, case-variant & unknown enum normalization (`EV-9`), strict candidate baseline eligibility (`EV-8`), safe fallback badges, and UI/policy alignment — reaching **232/232** passing tests (`4` test files, `0` TypeScript errors).

---

## Known Limitations
- **Synthetic data only:** No live Crashlytics, Sentry, Jira, TestRail, or App Store / Play Console integrations.
- **In-memory state:** Policy edits and What-If simulation overrides reset on reload (only light/dark theme persists in `localStorage`).
- **Bundle chunk size:** Recharts is bundled in the main JS chunk (`~222 kB` gzipped), triggering Vite's >500 kB raw chunk warning.
- **Prototype scope:** Not hardened for production auth, multi-user approvals, or persistent audit logs.
