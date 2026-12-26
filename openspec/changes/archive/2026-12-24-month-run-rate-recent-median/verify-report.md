## Verification Report

**Change**: `month-run-rate-recent-median`
**Version**: delta spec `monthly-run-rate` (single change)
**Mode**: Strict TDD
**Base**: `main@83d327d`
**Verdict**: PASS (re-verification after remediation; 23/23 scenarios COMPLIANT, 0 CRITICAL, 0 WARNING)

### Completeness
| Metric | Value |
|--------|-------|
| Tasks total | 47 (1.1–7.7) |
| Tasks complete | 47 |
| Tasks incomplete | 0 |
| Status | All tasks checked in `tasks.md` (incl. Phase 7 remediation) and confirmed in `apply-progress.md` |

### Build & Tests Execution
**Typecheck**: ✅ Passed
```text
$ pnpm typecheck
> tsc --noEmit
(no output, exit 0)
```

**Lint**: ✅ 0 errors (64 repo-wide warnings; 0 in changed files)
```text
$ pnpm lint
✖ 64 problems (0 errors, 64 warnings)
EXIT=0
```

**Full test suite**: ✅ Passed (EXIT=0, 2423 `ok` lines, 0 `FAIL` lines)
```text
$ pnpm test
... all sub-harnesses: 0 failed ...
EXIT=0
```
Known intentional offline noise (`[read] ... failed`, `[write] ... failed`, `[openExternalUrl] failed`) is expected stub output; the `all N tests passed` / `N passed, 0 failed` summary lines are the signal.

**Targeted harnesses**: ✅ Passed
```text
$ pnpm test:run-rate            → 11 passed, 0 failed (EXIT=0)
$ pnpm test:run-rate-hook       → 11 passed, 0 failed (EXIT=0), incl. +2 REQ-6 household isolation
$ pnpm test:run-rate-home       →  3 passed, 0 failed (EXIT=0), new REQ-5 Home render harness
$ pnpm test:charts              → all 268 tests passed (EXIT=0), incl. +2 REQ-7 tap navigation + visible ~ / 14-day assertion
$ pnpm test:i18n-catalog-parity → 82 passed, 0 failed (EXIT=0)
$ pnpm test:home                → passes in full suite
```

**Coverage**: ➖ Not available (no coverage tool configured in `package.json`)

### Remediation Verification (3 former CRITICAL UNTESTED)
| Scenario | Runtime test | Genuine invariant asserted | Result |
|----------|--------------|----------------------------|--------|
| REQ-5 / Empty placeholder is never rendered | `scripts/test-run-rate-home.mjs` (3 tests: empty personal data, `<3` spend days, `>=3` spend-day positive triangulation) | Renders real `HomeScreen` + real `useRunRate` + real `RunRateCard`; asserts no `RunRateCard`, no `/RunRate/i` host, exact `ListHeaderComponent` `<View>` direct-child slot sequence `['View','View','MonthlyBudgetCard','View']` (vs 5 children when the gate passes), no `~`/`14 días`/`RITMO DEL MES` text, no focusable run-rate stub; positive case mounts exactly 1 card with `~` 14-day body and a11y label. RED sabotage of the `null` branch with a generic focusable placeholder produced 2 failures. | ✅ COMPLIANT |
| REQ-6 / Household data is not aggregated | `scripts/test-run-rate-hook.mjs` (+2 tests: household rows never contribute; household-only read never falls back) | Real `useRunRate` with a `household-shared-id` row carrying `total: 79992` and `9999`/day; asserts `readMonthlyCacheRows` receives `useSessionUser().userId` and `['2026-09']`, single personal read, exact `{ mtd: 7200, projection: 27000 }`, and `recalcCalls` 0 or 1 with no household leakage. RED sabotage of hook userId → `'household-shared-id'` produced 3 failures. | ✅ COMPLIANT |
| REQ-7 / Tap navigates to Analytics | `scripts/test-charts.mjs` (+2 tests via `expo-router` `__lastNav()`) | Real `RunRateCard` render; asserts no navigation on render, single `accessibilityRole: 'button'` with real `onPress`, then `pressable.props.onPress()` → `__lastNav() === 'push:/analytics'` for two distinct month/currency/figure sets. RED sabotage `router.push('/settings')` produced 2 failures. | ✅ COMPLIANT |

