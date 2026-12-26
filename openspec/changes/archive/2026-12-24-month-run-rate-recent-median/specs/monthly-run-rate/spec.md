# Delta for Monthly Run-Rate

## MODIFIED Requirements

### Requirement: REQ-4: End-of-month projection (recent 14-day median)

The system SHALL project the month close as `MTD + (medianDailySpendLast14 * daysRemaining)`, where `daysRemaining = daysInCurrentMonth - dayOfMonth`. `medianDailySpendLast14` SHALL be the pure median of the daily spend values for the recent calendar-day window of the current month. The window SHALL be the last 14 calendar days ending on the reference date (`dayOfMonth`), clamped to the current month start: `windowStart = max(1, dayOfMonth - 13)`, `windowEnd = dayOfMonth`. The window MUST NOT include days from the previous month. Each calendar day in the window SHALL contribute exactly one value: the day's `daily_totals` amount when present, otherwise `0` (a no-spend/missing day counts as zero spend). The median SHALL be computed over that zero-filled window with no outlier trimming. The projection SHALL always be presented as an estimate (leading `~` marker, explicit 14-day framing), never as a guarantee.

(Previously: projection was linear extrapolation `MTD / dayOfMonth * daysInMonth` based on the full month-to-date average, with no recent-window median.)

#### Scenario: Front-loaded month uses recent median, not month-to-date average

- GIVEN the reference date is 2026-09-23 in a 30-day month
- AND MTD is $41,963
- AND the last 14 calendar-day values (2026-09-10 through 2026-09-23, zero-filled for missing days) have median $200
- WHEN the projection is computed
- THEN `daysRemaining` is 7
- AND the projection is `41963 + (200 * 7) = 43363`
- AND the projection is NOT the linear full-average value `(41963 / 23) * 30`

#### Scenario: Window is clamped to current month start on early month

- GIVEN the reference date is 2026-09-05
- WHEN the recent window is built
- THEN the window covers 2026-09-01 through 2026-09-05 only (5 days)
- AND no August or other previous-month day is included
- AND missing days inside that range contribute `0`

#### Scenario: Missing calendar days inside the window count as zero

- GIVEN the reference date is 2026-09-20
- AND `daily_totals` contains values only for 2026-09-20 ($900) and 2026-09-18 ($300) within the last 14 days
- WHEN the median window is built
- THEN the window contains 14 values: twelve `0` values and `300`, `900`
- AND the median is computed over those 14 zero-filled values

#### Scenario: All-zero recent window yields projection equal to MTD

- GIVEN the current month has at least 3 spend days on or before the reference date (visibility gate passes)
- AND every day in the last-14-day window has value `0` after zero-fill
- WHEN the projection is computed
- THEN the median is `0`
- AND the projection equals MTD
- AND the result is valid (not hidden) because the spend-day gate is satisfied

#### Scenario: Pure median uses no outlier trimming

- GIVEN the last-14-day zero-filled window contains a single large value and otherwise small/zero values
- WHEN the median is computed
- THEN the median is the middle value of the sorted zero-filled window
- AND no values are clipped, dropped, or trimmed before median calculation

#### Scenario: Projection is formatted as an estimate

- GIVEN a computed projection value
- WHEN the card renders the projection
- THEN the displayed value uses whole-unit currency formatting
- AND the value is prefixed with `~`
- AND the copy uses the explicit 14-day framing

### Requirement: REQ-5: Visibility gate

The card SHALL render only when ALL hold: (a) the selected month key equals `currentMonthKey()`; (b) the current-month cache row exists for the selected month; (c) the current month has at least 3 days with a non-zero daily total on or before the reference date; (d) the initial read succeeded (no error-without-data state). Otherwise the card SHALL be hidden, and the hidden state MUST NOT render an empty placeholder. The system MUST NOT require a previous-month baseline row or any historical-month baseline to compute or show the projection.

(Previously: visibility also required an available baseline (REQ-2/REQ-3) and baseline-dependent reads; months without a baseline were hidden even when current-month data was sufficient.)

#### Scenario: Current month with sufficient spend days is visible without baseline

- GIVEN the current month is selected
- AND the current-month cache row exists
- AND the month has 5 spend days on or before today
- AND no previous-month cache rows exist
- WHEN Home renders
- THEN the card is visible

#### Scenario: Past month remains hidden

- GIVEN a previous month is selected
- WHEN Home renders
- THEN the card is hidden

#### Scenario: Fewer than 3 spend days hides the card

- GIVEN the current month has only 1 or 2 spend days on or before today
- WHEN Home renders
- THEN the card is hidden

#### Scenario: Initial read error without data hides the card

- GIVEN the current-month read fails
- AND no verified run-rate data exists yet
- WHEN Home renders
- THEN the card is hidden
- AND no fabricated numbers are shown

#### Scenario: Empty placeholder is never rendered

- GIVEN any visibility gate fails
- WHEN Home renders
- THEN no empty run-rate placeholder occupies layout space

### Requirement: REQ-6: Data source, cache-miss and read failure

The system SHALL read run-rate figures exclusively from the signed-in user's personal `monthly_user_totals` cache rows via the existing cache read path (`readMonthlyCacheRows`). The run-rate computation SHALL use only the current-month row data needed for MTD and the recent 14-day window; it SHALL NOT depend on previous-month baseline rows. Household data SHALL NOT be aggregated. The hook SHALL filter cache rows to the viewer-selected currency before aggregation; mixed-currency rows MUST NOT be blended into one projection. On cache-miss of the current month, the existing auto-recalc path SHALL populate the row and the card SHALL NOT render computed figures until it resolves. On an initial read error (no data yet) the card SHALL be hidden; on a background refetch failure with already-verified data, the card SHALL keep rendering the last-good figures. The system MUST NOT fabricate, substitute, or estimate numbers when reads fail.

