# Tasks: Month Run-Rate Recent Median

## Review Workload Forecast

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: pending
400-line budget risk: High

| Field | Value |
|-------|-------|
| Estimated changed lines | ~450-650 (additions + deletions), dominated by pure/hook test rewrites and 9-locale copy updates |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 (core contract): `runRate.ts` + `runRate` pure tests + `useRunRate.ts` + `RunRateCard.tsx` + `home/index.ts` exports/types + hook harness + `index.tsx` fallout/typecheck green. PR 2 (copy cleanup): 9 locale `analytics.json` updates + dead-key removal after grep + any copy assertions. |
| Delivery strategy | ask-on-risk |
| Chain strategy | pending (recommend `stacked-to-main` if split; `size:exception` acceptable if team prefers one coherent PR because contract+copy are tightly coupled) |

Notes:
- Default review budget is 400 changed lines (`additions + deletions`). This change likely exceeds it.
- Preferred coherent delivery is one PR with explicit `size:exception` (contract, hook, UI, 9 locales, and tests move together). If split is chosen, PR 1 must keep `pnpm test`/`pnpm typecheck` green and must not ship stale "al ritmo actual"/baseline copy; PR 2 would then be copy-only and may be too small/mechanical.
- No commit/push/PR execution in this task plan.

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|------|------|-----------|-------|
| 1 | Replace linear MoM baseline projection with recent 14-day median contract (pure lib + hook + card/types) with strict-TDD tests green | PR 1 | Base `main` (or tracker branch if feature-branch-chain). Includes `runRate.ts`, `useRunRate.ts`, `RunRateCard.tsx`, `home/index.ts`, `app/(tabs)/index.tsx` fallout only, `scripts/test-run-rate.mjs`, `scripts/test-run-rate-hook.mjs`. Verification: `pnpm test:run-rate`, `pnpm test:run-rate-hook`, `pnpm typecheck`. |
| 2 | Update 14-day framing copy across 9 locales and remove confirmed-dead run-rate baseline keys | PR 2 | Depends on PR 1 / targets PR 1 branch under `feature-branch-chain` (or stacked to `main` after PR 1). Includes `src/i18n/locales/*/analytics.json` (9). Verification: grep dead-key audit + `pnpm test` + `pnpm typecheck`. |

## Phase 1: Pure Run-Rate Contract (RED)

- [x] 1.1 Update `mobile/scripts/test-run-rate.mjs` fixtures/helpers for the new `RunRateResult` shape (`{ mtd, projection }` only). Remove/replace baseline/delta/source/MoM/fallback expectations.
- [x] 1.2 Add RED case: front-loaded month projects by recent median, not month-to-date average (spec example shape: MTD 41963, day 23/30, last-14 zero-filled median 200 => projection 43363; not `(41963/23)*30`).
- [x] 1.3 Add RED case: window is clamped to current month start on early month (reference 2026-09-05 => window 2026-09-01..2026-09-05 only, no previous-month days; missing days inside range count as 0).
- [x] 1.4 Add RED case: missing calendar days inside the last-14 window count as zero (e.g. only day 20=900 and day 18=300 present in 14-day window => median computed over 12 zeros + 300 + 900).
- [x] 1.5 Add RED case: pure median uses no outlier trimming (single large value remains in sorted window; median is middle value).
- [x] 1.6 Add RED case: all-zero recent window yields `projection == mtd` (median 0) and result is NOT null when >=3 spend-days gate passes.
- [x] 1.7 Add RED case: visibility gate still hides when <3 spend days on/before reference date, when current-month row is missing, or when `daily_totals` is empty.
- [x] 1.8 Add RED case: no previous-month baseline rows required (current month row + sufficient spend days => visible result; previous rows absent).
- [x] 1.9 Add RED case: future-day entries and foreign-month keys are ignored for spend-day count/MTD/window inputs (keep deterministic ISO-day filtering).
- [x] 1.10 Run `pnpm test:run-rate` and confirm RED/failure is for the new contract (not a harness compile error).

## Phase 2: Pure Run-Rate Implementation (GREEN)

- [x] 2.1 In `mobile/src/features/home/lib/runRate.ts`, replace `RunRateResult` with `{ mtd: number; projection: number }` and remove baseline/delta/source logic.
- [x] 2.2 Add internal helpers in `runRate.ts`: build recent zero-filled current-month window (`max(1, dayOfMonth-13)..dayOfMonth`, value = `daily_totals[YYYY-MM-DD] ?? 0`) and pure `median(values)` (sort numeric; middle or average of middle two; no trimming).
- [x] 2.3 Implement projection as `mtd + median(window) * (daysInMonth - dayOfMonth)`; keep `MIN_SPEND_DAYS = 3`, current-row gate, ISO day filtering (`startsWith(currentKey) && dayKey <= referenceDate && value > 0`), and device-local/reference-date determinism.
- [x] 2.4 Remove previous-month/MoM/fallback baseline reads/branches and remove now-unused `previousMonthKey` import from `runRate.ts`.
- [x] 2.5 Run `pnpm test:run-rate` and confirm GREEN.

