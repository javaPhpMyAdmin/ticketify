## Exploration: month-run-rate-recent-median

### Current State

The "Ritmo del mes" card is a Home-only, client-side, personal-only projection over the `monthly_user_totals` cache. It renders only for the selected month when that month is the current month and all visibility gates pass.

- `src/features/home/lib/runRate.ts` (`aggregateRunRate(rows, referenceDate)`) is the pure source of truth. It computes:
  - `mtd`: sum of `daily_totals` entries for the current month on or before `referenceDate` (`YYYY-MM-DD`, device-local; future/foreign keys clamped out).
  - spend-day gate: hides when fewer than 3 spend days (`value > 0`, on/before reference date).
  - baseline: previous month's same-calendar-day window (days 1..N). If unavailable/`<= 0`, falls back to mean of up to 3 preceding completed months prorated by `dayOfMonth / daysInMonth`.
  - `deltaPct`: signed percent vs baseline, rounded to 1 decimal, `-0` normalized to `0`.
  - `projection`: linear extrapolation `(mtd / dayOfMonth) * daysInMonth` (raw; formatted at display).
  - returns `null` when current row missing, <3 spend days, no baseline rows, or baseline `<= 0`.
- `src/features/home/hooks/useRunRate.ts` reads the current month + 4 previous months in one batch (`readMonthlyCacheRows`) under `queryKeys.monthlyCachePrefix(userId)` with key suffix `['run-rate', monthKey]`. It gates by `isCurrent && !!userId`, triggers `triggerMonthlyRecalc` once on current-month cache miss (idempotent RPC), keeps last-good data on background refetch failure (`isError && !hasData` hides; error-with-data keeps), filters rows to viewer currency only (`useSettingsStore.currency`), and computes with `todayLocalISO()`.
- `src/features/home/components/RunRateCard.tsx` is presentational. It shows kicker `runRateKicker`, MTD (`formatCurrencyWhole`), and projection copy `runRateProjection` ("Al ritmo actual cerrarás en ~{{projection}}"). It no longer renders the delta/baseline badge, but still receives `RunRateResult` (which carries `baseline/deltaPct/source`) and uses `runRateA11yNoDelta` for accessibility. Tap navigates to `/analytics`.
- `src/app/(tabs)/index.tsx` mounts the card in `ListHeaderComponent` between the month selector and the budget card: `{runRate.data ? <RunRateCard result={runRate.data} currency={currency} monthKey={monthKey} /> : null}`. Null collapses with no placeholder.
- i18n: `analytics.json` carries run-rate keys in all shipped locales (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE`). Relevant keys: `runRateKicker`, `runRateProjection`, `runRateA11yNoDelta` (used), plus currently-unused-in-UI delta/baseline keys (`runRateA11y`, `runRateSourceMom`, `runRateSourceFallback`, `runRateBadge`, `runRateFallbackMoreAmount/LessAmount/SameAmount`).
- Tests: `scripts/test-run-rate.mjs` (pure aggregator, 14+ cases) + `scripts/test-run-rate-hook.mjs` (real hook mount, jsdom/react-query/act). Both wired into `package.json` (`test:run-rate`, `test:run-rate-hook`) and the main `pnpm test` chain. TS configs: `scripts/tsconfig.run-rate-test.json`, `scripts/tsconfig.run-rate-hook-test.json`.
- Existing SDD context: `openspec/specs/monthly-run-rate/spec.md` (canonical), archived change `openspec/changes/archive/2026-09-09-month-run-rate/` (proposal/design/tasks/spec delta). The spec currently codifies linear projection (`MTD / dayOfMonth * daysInMonth`), MoM baseline + historical fallback, and baseline-dependent visibility/gating.

### Why the Current Formula Fails for Front-Loaded Months

The projection extrapolates the month-to-date average over the whole month: `projection = (mtd / dayOfMonth) * daysInMonth`. This assumes every remaining day will behave like the average of all elapsed days, including early one-off spikes.

Example (user-reported): MTD $41,963 on day 23 of a 31-day month => `(41963 / 23) * 31 ≈ 56,559`. If the big expense happened early and recent daily spend is much lower, the formula keeps carrying that spike through the remaining 8 days and overstates month-end. The opposite also happens (slow start, late spike), but the reported pain is front-loaded overstatement.

Root cause is structural, not copy: the estimator weights all elapsed days equally and is anchored to month start, so it has poor responsiveness to recent pace.

### Affected Areas

- `mobile/src/features/home/lib/runRate.ts` — projection formula/gates/result shape. Today it owns baseline/delta/fallback and hides when baseline unavailable. New formula removes baseline dependency but adds "last 14 calendar days" window selection and median computation.
- `mobile/src/features/home/hooks/useRunRate.ts` — data window may shrink (current month row is enough for MTD + recent window; previous 4 months become unnecessary for projection). Cache-miss/recalc, viewer-currency filter, day-flip (`todayLocalISO`) behavior remain relevant.
- `mobile/src/features/home/components/RunRateCard.tsx` — copy key stays `runRateProjection` but text changes to "Si seguís como estos últimos 14 días, cerrarías en ~$X" / equivalent per locale. A11y label should match the new honest framing (current no-delta label says "al ritmo actual..." and will drift).
- `mobile/src/app/(tabs)/index.tsx` — no structural change expected; mount/gating contract (`data ? render : null`) stays.
- `mobile/src/i18n/locales/*/analytics.json` (9 locales: en, es-419, es-AR, es-ES, pt-BR, pt-PT, fr-FR, it-IT, de-DE) — update `runRateProjection` and `runRateA11yNoDelta` (and any tests/snap expectations if present). Decide whether to keep or remove now-unused delta/baseline keys (`runRateA11y`, `runRateSourceMom/Fallback`, `runRateBadge`, `runRateFallback*`); removing is cleaner but requires confirming no runtime references.
- `mobile/scripts/test-run-rate.mjs` — rewrite/extend cases for median window, zero-fill missing days, <14 elapsed days, all-zero recent window, front-loaded example, future/foreign-key clamp, month boundaries.
- `mobile/scripts/test-run-rate-hook.mjs` — update fixtures/expectations for new result shape and possibly narrower read window; keep cache-miss, last-good error policy, past-month gate, viewer-currency filter coverage.
- `mobile/scripts/tsconfig.run-rate-test.json` / `tsconfig.run-rate-hook-test.json` — only if imports/paths change.
- `mobile/src/types/index.ts` — no schema change; `MonthlyTotalsCacheRow.daily_totals` already supports the needed read.
- OpenSpec: `openspec/specs/monthly-run-rate/spec.md` (canonical) will need a delta spec/update during sdd-spec/archive; archived `2026-09-09-month-run-rate` remains historical.

### Approaches Considered

1. **Copy-only softening (no math change)** — keep linear formula, change copy to sound less certain.
   - Pros: smallest diff, no math/regression risk.
   - Cons: does not fix the wrong number; users still see inflated projection. Rejected by product intent.

2. **Shorter linear window (last 7 calendar days average)** — `MTD + avg(last7) * remaining`.
   - Pros: simple, responsive.
   - Cons: 7-day average is still sensitive to one spike inside the window; "7" felt arbitrary in discussion. Not chosen.

3. **Recent calendar-day median, 14-day window (CHOSEN)** — `projection = MTD + median(dailyTotals[last 14 calendar days of current month, zero-filled]) * daysRemaining`.
   - Pros: median resists one-off spikes (front-loaded case), uses recent pace, easy to explain honestly, deterministic/pure. Zero-fill matches "calendar day with no spend = 0" reality.
   - Cons: median can be $0 when many recent no-spend days exist (common for sparse spenders) => projection collapses to MTD; may understate for users who spend in bursts. Window boundary (14) is a product heuristic.

4. **Trimmed mean / outlier-clipped mean (last 14 days)** — drop min/max or clip percentiles, then average.
   - Pros: keeps some magnitude sensitivity while reducing outliers.
   - Cons: more complex, harder to explain/test, still tunable; no clear gain over median for this case.

5. **MoM/exponential weighting / ML-ish projection** — blend historical month shape or weighted recent days.
   - Pros: potentially smoother.
   - Cons: over-engineered, needs more data/assumptions, conflicts with "no fabricated numbers / easy to trust" goal.

**Chosen direction (user-confirmed):** option 3 — pure daily median of the last 14 calendar days of the current month; do not mix previous-month days; include zero-spend days as 0; no outlier trimming beyond median; copy "Si seguís como estos últimos 14 días, cerrarías en ~$X".

### Impact Surface

- Code: `runRate.ts`, `useRunRate.ts`, `RunRateCard.tsx`, possibly `index.ts` only for prop/type fallout, `features/home/index.ts` barrel only if exports/types change.
- Tests (strict TDD): `scripts/test-run-rate.mjs`, `scripts/test-run-rate-hook.mjs`; run `pnpm test` (repo chain). Also `pnpm typecheck` per acceptance convention.
- i18n: update run-rate copy/a11y in 9 locale `analytics.json` files. `es-AR` currently overrides projection with "cerrarás/cerrarías" voseo form (`cerrás`) — preserve locale voice. `es-419`/`es-ES`/`pt`/`fr`/`it`/`de`/`en` need equivalent meaning (explicit 14-day window).
- Specs: `openspec/specs/monthly-run-rate/spec.md` requirements REQ-2/REQ-3/REQ-4/REQ-5/REQ-7 (and scenarios) no longer match; new change will delta-spec the projection/gating/copy contract.
- No DB/migrations/RPC/Edge Functions. No analytics route changes. No household data path.

### Risks and Edge Cases

- **Early month (<14 elapsed days):** window must clamp to month start (days 1..dayOfMonth), not borrow from previous month. Fewer samples increases volatility; median may be 0.
- **All-zero recent window:** if the last 14 calendar days are all zero-spend (or missing => zero-filled), median is 0 and projection becomes MTD. That is mathematically consistent but can look "stuck"; decide whether to hide in that case (product-safe) or show MTD.
- **Sparse spenders / bursty spend:** median over zero-filled calendar days biases toward 0 when spend is infrequent. This is the main tradeoff vs mean; acceptable per confirmed decision but should be called out in specs/tests.
- **Missing `daily_totals` days:** treat as 0 only inside the defined recent window (per decision). Do not fabricate historical data outside current month.
- **Future-dated / foreign-month keys:** keep existing clamp (`key startsWith currentKey && key <= referenceDate`).
- **Timezone / day boundary:** keep `todayLocalISO()` (device-local) as reference; do not use UTC month/day logic.
- **Current-month cache miss / read failure:** preserve existing behavior (trigger recalc once; hide on initial error without data; keep last-good on background refetch failure).
- **Viewer-currency filtering:** keep filtering cache rows by `useSettingsStore.currency` before aggregation; mixed-currency months must not blend units.
- **Baseline/delta removal implications:** current aggregator computes baseline/delta and hides when baseline is unavailable/`<=0` or when no previous rows exist. The new formula does not need baseline at all. Removing this gate is safe for the projection itself but changes visibility: months that were hidden for "no baseline" could become visible (good) while months with no meaningful recent signal may need a new gate. Also remove/retire `baseline`, `deltaPct`, `source`, and related copy/a11y keys or keep dead strings unused; prefer deleting runtime references and cleaning keys only where safe.
- **Result shape / contract ripple:** `RunRateResult` currently requires `baseline/deltaPct/source`. Hook, card, tests, and any external imports (barrel) must be updated together. Barrel currently exports `RunRateResult` and `aggregateRunRate`.
- **A11y drift:** `runRateA11yNoDelta` currently says "al ritmo actual..." and omits the 14-day window; it must match the visible copy.
- **Locale parity:** all 9 locale files must stay key-consistent; parity tests may fail if keys are added/removed unevenly.

### Recommended Scope Boundaries / Non-Goals

- In scope: replace projection math with recent 14-calendar-day median (current month only, zero-filled), update copy/a11y, simplify gating to remove baseline dependency, update pure/hook tests, update spec delta.
- Keep: personal-only, viewer-currency single series, current-month-only visibility, >=3 spend-days gate (unless explicitly re-decided), cache-miss recalc, last-good error policy, tap to Analytics, card placement.
- Non-goals: no backend/SQL/RPC/migration; no household run-rate; no analytics-screen changes; no settings toggle; no trimmed mean / configurable window; no mixing previous-month days; no currency conversion; no new visual redesign beyond copy.

### Verification Notes

- Strict TDD is active (`openspec/config.yaml`): write/update failing tests first for the new math/gating/copy contract, then implement.
- Minimum automated checks: `pnpm test:run-rate`, `pnpm test:run-rate-hook`, then `pnpm test`; also `pnpm typecheck`.
- Add/adjust cases: front-loaded example (MTD 41963, day 23/31), recent zero-filled days counted as 0, window clamps at month start (<14 elapsed), no previous-month mixing, all-zero window behavior, existing clamps (future/foreign keys), cache miss/refetch/error and viewer-currency filter.
- Manual sanity (post-impl): current month shows new copy with 14-day framing; past month hidden; sparse recent days behave as specified; no card on initial read error.

### Ready for Proposal

Yes. The code map, risks, and chosen formula are clear. Next step: create `sdd-propose` for `month-run-rate-recent-median` with the confirmed decisions above (14-day calendar median, zero-filled, no previous-month mix, explicit 14-day copy, keep >=3 spend-days gate, simplify/remove baseline gating).
