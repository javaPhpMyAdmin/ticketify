# Design: Month Run-Rate Recent Median

## Technical Approach

Replace the linear MoM-baseline run-rate with a current-month recent-pace estimator (per delta spec REQ-4/5/6/7). `aggregateRunRate` becomes a pure median-over-window projection: `projection = mtd + median(last14CalendarDaysCurrentMonthZeroFilled) * daysRemaining`. The hook reads only the current-month cache row (no 4 previous months). The card keeps the same slot/press behavior but renders 14-day copy and no baseline/delta semantics. Strict TDD: update `test-run-rate.mjs` and `test-run-rate-hook.mjs` first (RED), then minimal implementation (GREEN).

## Architecture Decisions

### Decision: Narrow `RunRateResult` to projection-only contract
- **Choice**: `RunRateResult = { mtd: number; projection: number }` (remove `baseline`, `deltaPct`, `source`).
- **Alternatives considered**: Keep old fields nullable/unused; add `median` field.
- **Rationale**: Spec removes baseline/delta/source (REQ-2/3 removed, REQ-7). Extra fields create dead contract surface and force fake values. `median` is not displayed; keep it internal to the pure function.

### Decision: Hook reads current month only
- **Choice**: `readMonthlyCacheRows(userId, [monthKey])` and query key keeps `[..., 'run-rate', monthKey]` under `monthlyCachePrefix`.
- **Alternatives considered**: Keep 5-month batch for cache warmth.
- **Rationale**: Baseline rows are unused (REQ-6/NFR-1). Single-row read reduces IO and simplifies miss/refetch reasoning. Existing prefix keeps invalidation behavior. Recalc trigger remains: when batch resolved without current row, call `triggerMonthlyRecalc` once (same guard pattern).

### Decision: Deterministic zero-filled calendar median
- **Choice**: Build window days `d = start..end` where `end = dayOfMonth`, `start = max(1, end-13)`; value per day = `daily_totals[YYYY-MM-DD] ?? 0` (missing key => 0). Sort numeric ascending; median = middle (odd) or `(a+b)/2` (even). No trimming, no rounding inside median.
- **Alternatives considered**: Mean/trimmed mean; ignore missing days; previous-month spillover.
- **Rationale**: Matches spec exactly (REQ-4). Zero-fill makes sparse recent periods conservative (can yield 0). Deterministic/pure for fixed `referenceDate`.

### Decision: Keep existing visibility gates, only remove baseline dependency
- **Choice**: Keep `isCurrent` hook gate, current-row existence, `MIN_SPEND_DAYS = 3` counted from current-month non-zero entries on/before `referenceDate`, initial-error-without-data hide, last-good on refetch error, viewer-currency filtering.
- **Alternatives considered**: Gate on window median/non-zero window.
- **Rationale**: Spec REQ-5 keeps >=3 spend-days gate and explicitly allows all-zero recent window => projection == MTD when gate passes. Baseline is no longer required.

### Decision: Locale key strategy = update in place, delete confirmed-dead keys
- **Choice**: Update `runRateProjection` and `runRateA11yNoDelta` text in all 9 locales (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE`) to explicit 14-day framing. Remove `runRateA11y`, `runRateSourceMom`, `runRateSourceFallback`, `runRateBadge`, `runRateFallbackMoreAmount`, `runRateFallbackLessAmount`, `runRateFallbackSameAmount` only after `grep` confirms no runtime references.
- **Alternatives considered**: Add new keys and keep old ones.
- **Rationale**: Avoids dead-copy drift; spec requires no "al ritmo actual"/baseline wording for run-rate projection. `runRateKicker` remains.

## Data Flow

    Home (monthKey) -> useRunRate(monthKey)
      -> readMonthlyCacheRows(userId,[monthKey]) [cache-miss => triggerMonthlyRecalc]
      -> filter rows by viewer currency (settings.currency)
      -> aggregateRunRate(viewerRows, todayLocalISO())
      -> RunRateCard({result,currency,monthKey}) -> t(runRateProjection/runRateA11yNoDelta)

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `src/features/home/lib/runRate.ts` | Modify | Remove MoM/fallback; add zero-filled 14-day window + median + projection; simplify result/gates. |
| `src/features/home/hooks/useRunRate.ts` | Modify | Read only current month; drop trailingMonthKeys/previous-month logic; keep cache-miss/refetch/error/currency behavior. |
| `src/features/home/components/RunRateCard.tsx` | Modify | Update prop/type JSDoc/comments; keep UI shape; use 14-day copy keys already wired (`runRateProjection`, `runRateA11yNoDelta`). |
| `src/features/home/index.ts` | Modify | Keep exports; type alias follows new `RunRateResult`. |
| `src/app/(tabs)/index.tsx` | Modify | No logic change expected; only type fallout if any. |
| `src/types/index.ts` | Modify | None expected (no contract change). |
| `src/i18n/locales/*/analytics.json` (9) | Modify | Update 14-day projection/a11y text; remove confirmed-dead run-rate baseline keys. |
| `scripts/test-run-rate.mjs` | Modify | TDD: front-loaded median, clamp-to-month-start, zero-fill missing days, all-zero-window=>MTD, <3 spend-days hide, no-baseline-needed, future/foreign day ignore. |
| `scripts/test-run-rate-hook.mjs` | Modify | TDD: single-key batch read, no previous-month fetch, cache-miss recalc once, initial error hides, refetch error keeps last-good, currency filter, past month no reads. |
| `scripts/test-home.mjs` | Modify | Only if run-rate mount/copy assertions exist; otherwise no change. |

## Interfaces / Contracts

```ts
export interface RunRateResult {
  mtd: number;
  projection: number; // MTD + median(last14 zero-filled) * daysRemaining
}

export function aggregateRunRate(
  rows: MonthlyTotalsCacheRow[],
  referenceDate: string, // YYYY-MM-DD local
): RunRateResult | null;

export function useRunRate(monthKey: string): { data: RunRateResult | null };
```

Internal helpers (non-exported, in `runRate.ts`): `buildRecentWindow(dailyTotals, monthKey, dayOfMonth) => number[]`, `median(values: number[]) => number`.

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| Unit (pure) | Median/window math, clamp, zero-fill, gates, all-zero-window valid, projection==MTD when median 0 | Update `scripts/test-run-rate.mjs`; run `pnpm test:run-rate`. |
| Hook/integration harness | Single-month read, no 5-key batch, cache-miss recalc once, error/null states, currency filter, past-month disabled | Update `scripts/test-run-rate-hook.mjs`; run `pnpm test:run-rate-hook`. |
| Regression | Home/run-rate wiring unchanged where expected | Run `pnpm test:home` if touched; full `pnpm test` + `pnpm typecheck`. |

TDD (strict): write failing cases for new contract before implementation; confirm RED then GREEN.

## Migration / Rollout

No migration. Runtime contract change is local to Home run-rate. Deploy-safe: no backend/schema change, cache rows unchanged. Rollback = revert commit(s).

## Open Questions

- [ ] Confirm whether any non-run-rate UI uses `runRateFallback*`/`runRateBadge`/`runRateSource*`; delete only if dead.
- [ ] `test-home.mjs` currently has no run-rate assertions; confirm no snapshot/string contract elsewhere expects old copy.