## Phase 3: Hook Contract Harness (RED)

- [x] 3.1 Update `mobile/scripts/test-run-rate-hook.mjs` imports/expectations for new result shape (`{ mtd, projection }`, no `baseline/deltaPct/source`).
- [x] 3.2 Replace 5-month trailing batch expectation with single current-month read: `readMonthlyCacheRows(userId, [monthKey])` and assert no previous-month keys are requested.
- [x] 3.3 Add/adjust RED case: cache-miss on current month triggers `triggerMonthlyRecalc(userId, monthKey)` once and refetch populates result (no double-fire regression).
- [x] 3.4 Keep/adjust cases: past month selected => no reads/recalc, returns null; no user => no reads; initial read error with no data => null and no recalc; background refetch failure with existing data => keeps last-good result.
- [x] 3.5 Keep/adjust case: viewer-currency filtering only (mixed-currency rows do not blend; non-viewer currency rows do not produce viewer projection).
- [x] 3.6 Add/adjust case: current-month row with sufficient spend days and no previous-month rows returns visible result (baseline no longer required).
- [x] 3.7 Run `pnpm test:run-rate-hook` and confirm RED/failure is contract-related (not compile/import noise only).

## Phase 4: Hook/UI/Exports Implementation (GREEN)

- [x] 4.1 In `mobile/src/features/home/hooks/useRunRate.ts`, remove `trailingMonthKeys`/`previousMonthKey` usage and read only `[monthKey]` via `readMonthlyCacheRows`.
- [x] 4.2 Keep hook behavior: `enabled: isCurrent && !!userId`, shared `monthlyCachePrefix` query key shape under `['run-rate', monthKey]`, cache-miss recalc guard (`!query.isError`, no current row, not loading, not pending, not mutating), `todayLocalISO()` outside memo, viewer-currency filter via `useSettingsStore`.
- [x] 4.3 Keep error contract: initial error without data => `{ data: null }`; background refetch error with data => last-good `aggregateRunRate` result.
- [x] 4.4 Update `mobile/src/features/home/components/RunRateCard.tsx` props/docs/a11y usage to projection-only contract (month + MTD + 14-day projection). Keep press -> Analytics, `~` projection formatting, and no-baseline/no-delta rendering.
- [x] 4.5 Update `mobile/src/features/home/index.ts` export/type surface as needed (RunRateResult alias follows new contract; no dead baseline exports added).
- [x] 4.6 Touch `mobile/src/app/(tabs)/index.tsx` only for type/prop fallout if required; preserve existing render gate (`runRate.data ? <RunRateCard .../> : null`).
- [x] 4.7 Run `pnpm test:run-rate-hook` and confirm GREEN.

## Phase 5: Locale Copy & Dead-Key Cleanup

- [x] 5.1 Update `runRateProjection` in all 9 locales to explicit 14-day framing with `~{{projection}}`: `mobile/src/i18n/locales/en/analytics.json`, `es-419/analytics.json`, `es-AR/analytics.json`, `es-ES/analytics.json`, `pt-BR/analytics.json`, `pt-PT/analytics.json`, `fr-FR/analytics.json`, `it-IT/analytics.json`, `de-DE/analytics.json`.
- [x] 5.2 Update `runRateA11yNoDelta` in the same 9 locale files to announce month, MTD, and projected close with 14-day recent-pace framing; no baseline/delta wording.
- [x] 5.3 Before deleting keys, run a repo grep for `runRateA11y` (exact old key usage), `runRateSourceMom`, `runRateSourceFallback`, `runRateBadge`, `runRateFallbackMoreAmount`, `runRateFallbackLessAmount`, `runRateFallbackSameAmount` under `mobile/src` and `mobile/scripts`.
- [x] 5.4 Remove only confirmed-dead run-rate baseline keys from the 9 locale files; keep `runRateKicker`, `runRateProjection`, `runRateA11yNoDelta`. NOTE: NOT removed — grep showed runtime/test references (`spend-delta.ts`, i18n parity/stub, charts). Deleting would break shared contracts; kept keys.
- [x] 5.5 If any key is still referenced by runtime/tests, do not delete it; update the reference or record the blocker in task notes. NOTE: blocker recorded in apply-progress; updated affected tests/stub instead.

