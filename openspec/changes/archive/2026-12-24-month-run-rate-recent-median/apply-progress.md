# Apply Progress: month-run-rate-recent-median

## Status
- Mode: Strict TDD (active)
- Date: 2026-12-23 (fix pass: 2026-12-24)
- Change: month-run-rate-recent-median

## Completed Tasks
- [x] 1.1 Update `mobile/scripts/test-run-rate.mjs` fixtures/helpers for new `RunRateResult` shape (`{ mtd, projection }` only). Removed baseline/delta/source/MoM/fallback expectations.
- [x] 1.2 Add RED case: front-loaded month projects by recent median, not MTD average (MTD 41963, day 23/30, last-14 zero-filled median 200 => projection 43363; not `(41963/23)*30`).
- [x] 1.3 Add RED case: window clamped to current month start on early month (2026-09-05 => 2026-09-01..05 only, no previous-month days; missing days inside range count as 0).
- [x] 1.4 Add RED case: missing calendar days inside last-14 window count as zero (only day 20=900 and day 18=300 present in 14-day window => median over 12 zeros + 300 + 900).
- [x] 1.5 Add RED case: pure median uses no outlier trimming (single large value remains; even-window average covered).
- [x] 1.6 Add RED case: all-zero recent window yields `projection == mtd` when >=3 spend-days gate passes.
- [x] 1.7 Add RED case: visibility gate hides when <3 spend days, current-month row missing, or `daily_totals` empty.
- [x] 1.8 Add RED case: no previous-month baseline rows required.
- [x] 1.9 Add RED case: future-day entries and foreign-month keys ignored for spend-day count/MTD/window inputs.
- [x] 1.10 Ran `pnpm test:run-rate` RED: 1 passed, 10 failed (contract mismatch/null from old baseline logic). Fixed one RED fixture arithmetic (MTD sum) then re-ran; failures remained contract-related.
- [x] 2.1 Replaced `RunRateResult` with `{ mtd, projection }`; removed baseline/delta/source logic.
- [x] 2.2 Added internal helpers: zero-filled recent current-month window (`max(1, dayOfMonth-13)..dayOfMonth`, missing => 0) and pure `median(values)`.
- [x] 2.3 Implemented projection `mtd + median(window) * (daysInMonth - dayOfMonth)`; kept `MIN_SPEND_DAYS=3`, current-row gate, ISO day filtering, deterministic reference date.
- [x] 2.4 Removed previous-month/MoM/fallback baseline reads/branches and unused `previousMonthKey` import from `runRate.ts`.
- [x] 2.5 Ran `pnpm test:run-rate` GREEN: 11 passed.
- [x] 3.1 Updated `scripts/test-run-rate-hook.mjs` for new shape (`{ mtd, projection }`, no baseline/delta/source).
- [x] 3.2 Replaced 5-month trailing batch expectation with single current-month read `[monthKey]`.
- [x] 3.3 Adjusted cache-miss case: current month miss triggers `triggerMonthlyRecalc` once and refetch populates result (no double-fire).
- [x] 3.4 Kept/adjusted cases: past month => no reads/recalc, null; no user => no reads; initial read error with no data => null and no recalc; background refetch failure with existing data => keeps last-good.
- [x] 3.5 Kept/adjusted viewer-currency filtering only (mixed-currency rows do not blend).
- [x] 3.6 Added/adjusted case: current-month row with sufficient spend days and no previous-month rows returns visible result.
- [x] 3.7 Ran `pnpm test:run-rate-hook` RED: 3 passed, 6 failed (timeouts/null due to old 5-key/shape contract).
- [x] 4.1 `useRunRate.ts` reads only `[monthKey]`; removed trailingMonthKeys/previous-month logic.
- [x] 4.2 Kept hook behavior: `enabled: isCurrent && !!userId`, shared `monthlyCachePrefix` query key shape, cache-miss recalc guard, `todayLocalISO()` outside memo, viewer-currency filter.
- [x] 4.3 Kept error contract: initial error without data => null; background refetch error with data => last-good.
- [x] 4.4 `RunRateCard.tsx` already used projection-only contract/copy keys; verified no code change needed.
- [x] 4.5 `home/index.ts` exports unchanged; type alias follows new `RunRateResult`.
- [x] 4.6 `app/(tabs)/index.tsx` no fallout changes needed.
- [x] 4.7 Ran `pnpm test:run-rate-hook` GREEN: 9 passed.
- [x] 5.1 Updated `runRateProjection` in 9 locales (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE`) to explicit 14-day framing with `~{{projection}}`.
- [x] 5.2 Updated `runRateA11yNoDelta` in same 9 locales to 14-day recent-pace framing; no baseline/delta wording.
- [x] 5.3 Repo grep before deletion showed runtime/test references for old run-rate baseline keys (`runRateA11y`, `runRateSourceMom/Fallback`, `runRateBadge`, `runRateFallback*`) in `src/lib/spend-delta.ts`, `scripts/test-i18n-catalog-parity.mjs`, `scripts/test-stubs/react-i18next.ts`, `scripts/test-charts.mjs`.
- [x] 5.4 Did NOT remove those keys (not safe/dead). Removed only stale run-rate expectations in tests touched by this contract (`test-charts` run-rate case, react-i18next stub run-rate strings, catalog-parity es-AR run-rate assertion updated to no-delta 14-day key).
- [x] 5.5 Recorded blocker: global dead-key cleanup unsafe because `spend-delta` and parity/stub tests still reference old keys.
- [x] 6.1 `pnpm test:run-rate && pnpm test:run-rate-hook` ✅
- [x] 6.2 `pnpm test:home` ✅ (59 passed)
- [x] 6.3 `pnpm test` (full) ✅ EXIT=0 in fix pass (2026-12-24). Earlier aggregate ELIFECYCLE after categories and 4 `test:i18n-catalog-parity` failures were resolved in the working tree; `pnpm test:categories` standalone ✅ (40 passed).
- [x] 6.4 `pnpm typecheck` ✅
- [x] 6.5 Dead-key/wording audit: old baseline keys still referenced outside run-rate (kept). New run-rate projection copy no longer uses "al ritmo actual" / "At the current pace..." in the 9 locale `runRateProjection`/`runRateA11yNoDelta` values.
- [x] 6.6 Acceptance criteria met for runtime contract: median recent 14 days, month-clamped zero-filled window, no baseline dependency, all-zero recent window => projection==MTD when gate passes, 9 locales updated, targeted tests/typecheck/home green.
- [x] 6.7 Fix pass — `pnpm test:i18n-catalog-parity` ✅ 82 passed, 0 failed. Diagnosed the 4 stale pins from prior pass in `scripts/test-i18n-catalog-parity.mjs` (already updated in working tree): es-ES Peninsular divergent-leaf count 46→48 (analytics 9→11), two new SHA-256 value pins (`analytics.runRateProjection`, `analytics.runRateA11yNoDelta`), es-AR a11y assertion switched from `runRateA11y`/`{{deltaAmount}}` to `runRateA11yNoDelta`/`{{projection}}` + 14-day framing, sparse totals pt-PT 360→362 and es-ES 130→132 (131 + de-DE label). No unrelated assertions weakened.
- [x] 6.8 Fix pass — grep dead-key audit under `mobile/src` + `mobile/scripts` (excluding locale JSON) confirmed old baseline keys are NOT dead: `runRateFallbackSameAmount`/`MoreAmount`/`LessAmount` are used at runtime by `src/lib/spend-delta.ts:219,253,254`; `runRateSourceFallback`/`runRateFallback*` are SHA-pinned by `scripts/test-i18n-catalog-parity.mjs`; `runRateSourceMom`/`runRateA11y` appear in `scripts/test-stubs/react-i18next.ts`; `runRateBadge` is asserted in `scripts/test-charts.mjs:3556`. Kept all baseline keys; no unsafe removals.
- [x] 6.9 Fix pass — targeted `pnpm test:run-rate` ✅ (11), `pnpm test:run-rate-hook` ✅ (9), `pnpm test:home` ✅ (59), `pnpm test:i18n-catalog-parity` ✅ (82), full `pnpm test` ✅ (EXIT=0, all sub-harnesses 0 failed), `pnpm typecheck` ✅.
- [x] 7.1 RED/GREEN REQ-7 tap navigation: added `run-rate card tap navigates to the Analytics tab` + `... for any month and figures` in `scripts/test-charts.mjs` using `expo-router` `__lastNav()`; sabotage `router.push('/analytics')` → `'/settings'` (RED: 2 fail), restore (GREEN: 268 pass).
- [x] 7.2 RED/GREEN chart copy warning: assert `'Si seguís como estos últimos 14 días, cerrarías el mes en ~' + formatCurrencyWhole(...)` in `scripts/test-charts.mjs`; sabotage `runRateProjection` stub to legacy copy (RED: 1 fail), restore (GREEN: 268 pass).
- [x] 7.3 RED/GREEN REQ-6 household isolation: added 2 tests in `scripts/test-run-rate-hook.mjs` proving `readMonthlyCacheRows(userId, [monthKey])` scoped to `useSessionUser().userId`, no household row/fallback leaks; sabotage hook userId → `'household-shared-id'` (RED: 3 fail), restore (GREEN: 11 pass).
- [x] 7.4 RED/GREEN REQ-5 no empty placeholder: added `scripts/test-run-rate-home.mjs`, `scripts/tsconfig.run-rate-home-test.json`, `scripts/test-stubs/run-rate-home.ts` rendering real `src/app/(tabs)/index.tsx` with `FlatList` header-slot assertions for empty personal data and `<3` spend days plus `>=3` spend-day `RunRateCard` triangulation; sabotage `null` branch to render a generic focusable placeholder (RED: 2 fail), restore (GREEN: 3 pass).
- [x] 7.5 Wired `"test:run-rate-home"` into `package.json` `"test"` chain and `git add scripts/test-run-rate-home.mjs` so `test-doc-citations.mjs` tracked-tree guard passes.
- [x] 7.6 Updated `RunRateCard.tsx` JSDoc to English 14-day median wording, stale comment in `src/app/(tabs)/index.tsx`, and `scripts/test-run-rate.mjs:181` title `(odd window)` → `(even window)`.
- [x] 7.7 Final verification: targeted `pnpm test:run-rate` (11), `pnpm test:run-rate-hook` (11), `pnpm test:run-rate-home` (3), `pnpm test:charts` (268), `pnpm test:home` (59), then full `pnpm test` EXIT=0 and `pnpm typecheck` EXIT=0.

## Files Changed
- `mobile/src/features/home/lib/runRate.ts` (new median/zero-fill projection contract)
- `mobile/src/features/home/hooks/useRunRate.ts` (single current-month read, same guards/error behavior)
- `mobile/scripts/test-run-rate.mjs` (rewritten for new contract + RED cases)
- `mobile/scripts/test-run-rate-hook.mjs` (rewritten for new contract + RED cases)
- `mobile/src/i18n/locales/en/analytics.json`
- `mobile/src/i18n/locales/es-419/analytics.json`
- `mobile/src/i18n/locales/es-AR/analytics.json`
- `mobile/src/i18n/locales/es-ES/analytics.json`
- `mobile/src/i18n/locales/pt-BR/analytics.json`
- `mobile/src/i18n/locales/pt-PT/analytics.json`
- `mobile/src/i18n/locales/fr-FR/analytics.json`
- `mobile/src/i18n/locales/it-IT/analytics.json`
- `mobile/src/i18n/locales/de-DE/analytics.json`
- `mobile/scripts/test-charts.mjs` (run-rate card fixture/assertion aligned to new shape/14-day label)
- `mobile/scripts/test-stubs/react-i18next.ts` (run-rate stub copy aligned to 14-day framing)
- `mobile/scripts/test-i18n-catalog-parity.mjs` (es-AR run-rate assertion aligned to no-delta 14-day key)
- `mobile/src/features/home/components/RunRateCard.tsx` (JSDoc aligned to 14-day median wording; no behavior change)
- `mobile/src/app/(tabs)/index.tsx` (stale "AND a baseline" comment corrected; render gate unchanged)
- `mobile/scripts/test-charts.mjs` (visible `~`/14-day assertion + 2 REQ-7 tap navigation tests)
- `mobile/scripts/test-run-rate-hook.mjs` (2 REQ-6 household-isolation tests)
- `mobile/scripts/test-run-rate-home.mjs` (new REQ-5 Home render harness; staged via `git add` to satisfy doc-citations guard)
- `mobile/scripts/tsconfig.run-rate-home-test.json` (new harness TS config)
- `mobile/scripts/test-stubs/run-rate-home.ts` (new composite Home stub re-exporting real `RunRateCard`/`useRunRate`)
- `mobile/scripts/test-stubs/react-native.ts` (host `FlatList<T>` forwarding header/empty props)
- `mobile/scripts/test-stubs/components.ts` (`Fab`, `MonthlyBudgetCardSkeleton`, `ReceiptRowSkeleton`, `accessibilityState`)
- `mobile/scripts/test-stubs/useHomeFeed.ts` (`monthKeyToLabel` stub)
- `mobile/package.json` (`test:run-rate-home` script wired into `test` chain)

## Not Changed (verified)
- `mobile/src/features/home/index.ts` (exports already compatible)
- `mobile/src/features/home/lib/runRate.ts` and `mobile/src/features/home/hooks/useRunRate.ts` (no new behavior changes in remediation pass; RED sabotages restored)
- No backend/DB/RPC/migrations

## TDD Evidence

| Task slice | RED | GREEN | REFACTOR/Notes |
|---|---|---|---|
| Pure run-rate contract (`runRate.ts` + `test-run-rate.mjs`) | `pnpm test:run-rate` => 1 pass / 10 fail (old contract/null) | `pnpm test:run-rate` => 11 pass | Extracted `buildRecentWindow` + `median` helpers; kept deterministic referenceDate filtering |
| Hook contract (`useRunRate.ts` + `test-run-rate-hook.mjs`) | `pnpm test:run-rate-hook` => 3 pass / 6 fail (old 5-key/shape) | `pnpm test:run-rate-hook` => 9 pass | Preserved query key/prefix, recalc dedupe, currency filter, last-good error policy |
| Locale/copy + compatibility tests | Existing tests/grep showed old wording/shape assumptions | `pnpm test:home` 59 pass, `pnpm test:charts` 266 pass, `pnpm typecheck` pass | Did not remove unsafe shared keys; adjusted only affected tests |
| Catalog parity pin fix + full regression (fix pass) | Prior pass recorded 4 parity pin/shape failures (76 pass/4 fail) and aggregate ELIFECYCLE | `pnpm test:i18n-catalog-parity` 82 pass/0 fail, `pnpm test` EXIT=0, `pnpm typecheck` pass | Pins updated to intentional 14-day copy keys/counts; dead-key grep confirmed baseline keys still live; no unrelated assertions weakened |
| REQ-7 tap + chart copy (`test-charts.mjs`) | Router sabotage `'/settings'` => 2 fail; legacy stub copy => 1 fail | `pnpm test:charts` 268 pass | `__lastNav()` confirms `'push:/analytics'` for arbitrary month/figures; visible `~` + 14-day copy asserted |
| REQ-6 household isolation (`test-run-rate-hook.mjs`) | Hook userId sabotage `'household-shared-id'` => 3 fail (2 new + existing pin) | `pnpm test:run-rate-hook` 11 pass | Single `[monthKey]` read scoped to `useSessionUser().userId`; no household fallback |
| REQ-5 no empty placeholder (`test-run-rate-home.mjs`) | Generic focusable placeholder sabotage in `index.tsx` null branch => 2 fail | `pnpm test:run-rate-home` 3 pass | `FlatList` header child-slot assertion catches any placeholder/skeleton even with generic copy; `>=3` spend-day triangulation confirms real card mounts |

## Risks / Deviations
- Dead baseline run-rate keys remain in locale files because shared runtime/tests (`spend-delta`, i18n parity/stub, charts) still reference them; safe deletion requires broader contract cleanup.
- Prior `pnpm test` aggregate ELIFECYCLE and 4 `test:i18n-catalog-parity` pin failures resolved in fix pass; full `pnpm test` now exits 0 with 0 failed across all sub-harnesses and `pnpm typecheck` passes.
- Delivery decision from orchestrator: single PR / `size:exception` accepted (no chained PRs). Work kept minimal/coherent.
- `scripts/test-doc-citations.mjs` validates every `node <file>` in the master `pnpm test` chain against `git ls-files`; added `scripts/test-run-rate-home.mjs` was staged via `git add` (no commit) so full `pnpm test` stays green.
- Orchestrator pre-existing working-tree diffs (`scripts/test-i18n-catalog-parity.mjs`, `scripts/test-stubs/react-i18next.ts`, etc.) left untouched.