### TDD Compliance (Strict TDD)
| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | `apply-progress.md` has `## TDD Evidence` table with 7 slices (incl. Phase 7 RED/GREEN sabotage counts) |
| All tasks have tests | ✅ | `test-run-rate.mjs` (11), `test-run-rate-hook.mjs` (11), `test-run-rate-home.mjs` (3), `test-charts.mjs` (268) |
| RED confirmed (tests exist) | ✅ | Documented RED sabotages for all 3 remediated scenarios + original pure/hook RED; test files exist |
| GREEN confirmed (tests pass) | ✅ | 11/11 pure, 11/11 hook, 3/3 Home, 268/268 charts independently re-executed |
| Triangulation adequate | ✅ | Distinct numeric expectations (43363, 27000, 7200, 2800, 1300, etc.); even/odd median, zero-fill, clamp, gates, hidden vs visible header slots, two tap fixtures |
| Safety Net for modified files | ⚠️ | Table lacks explicit Triangulate/Safety Net columns; full regression suite passes now, but pre-modification safety-net evidence is not tabulated |

**TDD Compliance**: 5/6 checks passed. RED/GREEN cells report command counts and sabotage deltas rather than literal `✅ Written`/`✅ Passed` markers; substance is verifiable and accurate.

### Test Layer Distribution
| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit (pure TS compiled via tsc) | 11 | `scripts/test-run-rate.mjs` | Node `assert/strict` |
| Hook/integration (real React + TanStack Query + JSDOM, data-layer seams) | 11 | `scripts/test-run-rate-hook.mjs` | `react-dom/client`, `@tanstack/react-query`, `jsdom` |
| Home screen render (real `HomeScreen` + `useRunRate` + `RunRateCard`) | 3 | `scripts/test-run-rate-home.mjs` | `react-test-renderer`, `QueryClientProvider`, `jsdom` |
| Component render / catalog parity (relevant to this change) | 268 charts + 1 source pin + 82 parity | `scripts/test-charts.mjs`, `scripts/test-home.mjs`, `scripts/test-i18n-catalog-parity.mjs` | `react-test-renderer`, Node `assert/strict` |
| E2E | 0 | — | not installed |
| **Total (change-specific)** | **25 + 351 regression/parity** | **7 harnesses** | |

### Changed File Coverage
Coverage analysis skipped — no coverage tool detected (custom Node harnesses, no Jest/Vitest/c8).

### Assertion Quality (Step 5f)
| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| (none) | — | — | No tautologies, ghost loops, smoke-only checks, or orphan empty checks found across `test-run-rate.mjs`, `test-run-rate-hook.mjs`, `test-run-rate-home.mjs`, `test-charts.mjs` | — |

**Assertion quality**: 0 CRITICAL, 0 WARNING. Previous mislabeled title (`odd window` for 14-value even window) fixed at `scripts/test-run-rate.mjs:181`. All assertions call production code (`aggregateRunRate`, real `useRunRate`, real `HomeScreen`, real `RunRateCard`) and verify concrete values; call-count assertions pin spec behavior (single-key read, recalc once, no household fallback, no reads for past month).