## Phase 6: Verification & Regression

- [x] 6.1 Run targeted harnesses: `cd mobile && pnpm test:run-rate && pnpm test:run-rate-hook`.
- [x] 6.2 Run `cd mobile && pnpm test:home` if Home/run-rate wiring or assertions changed; otherwise run it as a quick regression check when cheap.
- [x] 6.3 Run full verification: `cd mobile && pnpm test`. Fix pass (2026-12-24): full `pnpm test` EXIT=0, 0 failed across all sub-harnesses; `pnpm test:categories` standalone 40 pass; `pnpm test:i18n-catalog-parity` 82 pass after updating pins to the intentional 14-day copy keys/counts (es-ES/pt-PT gained run-rate keys per spec).
- [x] 6.4 Run typecheck: `cd mobile && pnpm typecheck` ✅.
- [x] 6.5 Run dead-key/wording audit: `cd mobile && grep -rn "runRateSourceMom\|runRateSourceFallback\|runRateBadge\|runRateFallbackMoreAmount\|runRateFallbackLessAmount\|runRateFallbackSameAmount" src scripts`. Grep found live runtime/test references (`spend-delta.ts`, catalog-parity pins, react-i18next stub, charts), so keys were kept (unsafe to delete); spotted no "al ritmo actual" in the 9 updated `runRateProjection`/`runRateA11yNoDelta` values.
- [x] 6.6 Confirm acceptance criteria from spec/proposal: front-loaded case uses median, window clamps to current month, missing days zero-filled, all-zero recent window => projection==MTD when gate passes, no baseline dependency, 9 locales updated, tests/typecheck green.

## Phase 7: Verification Remediation — CRITICAL UNTESTED + Warnings (strict TDD)

- [x] 7.1 RED/GREEN REQ-7 tap navigation: add `run-rate card tap navigates to the Analytics tab` and `... for any month and figures` in `scripts/test-charts.mjs` using `expo-router` `__lastNav()`; sabotage `router.push('/analytics')` → `'/settings'` (RED: 2 fail), restore (GREEN: 268 pass).
- [x] 7.2 RED/GREEN chart copy warning: assert `'Si seguís como estos últimos 14 días, cerrarías el mes en ~' + formatCurrencyWhole(...)` in `scripts/test-charts.mjs`; sabotage `runRateProjection` stub to legacy copy (RED: 1 fail), restore (GREEN: 268 pass).
- [x] 7.3 RED/GREEN REQ-6 household isolation: add 2 tests in `scripts/test-run-rate-hook.mjs` proving `readMonthlyCacheRows(userId, [monthKey])` is scoped to `useSessionUser().userId` and no household row/fallback leaks; sabotage hook userId → `'household-shared-id'` (RED: 3 fail), restore (GREEN: 11 pass).
- [x] 7.4 RED/GREEN REQ-5 no empty placeholder: add `scripts/test-run-rate-home.mjs` + `scripts/tsconfig.run-rate-home-test.json` + `scripts/test-stubs/run-rate-home.ts` rendering the real `src/app/(tabs)/index.tsx` with `FlatList` `<View>` header slot assertions for empty personal data and `<3` spend days plus a positive `>=3` spend-day `RunRateCard` triangulation; sabotage `null` branch to render a generic focusable placeholder (RED: 2 fail), restore (GREEN: 3 pass).
- [x] 7.5 Wire `"test:run-rate-home"` into `package.json` `"test"` chain and `git add scripts/test-run-rate-home.mjs` so `test-doc-citations.mjs` tracked-tree guard passes.
- [x] 7.6 Update `RunRateCard.tsx` JSDoc to English 14-day median wording and fix stale comment in `src/app/(tabs)/index.tsx`; fix `scripts/test-run-rate.mjs:181` title `(odd window)` → `(even window)`.
- [x] 7.7 Full verification: targeted `pnpm test:run-rate` (11 pass), `pnpm test:run-rate-hook` (11 pass), `pnpm test:run-rate-home` (3 pass), `pnpm test:charts` (268 pass), `pnpm test:home` (59 pass), then full `pnpm test` EXIT=0 and `pnpm typecheck` EXIT=0.

## Notes / Guardrails

- Strict TDD is active (`config.rules.apply.tdd: true`): do not implement lib/hook contract changes before RED cases exist.
- Do not add backend/DB/RPC/migration work.
- Do not aggregate household data or mix currencies.
- Do not fabricate numbers on read failure; preserve last-good on background refetch failure.
- No commit, push, or PR creation tasks are included.
