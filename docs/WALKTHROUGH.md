# ReleaseLens v1 — Implementation Walkthrough & Verification Report

> **Type:** Client-side React + TypeScript dashboard (synthetic demo data only, zero backend, zero paid APIs).

---

## 1. Delivered Capabilities

1. **Dark theme by default + Light/Dark toggle** persisted in `localStorage` via CSS custom properties (`src/index.css`).
2. **Strict architectural separation:**
   - Domain model: `src/types/release.ts`, `src/types/scoring.ts`
   - Pure scoring engine: `src/domain/scoring/{policy,curves,blockers,scoreCategories,narrative,simulation,evaluateRelease}.ts`
   - Data boundary: `src/data/dataProvider.ts`, `src/data/syntheticReleases.ts` (5 curated releases spanning `CONDITIONAL GO`, `HOLD`, `NO-GO`, and `GO`)
   - Presentation & hooks: `src/components/{layout,metrics,scoring,quality,bugs,ui}/`, `src/hooks/{useTheme,useUrlState}.ts`
   - Exports & formatting: `src/utils/{exportBrief,formatters}.ts`
3. **Configurable Demo Default Policy:** Weights (`30/25/20/15/10`) and thresholds live in `src/domain/scoring/policy.ts`, explicitly tagged **Demo Defaults**, and are editable live in-memory under the **Scoring Rules** tab with one-click reset.
4. **Hard Gate Override & HOLD Evidence Logic:**
   - Unresolved critical defects and failed hard gates (`HB-1..6`) override the weighted score (`NO-GO`).
   - Missing or insufficient evidence (`EV-1..9`) results in `HOLD`.
   - `All` view uses strictest platform verdict so a healthy platform cannot mask a failing or unverified platform.
5. **Immutable What-If Simulation:** Bug status overrides in the Bug Detail Drawer and compliance toggles in the Comparison tab apply via `applySimulation(release, sim)` without mutating base fixtures.
6. **Markdown & JSON Exports:** **Export Brief** menu supports Copy Markdown Brief, Download `.md`, and Download `.json`.

---

## 2. Visual Walkthrough

### Dark Theme (Default) — After Polish Fixes (`v4.12.0-rc.3` vs `v4.11.2`)
![ReleaseLens Dark Mode Overview](./screenshots/overview_dark.png)

### Light Theme Toggle
![ReleaseLens Light Mode Overview](./screenshots/overview_light.png)

*(Note: Light mode screenshot was captured during the first browser pass prior to minor label/padding polish.)*

---

## 3. Automated Test & Build Results

- **Tests (`npm run test` / `vitest run`), 2026-12-23:** `4 passed (4)` test files · **`232 passed (232)`** tests. The original build had 19.
- **Production Build (`npm run build` / `tsc --noEmit && vite build`):** Passed with **0 TypeScript errors** (`dist/index.html` `0.42 kB` gzip, `dist/assets/index-*.css` `6.35 kB` gzip, `dist/assets/index-*.js` `222.24 kB` gzip).

---

## 4. Browser Verification Summary (`http://localhost:5173/`)

> Recorded on the original build. Later scoring fixes changed some values, for example `v4.12.0-rc.3` now scores 84. See [`PHASE2_MUST_FIX.md`](./PHASE2_MUST_FIX.md) for current results.

| Check | Observed Result | Status |
| :--- | :--- | :---: |
| Default load (Dark theme, `v4.12.0-rc.3` vs `v4.11.2`, `All`) | `CONDITIONAL GO` (**85 / 100**; Android `76`, iOS `92`), `0` console errors, `0` `NaN`s | Pass |
| Release `v4.12.0-rc.1` (Hard blocker override) | `NO-GO` (**67 / 100**; Android `34`, iOS `92`), `HB-1..3`, `HB-5`, `HB-6` displayed | Pass |
| Release `v4.12.0-rc.2` (Missing/insufficient evidence) | `HOLD` (**90 / 100**; Android `78`, iOS `92`), `EV-2`, `EV-4..7` displayed | Pass |
| Release `v4.11.2` (Shipped baseline) | `GO` (**95 / 100**; Android `91`, iOS `98`) | Pass |
| Platform toggle (`Android` / `iOS` / `All`) | KPIs, verdicts, and bug counts updated consistently | Pass |
| Bug Detail Drawer & What-If Simulation (`RL-412` → `Resolved`) | Score `85 → 86` (Android `76 → 79`); `Reset` restores `85` | Pass |
| Export Brief menu, Comparison tab, Scoring Rules tab, Light toggle | All rendered cleanly and functioned | Pass |
| `Export Brief` menu closes on `Escape` | Automated check timed out; clicking the trigger button closes it reliably | Known limitation |