### Spec Compliance Matrix
| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| REQ-4 | Front-loaded month uses recent median, not MTD average | `test-run-rate.mjs > 1. front-loaded month projects by recent median...` | ✅ COMPLIANT |
| REQ-4 | Window clamped to current month start on early month | `test-run-rate.mjs > 2. window clamps...` | ✅ COMPLIANT |
| REQ-4 | Missing calendar days inside window count as zero | `test-run-rate.mjs > 3. missing calendar days...` | ✅ COMPLIANT |
| REQ-4 | All-zero recent window yields projection == MTD | `test-run-rate.mjs > 5. all-zero recent window...` | ✅ COMPLIANT |
| REQ-4 | Pure median uses no outlier trimming | `test-run-rate.mjs > 4. (even window), 4b.` | ✅ COMPLIANT |
| REQ-4 | Projection formatted as estimate (`~`, whole units, 14-day framing) | `test-charts.mjs > run-rate card renders MTD + projection...` (visible `~` + 14-day copy); `test-run-rate-home.mjs > triangulation`; parity pin `analytics.runRateProjection` | ✅ COMPLIANT |
| REQ-5 | Current month with sufficient spend days visible without baseline | `test-run-rate.mjs > 8.`; `test-run-rate-hook.mjs > current month: no previous-month rows required...`; `test-run-rate-home.mjs > triangulation` | ✅ COMPLIANT |
| REQ-5 | Past month remains hidden | `test-run-rate-hook.mjs > past month selected → data null, no reads fire` | ✅ COMPLIANT |
| REQ-5 | Fewer than 3 spend days hides the card | `test-run-rate.mjs > 6.`; `test-run-rate-home.mjs > fewer than 3 spend days...` | ✅ COMPLIANT |
| REQ-5 | Initial read error without data hides the card | `test-run-rate-hook.mjs > read error with no data → data null, no recalc` | ✅ COMPLIANT |
| REQ-5 | Empty placeholder is never rendered | `test-run-rate-home.mjs > empty personal data...`, `> fewer than 3 spend days...`, `> triangulation...` (header slot sequence + no stub/focusable region) | ✅ COMPLIANT |
| REQ-6 | Cache miss triggers recalculation | `test-run-rate-hook.mjs > cache miss: recalc fires EXACTLY once, refetch populates` | ✅ COMPLIANT |
| REQ-6 | Initial read error hides, background refetch error keeps last-good | `test-run-rate-hook.mjs > read error with no data...` + `failed background refetch keeps last-good data` | ✅ COMPLIANT |
| REQ-6 | Viewer currency filtering unchanged | `test-run-rate-hook.mjs > current month: binds the VIEWER-currency row only` | ✅ COMPLIANT |
| REQ-6 | Household data is not aggregated | `test-run-rate-hook.mjs > household rows never contribute...`, `> household-only read never falls back...` | ✅ COMPLIANT |
| REQ-7 | Projection copy uses explicit 14-day framing | `test-charts.mjs` visible body assertion; `test-run-rate-home.mjs > triangulation`; `test-i18n-catalog-parity.mjs` pins | ✅ COMPLIANT |
| REQ-7 | Accessibility label matches visible 14-day framing | `test-charts.mjs > run-rate card renders MTD + projection...`; `test-run-rate-home.mjs > triangulation`; parity `es-AR accessible run-rate label...` | ✅ COMPLIANT |
| REQ-7 | Tap navigates to Analytics | `test-charts.mjs > run-rate card tap navigates to the Analytics tab`, `> ... for any month and figures` (`__lastNav() === 'push:/analytics'`) | ✅ COMPLIANT |
| REQ-7 | Locale parity for updated run-rate copy (9 locales) | `test:i18n-catalog-parity` (82 passed) + direct 9-locale JSON inspection | ✅ COMPLIANT |
| NFR-1 | No new backend calls; pure sync computation; single-month read | `test-run-rate-hook.mjs > current month: reads only [monthKey]` | ✅ COMPLIANT |
| NFR-2 | Device-local `todayLocalISO()`; no UTC month-key math | `runRate.ts:46-47,64-69`, `useRunRate.ts:81`, fixed-date harnesses | ✅ COMPLIANT |
| NFR-3 | Single accessibility action; hidden state leaves no focusable region | `test-charts.mjs` (`accessibilityRole: 'button'`); `test-run-rate-home.mjs` (no focusable stub + exact header children) | ✅ COMPLIANT |
| NFR-4 | Whole-unit currency; `~` marker always present | `formatCurrencyWhole` in `RunRateCard.tsx:50-51`; visible `~` asserted in `test-charts.mjs` + `test-run-rate-home.mjs`; 9-locale parity pins | ✅ COMPLIANT |

**Compliance summary**: 23 COMPLIANT / 0 PARTIAL / 0 UNTESTED (23 rows)

