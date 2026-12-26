# Proposal: Month Run-Rate Recent Median

## Intent

The Home run-rate card overstates month-end spend after front-loaded spikes because it linearly extrapolates `MTD / dayOfMonth * daysInMonth`. Replace it with a recent-pace estimator so the projection reflects how the user is spending now, not an early-month outlier.

## Scope

### In Scope
- Change projection to `MTD + median(last 14 calendar days of current month, zero-filled) * daysRemaining`.
- Clamp the 14-day window to elapsed month days (no previous-month data).
- Keep visibility gate: current month + current row + >= 3 spend days; hide on initial read error/no data.
- Update projection/a11y copy in all 9 locales to the explicit 14-day framing.
- Remove baseline/delta/source dependency from run-rate runtime contract and tests; clean dead run-rate refs/keys where safe.
- Update pure + hook tests (strict TDD) and monthly-run-rate delta spec.

### Out of Scope
- No backend/DB/RPC/migration, no household run-rate, no Analytics changes.
- No configurable window, no trimmed mean/outlier mode, no currency conversion.
- No card visual redesign beyond copy/contract updates.

## Capabilities

### New Capabilities
<!-- None. -->

### Modified Capabilities
- `monthly-run-rate`: Projection formula, visibility/gating contract, result shape, and copy/a11y change from MoM-baseline linear pace to recent 14-day calendar median.

## Approach

Use a pure deterministic median over a zero-filled calendar-day window built from `daily_totals` for `max(1, dayOfMonth-13)..dayOfMonth` in the selected month only (device-local `todayLocalISO`). Compute `projection = mtd + median(window) * (daysInMonth - dayOfMonth)`. Median(0-window)=0 yields `projection == MTD` (valid). Keep viewer-currency row filtering, cache-miss recalc, and last-good-on-refetch-error behavior. Narrow hook read window to current month only if baseline rows become unused.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `mobile/src/features/home/lib/runRate.ts` | Modified | Median window/projection; simplify gates/result shape. |
| `mobile/src/features/home/hooks/useRunRate.ts` | Modified | Drop baseline-row dependency; keep gating/cache/error behavior. |
| `mobile/src/features/home/components/RunRateCard.tsx` | Modified | New copy/a11y framing; prop/type fallout. |
| `mobile/src/features/home/index.ts` | Modified | Export/type updates if shape changes. |
| `mobile/src/app/(tabs)/index.tsx` | Modified | Type/prop fallout only if needed. |
| `mobile/src/i18n/locales/*/analytics.json` (9) | Modified | Update `runRateProjection`, `runRateA11yNoDelta`; remove dead delta keys if unreferenced. |
| `mobile/scripts/test-run-rate.mjs` | Modified | TDD cases for median/zero-fill/clamp/front-loaded/early month. |
| `mobile/scripts/test-run-rate-hook.mjs` | Modified | Shape/window/cache/error/currency cases. |
| `mobile/openspec/specs/monthly-run-rate/spec.md` | Modified (delta later) | Requirements updated via delta spec/archive. |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Sparse recent days make median 0 (projection == MTD) | Med | Accepted tradeoff; explicit copy says "last 14 days"; keep >=3 spend-days gate. |
| Result-shape ripple breaks imports/tests | Med | Update barrel/types/tests in same change; `pnpm typecheck`. |
| Locale drift across 9 files | Low | Update all locale keys together; run full `pnpm test`. |
| Baseline-gate removal exposes thin-data months | Low | Keep row + >=3 spend-days + current-month gates; no fabricated numbers. |

## Rollback Plan

Revert the change commit(s) to restore linear projection, baseline gating, old result shape, and prior locale keys. No data migration; cache rows unchanged.

## Dependencies

- Existing `monthly_user_totals.daily_totals` cache rows and `readMonthlyCacheRows`/recalc path.
- Confirmed product decisions (2026-12-23): 14-day pure median, zero-fill, no previous-month mix, explicit 14-day copy, keep >=3 spend-days gate.

## Success Criteria

- [ ] Front-loaded case no longer projects full-month average (e.g. MTD 41963, day 23/31 => MTD + median(last 14) * 8).
- [ ] Window uses only current-month elapsed days; missing days count as 0; <14 elapsed clamps to month start.
- [ ] All-zero recent window yields projection == MTD (not hidden) when >=3 spend-days gate passes.
- [ ] Card copy/a11y shows explicit 14-day framing in all 9 locales; no "al ritmo actual" baseline wording remains for run-rate projection.
- [ ] `pnpm test` and `pnpm typecheck` pass under strict TDD.