(Previously: the hook read the current month plus 4 previous months to compute MoM/fallback baselines; baseline read availability affected visibility.)

#### Scenario: Cache miss triggers recalculation

- GIVEN the signed-in user is viewing the current month
- AND the current-month cache row is missing
- WHEN the hook reads
- THEN recalculation is triggered once
- AND no computed figures render until the row resolves

#### Scenario: Initial read error hides, background refetch error keeps last-good

- GIVEN a run-rate read fails with no verified data yet
- WHEN the card would render
- THEN the card is hidden
- GIVEN data was already verified and a later background refetch fails
- WHEN Home renders
- THEN the last-good run-rate figures remain visible

#### Scenario: Viewer currency filtering is unchanged

- GIVEN cache rows exist for multiple currencies
- WHEN run-rate rows are prepared for aggregation
- THEN only rows matching the viewer-selected currency are passed to aggregation
- AND rows in other currencies are excluded

#### Scenario: Household data is not aggregated

- GIVEN a household exists
- WHEN run-rate is computed
- THEN only the personal cache rows contribute

### Requirement: REQ-7: Card content, copy, and interaction

The card SHALL display: (a) MTD spend, and (b) the projected month close as an explicit recent-pace estimate. The projection copy SHALL use the 14-day framing: "Si seguís como estos últimos 14 días, cerrarías en ~{{projection}}" (locale-equivalent meaning in every supported locale). The card SHALL NOT present the projection as a full-month average or as "al ritmo actual" without the 14-day window. Currency SHALL use whole-unit notation consistent with Home/analytics. The card SHALL be pressable and SHALL navigate to the Analytics tab on tap. The accessibility label SHALL describe the same month, MTD, and projection shown visually, including the 14-day recent-pace framing, and SHALL NOT claim a baseline comparison.

(Previously: the card showed MTD with a signed MoM delta and a projection framed as "Al ritmo actual cerrarás en ~{{projection}}"; the result contract exposed `baseline/deltaPct/source` and a11y/copy referenced baseline pace.)

#### Scenario: Projection copy uses explicit 14-day framing

- GIVEN the card is visible
- WHEN the projection line renders
- THEN the copy communicates "last 14 days" recent pace
- AND includes the formatted projection prefixed with `~`
- AND does not use the old "Al ritmo actual cerrarás en ~{{projection}}" wording

#### Scenario: Accessibility label matches visible 14-day framing

- GIVEN the card is visible for a month with MTD and projection
- WHEN a screen reader focuses the card
- THEN the accessibility label announces the month, MTD, and projected close
- AND the label reflects the 14-day recent-pace framing
- AND the label does not announce a baseline delta

#### Scenario: Tap navigates to Analytics

- GIVEN the card is visible
- WHEN the user taps the card
- THEN the app navigates to the Analytics tab

#### Scenario: Locale parity for updated run-rate copy

- GIVEN the supported locales `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, and `de-DE`
- WHEN run-rate projection copy is resolved
- THEN each locale provides the updated projection key with equivalent 14-day meaning
- AND each locale provides an accessibility label consistent with the no-baseline, 14-day contract

## REMOVED Requirements

### Requirement: REQ-2: Same-calendar-days MoM baseline

(Reason: The run-rate projection no longer compares against the previous month's same-calendar-day window; it uses a recent 14-day median window in the current month.)
(Migration: Remove baseline window computation and `source: 'mom'` dependency from the run-rate contract; projection uses REQ-4.)

### Requirement: REQ-3: Historical-average fallback baseline

(Reason: The run-rate projection no longer falls back to historical month averages when MoM baseline is unavailable.)
(Migration: Remove fallback baseline computation, prior-month reads used only for baseline, and `source: 'fallback'` dependency from the run-rate contract; visibility no longer depends on baseline availability.)

## RENAMED Requirements

### Requirement: REQ-4: End-of-month projection -> REQ-4: End-of-month projection (recent 14-day median)

(Reason: The requirement name is narrowed to reflect the new recent-median estimator and avoid ambiguity with the removed linear-average projection.)
(Migration: Update code/tests/spec references that mention "linear projection" or "al ritmo actual" to the 14-day median contract.)

## Non-Functional Requirements

### NFR-1: Performance

The capability SHALL add no new backend calls beyond existing cache reads. The run-rate computation SHALL be a synchronous pure function over already-fetched row data. The hook SHOULD read only the current-month row when previous-month rows are no longer needed for projection.

(Previously: the historical fallback required a fixed 5-month batch read.)

### NFR-2: Timezone and date correctness

All day boundaries SHALL derive from the device-local calendar (`todayLocalISO()`); UTC-derived month keys SHALL NOT drive run-rate math. The recent 14-day window SHALL be computed from the device-local reference date and MUST stay within the current month.

### NFR-3: Accessibility

The card SHALL expose a single accessibility action with a label summarizing the month, MTD, and recent 14-day projection. The hidden state MUST NOT leave focusable empty regions.

### NFR-4: Notation consistency

Currency SHALL match Home/analytics notation (whole units, locale-aware currency formatting). The estimate SHALL always carry the `~` marker so it cannot read as a guarantee.

(Previously: NFR-4 also required signed percent deltas; the card no longer displays a baseline delta.)

## Out of Scope

- No backend, SQL, RPC, Edge Function, or migration changes.
- No household/shared run-rate aggregation.
- No Analytics screen changes.
- No budget influence or budget-card behavior changes.
- No configurable window length, trimmed mean, outlier mode, or alternate estimator.
- No currency conversion or mixed-currency blending.
- No new data model beyond deriving the median from existing `daily_totals`.