### Correctness (Static Evidence)
| Requirement | Status | Notes |
|-------------|--------|-------|
| Projection formula | ✅ Implemented | `runRate.ts:73-76` `mtd + dailyMedian * daysRemaining`, `daysInMonth` via `new Date(y, m, 0).getDate()` |
| 14-day zero-filled current-month window | ✅ Implemented | `buildRecentWindow` (`runRate.ts:84-96`): `startDay = max(1, dayOfMonth-13)`, `dailyTotals[dayKey] ?? 0` |
| No previous-month mix | ✅ Implemented | Window keys prefixed with `currentKey`; Aug row with 9999/day ignored in test 2 |
| Early-month clamp | ✅ Implemented | `Math.max(1, ...)`; test 2 (5-day window) |
| Pure median (even / odd) | ✅ Implemented | `median` (`runRate.ts:99-105`) sorts numeric, averages middle two for even; no trimming |
| All-zero window => projection == MTD | ✅ Implemented | Median 0; `MIN_SPEND_DAYS=3` gate counted from full current-month entries on/before reference date |
| No baseline projection / visibility gate | ✅ Implemented | `RunRateResult` has only `{mtd, projection}`; hook reads `[monthKey]` only |
| Local date & viewer-currency filter | ✅ Implemented | `todayLocalISO()` outside memo; `viewerRows` filtered by `settings.currency` before `aggregateRunRate` |
| No household / backend / budget influence | ✅ Implemented | `readMonthlyCacheRows(userId!, [monthKey])` personal rows only; pinned at runtime by 2 household tests |
| Error semantics | ✅ Implemented | `hideOnReadError = query.isError && !hasData`; last-good `result` on background refetch error; no fabricated initial data; recalc suppressed on `query.isError` |
| `~` marker + 9-locale copy/a11y | ✅ Implemented | All 9 `analytics.json` carry `~{{projection}}` and 14-day framing in `runRateProjection` + `runRateA11yNoDelta`; whole-unit formatting via `formatCurrencyWhole` |
| Home render gate & doc comments | ✅ Implemented | `src/app/(tabs)/index.tsx:311-322` renders `RunRateCard` only when `runRate.data` is truthy; stale baseline comment and `RunRateCard.tsx` JSDoc updated to 14-day median wording |

### Coherence (Design)
| Decision | Followed? | Notes |
|----------|-----------|-------|
| `RunRateResult = { mtd, projection }` | ✅ Yes | `runRate.ts:16-24`; no `baseline/deltaPct/source` |
| Hook reads current month only, shared prefix key | ✅ Yes | `useRunRate.ts:39-48`: `monthlyCachePrefix(userId ?? '')`, `'run-rate'`, `monthKey`; recalc guard unchanged |
| Deterministic zero-filled median helpers non-exported | ✅ Yes | `buildRecentWindow`, `median` in `runRate.ts` |
| Keep visibility gates, only drop baseline dependency | ✅ Yes | `isCurrent && !!userId`, current-row gate, `MIN_SPEND_DAYS=3`, error/last-good, currency filter |
| Update 14-day copy in all 9 locales; delete only confirmed-dead keys | ✅ Yes (conditional) | Grep confirmed baseline keys are live (`src/lib/spend-delta.ts:219,253,254`, parity pins, stub, charts); kept keys — no unsafe deletion |
| Update `RunRateCard.tsx` JSDoc/comments | ✅ Yes (remediated) | `RunRateCard.tsx:31-41` now describes 14-day median estimate with `~`, no baseline/delta; `src/app/(tabs)/index.tsx:311-315` stale comment corrected |
| `home/index.ts` exports / `app/(tabs)/index.tsx` wiring | ➖ No change needed | Apply kept them unchanged; `pnpm typecheck` and Home/charts render tests confirm compatibility |

### Issues Found
**CRITICAL**: None.

**WARNING**: None. (All 3 former `UNTESTED` scenarios and both prior warnings are resolved with passing runtime tests and updated docs.)

**SUGGESTION**:
1. `apply-progress.md > ## TDD Evidence` still omits the `TRIANGULATE` and `SAFETY NET` columns mandated by `strict-tdd-verify.md` and reports RED/GREEN as command counts/sabotage deltas rather than `✅ Written`/`✅ Passed` markers; substance is verifiable but tabular compliance is incomplete.
2. `scripts/test-stubs/react-i18next.ts:64,71-72` retains legacy baseline `runRateA11y` copy ("al ritmo actual") and a stale `t('runRateA11y' | ...)` comment; harmless because the key is still live for shared contracts, but risks future copy drift.
3. Engram observations #2101 (`tasks`) and #2102 (`apply-progress`) are stale relative to the OpenSpec files (they predate Phase 7 remediation); only `verify-report` was updated in Engram per phase scope.
4. `scripts/test-run-rate-home.mjs:225-242` pins the exact `ListHeaderComponent` `<View>` child-type sequence to detect any placeholder/skeleton; intentional and strongest available signal for REQ-5/NFR-3, but would need updating if Home header composition intentionally changes.

### Verdict
**PASS** — 47/47 tasks complete, all commands green (`pnpm test` EXIT=0 with 2423 `ok` / 0 `FAIL`, `pnpm typecheck` EXIT=0, `pnpm lint` 0 errors, all targeted harnesses green), and all 23 delta-spec requirements/scenarios have passing runtime covering tests; 0 CRITICAL, 0 WARNING, 4 SUGGESTION.
