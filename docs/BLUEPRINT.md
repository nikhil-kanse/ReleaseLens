# ReleaseLens v1 — Product Design & Architecture Blueprint

> **Scope:** 100% client-side React + TypeScript application using deterministic synthetic data, with zero backend and zero paid APIs.

---

## 1. Product Requirements & User Journey

### 1.1 Problem Statement
Mobile release sign-off for Android and iOS often happens across fragmented tools (Crashlytics/Sentry, TestRail/Zephyr, Jira/Linear, CI artifacts, Firebase Performance). **ReleaseLens** consolidates release health signals into one explainable readiness dashboard that produces a transparent, reproducible **GO / CONDITIONAL GO / HOLD / NO-GO** recommendation with platform-level accountability.

### 1.2 Target Personas
- **Release Manager / EM:** Run the go/no-go meeting in <5 minutes.
- **Mobile Tech Lead (Android / iOS):** Catch platform-specific stability & performance regressions.
- **QA Lead:** Verify test coverage & defect posture across both platforms.

### 1.3 Functional Requirements (v1)
- **FR-1:** Release & Baseline selector spanning `NO-GO`, `CONDITIONAL GO`, `HOLD`, and `GO`.
- **FR-2:** Platform scope filter (`All`, `Android`, `iOS`) recalculating KPIs, charts, blockers, and verdicts.
- **FR-3:** Explainable Go/No-Go recommendation (verdict, 0–100 composite score, hard blockers, evidence gaps, weighted breakdown, narrative, rollout guidance).
- **FR-4:** Crash-free sessions KPI & build-over-build trend.
- **FR-5:** QA pass rates & execution coverage by suite (Smoke, Critical Flows, Regression, Upgrade/Migration, Accessibility).
- **FR-6:** Filterable/searchable Critical Bugs table + slide-over Detail Drawer.
- **FR-7:** Performance trends (Cold Start p95, Jank Rate, Peak Memory) with SLA reference lines.
- **FR-8:** Previous release comparison matrix.
- **FR-9:** Configurable Scoring Rules inspector (demo defaults separated from UI).
- **FR-10:** Export Readiness Brief (Markdown copy/download and JSON download).
- **FR-11:** Interactive What-If simulation that never mutates original release data.

---

## 2. Architecture & Folder Structure

- **Stack:** React 19, TypeScript (`strict: true`), Vite, Tailwind CSS v4, Recharts, Lucide React, Vitest + React Testing Library.
- **Boundary:** `DataProvider` (`src/data/`) → Pure Scoring Engine (`src/domain/scoring/`) → Presentation (`src/components/`).

```text
ReleaseLens/
├── docs/
│   ├── BLUEPRINT.md
│   ├── WALKTHROUGH.md
│   └── screenshots/
├── src/
│   ├── types/
│   ├── data/
│   ├── domain/scoring/
│   ├── hooks/
│   ├── utils/
│   ├── components/
│   └── __tests__/{app,scoring}/
```

---

## 3. Release Scoring Rules & Hard Blockers

### Stage 1 — Hard Blockers (`NO-GO` Override)
- **HB-1:** Unresolved P0 defect (including deferred; v1 has no waivers), or any unresolved defect flagged as a release blocker (also when deferred). Applies on an unknown platform too. A defect with no platform listed applies to both.
- **HB-2:** Crash-free sessions `< 99.00%`.
- **HB-3:** Smoke or Critical Flows QA suite pass rate `< 100%` (blocked tests lower the pass rate), or a blocker-tagged failure in any suite.
- **HB-4:** Regression suite execution coverage `< 95%` (when `>= 80%`). Blocked tests do not count as executed.
- **HB-5:** Cold Start p95 `> 3,000 ms` or `> +25%` regression vs baseline, or binary size growth `> +15%`.
- **HB-6:** Required compliance/security check failed. A check is optional only if it is marked `required: false`.

### Stage 2 — Missing / Insufficient Evidence (`HOLD`)
Malformed telemetry (non-numeric, non-finite or impossible values) is treated as missing. Entries that cannot be read are reported, never silently dropped. Hard blockers still take precedence.

- **EV-1 / EV-2:** Missing crash-free telemetry or `< 10,000` beta sessions.
- **EV-3:** Required QA suite (Smoke, Critical Flows, Regression, Upgrade/Migration) not reported, or any suite is unreadable or has malformed counts.
- **EV-4 / EV-5:** Required suite unexecuted, gate suite coverage `< 100%`, or other required suite coverage `< 80%`.
- **EV-6:** Missing performance telemetry, or unreadable trend history.
- **EV-7:** Required compliance check missing, pending or invalid, or a compliance record is unreadable or lists an unknown platform.
- **EV-8:** Candidate has no eligible baseline, its baseline lacks Cold Start p95 or Binary Size, or the release's own date is invalid.
- **EV-9:** Bug list missing, a bug entry unreadable, or a bug with an unrecognized severity, status, platform or release-blocker flag.

**Eligible baseline:** a different, already released version with a valid `YYYY-MM-DD` calendar date that is not newer than the release. The scoring engine, the baseline selector and the comparison views share this rule (`src/domain/scoring/baseline.ts`). An already released version may be viewed without a baseline.

### Stage 3 — Weighted Composite Score (Demo Defaults: 100%)
- Stability (Crash-Free Sessions): **30%**
- QA Pass & Coverage: **25%**
- Defect Posture: **20%**
- Performance Health: **15%**
- Baseline Delta: **10%**

A platform scoring below `70` is `NO-GO`; the explanation names the platform, its score and the minimum. `GO` needs `85` or more and no open P1. The `All` view takes the strictest platform verdict.

### Test Coverage
`npm run test` runs 232 tests in 4 files (2026-12-23): `releaseGates` 81, `phase2EvidenceIntegrity` 98, `scoringEngine` 20 and `releaseSelection` 33.
