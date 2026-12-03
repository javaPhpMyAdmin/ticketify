/**
 * Pure aggregations for the Pro charts (pro-subscription spec — REQ-CHART-1..6).
 *
 * These functions consume the same `ReceiptSpendRecord[]` shape the free
 * analytics use (`features/home/hooks/useHomeFeed`), so the Pro charts and
 * the analytics tab read the SAME receipts and only the visualization
 * layer differs. No React, no I/O, no skia — they are deterministic and
 * trivially testable (M8.1 will exercise zero-fill, sort determinism, and
 * donut parity against `aggregateCategoriesByMonth`).
 *
 * `aggregateCategoriesByMonth` is RE-EXPORTED from `useHomeFeed` rather
 * than duplicated, so the donut chart and the free analytics share a
 * single source of truth — the donut cannot drift away from the category
 * strip just because someone tweaked the math here.
 */
import {
  aggregateCategoriesByMonth,
  getMonthKey,
  previousMonthKey,
  type HomeCategory,
  type ReceiptSpendRecord,
} from '@/features/home/hooks/useHomeFeed';
import {
  currencyMinorUnit,
  fullWeekdayForLocale,
  type FormatDateLocale,
  weekdayInitialForLocale,
  weekdayShortForLocale,
} from '@/lib/format';

// `bindViewerRows` lives in the dependency-free `@/lib/money` so the free
// analytics (`features/home`) and the Pro charts share ONE implementation
// without importing each other's module graph. Re-exported here so the charts
// barrel (`features/charts`) keeps its single entry point.
export { bindViewerRows } from '@/lib/money';

export interface SpendTrendPoint {
  /** `YYYY-MM` month bucket, in the same order as the input `months` array. */
  month: string;
  /** Sum of `receipt.total` for receipts landing in this month (0 when none). */
  total: number;
}

/**
 * Per-month spend, zero-filled across the requested `months` window. Months
 * with no receipts render as `{ month, total: 0 }` (NOT omitted) so the
 * trend chart keeps a continuous x-axis — a gap would lie about "we had
 * no spending" when the truth is "no data was recorded". The output
 * preserves the input order (`months` is the source of truth for ordering,
 * not the receipts themselves).
 *
 * Deterministic: same input always yields the same output; the months loop
 * never depends on insertion order of the receipts.
 */
export function aggregateSpendTrend(
  records: ReceiptSpendRecord[],
  months: string[],
): SpendTrendPoint[] {
  const totalsByMonth = new Map<string, number>();
  for (const receipt of records) {
    const key = getMonthKey(receipt.purchase_date);
    totalsByMonth.set(key, (totalsByMonth.get(key) ?? 0) + (receipt.total ?? 0));
  }
  return months.map((month) => ({
    month,
    total: totalsByMonth.get(month) ?? 0,
  }));
}

export interface StoreSpend {
  /** Stable identifier — falls back to the store name when no id is set. */
  storeId: string;
  /** Display name, e.g. "Mercado del Puerto". */
  storeName: string;
  /** Sum of receipt totals for this store within the requested month. */
  total: number;
}

/**
 * Per-store totals for a single month, sorted by total descending and
 * tie-broken by storeName ascending. The record shape exposes only
 * `store_name` (no `store_id`), so we use the name as both the id and
 * the display label — that keeps two receipts from different branches of
 * the same chain merged (the parser would set a separate `store_id` later
 * if we ever add one). A normalized comparison (`trim` + lowercase)
 * prevents "Mercado X" and "mercado x" from splitting into two rows.
 */
export function aggregateStoresByMonth(
  records: ReceiptSpendRecord[],
  month: string,
): StoreSpend[] {
  const totalsByStore = new Map<string, { storeName: string; total: number }>();
  for (const receipt of records) {
    if (getMonthKey(receipt.purchase_date) !== month) continue;
    const rawName = receipt.store_name ?? '';
    const displayName = rawName.trim() || 'Sin tienda';
    const key = displayName.toLowerCase();
    const entry = totalsByStore.get(key) ?? { storeName: displayName, total: 0 };
    entry.total += receipt.total ?? 0;
    // First-seen casing wins so the legend reads the original brand
    // spelling rather than whatever casing happens to be last in `records`.
    if (entry.storeName !== displayName && entry.storeName.toLowerCase() !== key) {
      entry.storeName = displayName;
    }
    totalsByStore.set(key, entry);
  }
  return [...totalsByStore.entries()]
    .map(([storeId, { storeName, total }]) => ({ storeId, storeName, total }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.storeName.localeCompare(b.storeName);
    });
}

/**
 * Minimal bar shape shared by the cache and receipt-list sources. The
 * month-over-month derivation only needs the display name and the current
 * total; `storeId` is carried through untouched so drill-down still works.
 */
export interface StoreDeltaBarInput {
  storeId: string;
  storeName: string;
  total: number;
}

export interface StoreDeltaBar extends StoreDeltaBarInput {
  /** Signed one-decimal % vs. the previous month; null = no comparison. */
  deltaPct: number | null;
  /**
   * Absolute (non-negative) money difference vs. the previous month, rounded
   * to 2 decimals; null whenever `deltaPct` is null. The chip renders this
   * alongside the percentage so the badge never shows a percentage alone.
   */
  deltaAmount: number | null;
}

/** Shape of `store_totals` jsonb on either monthly cache source. */
export type PreviousStoreTotals = Readonly<
  Record<string, { total?: number | null; count?: number } | null | undefined>
>;

/**
 * Canonical lookup key for a store name: `trim` + lowercase on BOTH sides.
 * Blank/null names collapse to the same empty key, so a jsonb key of `'   '`
 * matches a current bar with no name instead of silently hiding the delta.
 */
function canonicalStoreKey(name: string | null | undefined): string {
  return (name ?? '').trim().toLowerCase();
}

/**
 * Attach a month-over-month percentage to every store bar, derived from the
 * previous month's `store_totals` jsonb. Pure and dependency-free: no React,
 * no I/O, no currency conversion — the same function serves personal cache
 * rows and household RPC rows (both expose the identical jsonb shape).
 *
 * A delta exists ONLY when the previous store exists, its total is finite and
 * positive, and the current total is finite. Zero previous spend and a missing
 * previous store are deliberately different from a real 0% change: returning
 * null hides the chip rather than fabricating a number (and never emits
 * `+∞%` / `NaN%`). Duplicate canonical keys are summed on BOTH sides: current
 * bars with the same canonical key share one aggregate delta, and exact-case
 * jsonb keys like `'Coto'` and `'coto'` keep their summed previous baseline.
 * Bars are never merged, reordered or renamed; a non-finite current bar still
 * gets `null` and does not contribute to its key's current sum. The input bars
 * are never mutated.
 *
 * `currency` drives the amount precision: `deltaAmount` is rounded to the
 * currency's MINOR UNIT (0 for CLP/JPY, 2 for UYU/USD, 3 for KWD/OMR — the
 * same rule `formatCurrency` uses), so a sub-unit move cannot leak as `$U
 * 0,004` on a chip that renders no decimals for that unit.
 */
export function withStoreDeltas(
  current: readonly StoreDeltaBarInput[],
  previousStoreTotals: PreviousStoreTotals | null | undefined,
  currency: string,
): StoreDeltaBar[] {
  const previousByKey = new Map<string, number>();
  if (previousStoreTotals) {
    for (const [name, entry] of Object.entries(previousStoreTotals)) {
      const total = entry?.total;
      if (typeof total !== 'number' || !Number.isFinite(total)) continue;
      const key = canonicalStoreKey(name);
      previousByKey.set(key, (previousByKey.get(key) ?? 0) + total);
    }
  }

  const currentByKey = new Map<string, number>();
  for (const bar of current) {
    if (!Number.isFinite(bar.total)) continue;
    const key = canonicalStoreKey(bar.storeName);
    currentByKey.set(key, (currentByKey.get(key) ?? 0) + bar.total);
  }

  return current.map((bar) => {
    const key = canonicalStoreKey(bar.storeName);
    const previous = previousByKey.get(key);
    const currentTotal = currentByKey.get(key);
    let deltaPct: number | null = null;
    let deltaAmount: number | null = null;
    if (
      previous !== undefined &&
      previous > 0 &&
      Number.isFinite(bar.total) &&
      currentTotal !== undefined
    ) {
      const value = ((currentTotal - previous) / previous) * 100;
      if (Number.isFinite(value)) {
        const rounded = Math.round(value * 10) / 10;
        // Check AFTER rounding: a finite quotient near Number.MAX_VALUE can
        // overflow in `value * 10`, producing Infinity here. The contract
        // promises null for any non-finite final delta.
        deltaPct = Number.isFinite(rounded)
          ? Object.is(rounded, -0)
            ? 0
            : rounded
          : null;
        if (deltaPct !== null) {
          // Round to the currency's own minor unit — never a hard-coded 2
          // decimals (that would drop a fils for KWD or fabricate one for CLP).
          const factor = 10 ** currencyMinorUnit(currency);
          const roundedAmount =
            Math.round(Math.abs(currentTotal - previous) * factor) / factor;
          deltaAmount = Object.is(roundedAmount, -0) ? 0 : roundedAmount;
        }
      }
    }
    return { ...bar, deltaPct, deltaAmount };
  });
}

/**
 * Re-export of the free analytics category aggregator. The donut chart
 * consumes its output shape (`HomeCategory`); routing it through this
 * barrel keeps the chart feature's import surface stable and prevents
 * drift between the donut and the analytics category strip.
 */
export { aggregateCategoriesByMonth };
export type { HomeCategory };

/**
 * Month-over-month spend delta — the "vs. last month" pill on the Pro
 * charts screen. Pure derivation, no React.
 *
 * `previous` is `null` when the previous month has NO receipts at all
 * (not zero — "we have no data for last month" is meaningfully different
 * from "you spent $0 last month", and the UI surfaces that distinction
 * by skipping the delta pill). `current` is always a number (0 is a real
 * "nothing this month" answer). `deltaPct` is `null` when `previous` is
 * null; otherwise `((current - previous) / previous) * 100`.
 *
 * `isImprovement` reflects the user's mental model of "good vs. bad"
 * spend: less spend than last month is good, more is bad. The UI uses
 * it to pick green/red coloring, not to make a value judgement. Receipts
 * with no `total` are treated as 0 (defensive — `ReceiptSpendRecord.total`
 * is optional in the minimal record shape).
 */
export interface MonthlyDelta {
  current: number;
  /** Null when the previous month has no receipts; zero is a valid amount. */
  previous: number | null;
  /** Percentage change vs. the previous month; null when `previous` is null. */
  deltaPct: number | null;
  /** True when `deltaPct < 0` (less spent than the previous month). */
  isImprovement: boolean;
}

export function aggregateMonthlyDelta(
  records: ReceiptSpendRecord[],
  monthKey: string,
): MonthlyDelta {
  let current = 0;
  let previous: number | null = null;
  let previousSeen = false;
  const prevKey = previousMonthKey(monthKey);
  for (const receipt of records) {
    const total = receipt.total ?? 0;
    const key = getMonthKey(receipt.purchase_date);
    if (key === monthKey) {
      current += total;
    } else if (key === prevKey) {
      previous = (previous ?? 0) + total;
      previousSeen = true;
    }
  }
  if (!previousSeen) previous = null;
  const deltaPct =
    previous === null || previous === 0
      ? null
      : ((current - previous) / previous) * 100;
  return {
    current,
    previous,
    deltaPct,
    isImprovement: deltaPct !== null && deltaPct < 0,
  };
}

/**
 * ISO date (`YYYY-MM-DD`) for the Monday of the week that contains
 * `isoDate`. Also exported so the day-detail sheet can compute the exact
 * week window the weekly aggregator uses by default.
 */
export function getMondayOfWeek(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  const day = date.getDay(); // 0 = Sunday, 1 = Monday, ...
  const diff = (day === 0 ? -6 : 1) - day; // shift to Monday
  date.setDate(date.getDate() + diff);
  return date.toISOString().slice(0, 10);
}

/**
 * Receipt total minus the amounts of any excluded categories (e.g. utility
 * bills, "servicios"), clamped at 0. With an empty exclusion set this is the
 * receipt total itself, so charts that do not exclude keep their exact
 * current output. `category_totals` may omit a slug or a whole receipt —
 * missing entries contribute 0.
 *
 * The clamp matters because `receipt.total` is the FINAL discounted amount
 * while `category_totals` are PRE-discount line sums: a receipt-level
 * discount or a multi-merchant ticket can push the excluded items' share
 * above the total, and a negative "effective total" would render a negative
 * bar (a lie about how much was spent). `Math.max(0, …)` makes those edges
 * render as zero instead.
 */
function effectiveReceiptTotal(
  receipt: ReceiptSpendRecord,
  excluded: ReadonlySet<string>,
): number {
  let excludedAmount = 0;
  for (const slug of excluded) {
    excludedAmount += receipt.category_totals?.[slug] ?? 0;
  }
  return Math.max(0, (receipt.total ?? 0) - excludedAmount);
}

export interface WeeklySpendPoint {
  /** Locale-aware short weekday label, e.g. "Lun" (es-AR) / "Mon" (en). */
  day: string;
  /** Locale-aware single-letter weekday initial, e.g. "L" (Lunes). */
  initial: string;
  /** Sum of receipt totals for that day. */
  amount: number;
}

/**
 * Seven-day spend totals starting on `weekStart` (ISO date, defaults to
 * the Monday of the current week). Zero-fills days with no receipts so the
 * weekly bar chart always renders seven bars.
 *
 * The sum uses `receipt.total` (the receipt-level total), matching the
 * granularity shown on the chart. Days are ordered Monday → Sunday to
 * align with the "This week" label in the analytics reference.
 *
 * `excludeCategories` removes those categories' amounts from each receipt
 * before summing (see `effectiveReceiptTotal`) — used to keep utility
 * bills ("servicios") out of the daily bars.
 *
 * `locale` selects the day/initial labels (default `'es-AR'` keeps the
 * pre-locale output byte-identical). Labels come from `src/lib/format`,
 * which mirrors the `date` catalog (AD-12), so this module stays pure.
 */
export function aggregateWeeklySpend(
  records: ReceiptSpendRecord[],
  weekStart?: string,
  excludeCategories: string[] = [],
  locale: FormatDateLocale = 'es-AR',
): WeeklySpendPoint[] {
  const start = weekStart ?? getMondayOfWeek(new Date().toISOString().slice(0, 10));
  const excluded = new Set(excludeCategories);
  const totalsByDay = new Map<string, number>();
  for (const receipt of records) {
    const date = receipt.purchase_date.slice(0, 10);
    totalsByDay.set(
      date,
      (totalsByDay.get(date) ?? 0) + effectiveReceiptTotal(receipt, excluded),
    );
  }

  // Iteration is Monday-first (index 0 = weekStart), so the JS day index is
  // `(index + 1) % 7`: Monday = 1 .. Saturday = 6, Sunday = 0.
  return Array.from({ length: 7 }, (_, index) => {
    const jsDay = (1 + index) % 7;
    const date = new Date(`${start}T00:00:00`);
    date.setDate(date.getDate() + index);
    const iso = date.toISOString().slice(0, 10);
    return {
      day: weekdayShortForLocale(locale, jsDay),
      initial: weekdayInitialForLocale(locale, jsDay),
      amount: totalsByDay.get(iso) ?? 0,
    };
  });
}

export interface YearlySpendPoint {
  /** Calendar year, e.g. "2026". */
  year: string;
  /** Sum of `receipt.total` for receipts landing in this year (0 when none). */
  total: number;
}

/**
 * Per-calendar-year spend, zero-filled across the last three years (the
 * current year and the two previous ones), ordered oldest → newest.
 * Years with no receipts render as `{ year, total: 0 }` (NOT omitted) so
 * the "Por año" chart keeps a continuous x-axis — a gap would lie about
 * "we had no spending" when the truth is "no data was recorded".
 *
 * The year is derived by slicing the ISO date (`purchase_date.slice(0, 4)`)
 * — no Date parsing, so no timezone shifting at year boundaries. Receipts
 * with no `total` are treated as 0 (defensive, matching the other
 * aggregators).
 */
export function aggregateYearlySpend(
  records: ReceiptSpendRecord[],
): YearlySpendPoint[] {
  const totalsByYear = new Map<string, number>();
  for (const receipt of records) {
    const year = receipt.purchase_date.slice(0, 4);
    totalsByYear.set(year, (totalsByYear.get(year) ?? 0) + (receipt.total ?? 0));
  }
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 2, currentYear - 1, currentYear].map(String);
  return years.map((year) => ({ year, total: totalsByYear.get(year) ?? 0 }));
}

/**
 * Minimal `ReceiptSpendRecord`-shaped points from materialized monthly
 * cache rows (`{ year_month, total }` — the shape `readMonthlyCacheRows`
 * returns): each row becomes a first-of-month purchase date carrying the
 * month's total, so `aggregateYearlySpend` feeds on cache rows with the
 * exact same aggregator that consumes real receipts. The adapter keeps
 * the chart derivation free of shape coupling to the cache.
 */
export function yearlyPointsFromCache(
  rows: { year_month: string; total: number }[],
): ReceiptSpendRecord[] {
  return rows.map((row) => ({
    purchase_date: `${row.year_month}-01`,
    total: row.total,
  }));
}

/**
 * Calendar years covered by a set of monthly cache rows, unioned with
 * `currentYear` and sorted ascending — the source for the annual card's
 * prev-year navigation. Unioning the current year keeps navigation
 * enabled even before the cache has rows for it.
 */
export function availableYearsFromCache(
  rows: { year_month: string }[],
  currentYear: string,
): string[] {
  return [
    ...new Set([
      ...rows.map((row) => row.year_month.slice(0, 4)),
      currentYear,
    ]),
  ].sort();
}

/**
 * Average spend per day actually spent for a given month. Computed as the
 * month total divided by the number of DISTINCT days with non-zero
 * (services-excluded) spending — "daily average" in the summary cards means
 * "the average of the days you actually spent", NOT the total spread across
 * every calendar day of the month. A day whose only spend is excluded
 * categories (e.g. a receipt that is purely "servicios") contributes 0 to
 * the numerator, so it must not count in the denominator either (the two
 * stay consistent).
 *
 * `excludeCategories` removes those categories' amounts from each receipt
 * before summing (see `effectiveReceiptTotal`) — used to keep utility
 * bills ("servicios") out of the daily average. Guards `count === 0 → 0`.
 */
export function aggregateDailyAverage(
  records: ReceiptSpendRecord[],
  monthKey: string,
  excludeCategories: string[] = [],
): number {
  const excluded = new Set(excludeCategories);
  let total = 0;
  const spendDays = new Set<number>();
  for (const receipt of records) {
    if (getMonthKey(receipt.purchase_date) !== monthKey) continue;
    const effective = effectiveReceiptTotal(receipt, excluded);
    total += effective;
    if (effective > 0) {
      spendDays.add(Number(receipt.purchase_date.slice(8, 10)));
    }
  }
  const spendDayCount = spendDays.size;
  return spendDayCount > 0 ? total / spendDayCount : 0;
}

export type DailySpendPoint = {
  /** Day of the month (1..days-in-month). */
  day: number;
  /** Sum of `receipt.total` for receipts landing on that day (0 when none). */
  total: number;
};

/**
 * Per-day spend curve for a single month: one entry for EVERY day of the
 * month (1..days-in-month), zero-filled — days without receipts render as
 * `{ day, total: 0 }` (NOT omitted) so the hero line chart keeps a
 * continuous x-axis. Sums `receipt.total` per `purchase_date` day and
 * INCLUDES servicios: this is the full daily spend picture, and the hero
 * header total (which also includes them) is the sum of these days.
 * Deterministic: the month is an explicit `YYYY-MM` and the loop never
 * depends on record insertion order.
 */
export function aggregateDailySpend(
  records: ReceiptSpendRecord[],
  monthKey: string,
): DailySpendPoint[] {
  const [year, month] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalsByDay = new Map<number, number>();
  for (const receipt of records) {
    if (getMonthKey(receipt.purchase_date) !== monthKey) continue;
    const day = Number(receipt.purchase_date.slice(8, 10));
    totalsByDay.set(day, (totalsByDay.get(day) ?? 0) + (receipt.total ?? 0));
  }
  return Array.from({ length: daysInMonth }, (_, index) => ({
    day: index + 1,
    total: totalsByDay.get(index + 1) ?? 0,
  }));
}

export interface VisibleDailySeries {
  /** Days with totals cube-root-scaled for the hero plot (monotonic, 0 stays 0). */
  points: DailySpendPoint[];
  /** Upper bound for the hero chart's y-domain; always > 0. */
  yMax: number;
}

/**
 * Data transform for the hero daily curve. Maps each day's real total
 * through the cube root so a single huge day cannot flatten the rest of
 * the month into an unreadable line at the bottom: the scale stays
 * monotonic (more spend → higher point) while compressing outliers much
 * harder than sqrt (cbrt(20289) ≈ 27.3 vs cbrt(5862) ≈ 18 — ratio 1.5
 * instead of the raw 3.5), which lifts small daily spends ($380–$812)
 * to ~30% of the plot height — a clearly visible wave instead of a
 * ~15% bump that read as "no wave at all".
 *
 * The curve is drawn with per-day scatter dots so each day is anchored
 * to its real scaled value even where the smooth line slopes.
 *
 * Deterministic: pure function of `dailyData`; same input → same output.
 */
export function buildVisibleDailySeries(
  dailyData: readonly DailySpendPoint[],
): VisibleDailySeries {
  const totals = dailyData
    .map((point) => point.total)
    .filter((total) => total > 0);
  const maxTotal = totals.length > 0 ? Math.max(...totals) : 0;
  const yMax = Math.cbrt(maxTotal) * 1.1 || 1;
  return {
    points: dailyData.map((point) => ({
      ...point,
      total: Math.cbrt(Math.max(point.total, 0)),
    })),
    yMax,
  };
}

/**
 * One weekday initial per day of `monthKey` (1..days-in-month), indexed by
 * calendar position: `result[day - 1]` is the initial under the day number
 * in the hero chart's manual x-axis (e.g. August 2026 starts on Saturday
 * → `['S', 'D', 'L', ...]`). Lets the user correlate the curve's bumps
 * with real calendar days at a glance.
 *
 * `locale` selects the initial set (default `'es-AR'` keeps the previous
 * output). Initials come from `src/lib/format`, which mirrors the `date`
 * catalog (AD-12), so this module stays pure.
 *
 * Deterministic: built from the explicit `YYYY-MM` month; a malformed key
 * returns an empty array.
 */
export function weekdayInitialsForMonth(
  monthKey: string,
  locale: FormatDateLocale = 'es-AR',
): string[] {
  const [year, month] = monthKey.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return [];
  }
  const daysInMonth = new Date(year, month, 0).getDate();
  return Array.from({ length: daysInMonth }, (_, index) => {
    const jsDay = new Date(year, month - 1, index + 1).getDay();
    return weekdayInitialForLocale(locale, jsDay);
  });
}

export interface DayItemGroup {
  /** Display name of the product (first-seen casing wins). */
  name: string;
  /** Total quantity bought that day across merged rows. */
  quantity: number;
  /** Total amount spent on the product that day. */
  amount: number;
  /** Store where this item was purchased. */
  store?: string;
}

/**
 * Line items bought on a single day, merged by trimmed-lowercased name and
 * sorted by amount descending. Powers the day-detail sheet behind the
 * weekly bar chart ("qué compré el lunes"). Only receipts whose
 * `purchase_date` matches `isoDate` contribute; categories listed in
 * `excludeCategories` (e.g. "servicios") never appear.
 *
 * Merging is deliberately lighter than `normalizeItemName` (no accent
 * folding, no unit stripping): the sheet shows raw product names, and the
 * grouping only needs to collapse exact-name duplicates bought the same
 * day. First-seen casing wins for the displayed name.
 */
export function aggregateDayItems(
  records: ReceiptSpendRecord[],
  isoDate: string,
  excludeCategories: string[] = [],
): DayItemGroup[] {
  const excluded = new Set(excludeCategories);
  const byKey = new Map<string, DayItemGroup>();
  for (const receipt of records) {
    if (receipt.purchase_date.slice(0, 10) !== isoDate) continue;

    // Prefer per-item breakdown when available; fall back to
    // category_totals when the purchase_items join didn't hydrate
    // (empty/undefined items). category_totals is a slug→amount map
    // already stored on every feed row by buildFeedRow.
    if (receipt.items && receipt.items.length > 0) {
      for (const item of receipt.items) {
        if (excluded.has(item.category)) continue;
        const key = `${item.name.trim().toLowerCase()}|${receipt.store_name ?? ''}`;
        if (!item.name.trim()) continue;
        const existing = byKey.get(key);
        if (existing) {
          existing.quantity += item.quantity ?? 0;
          existing.amount += item.amount;
        } else {
          byKey.set(key, {
            name: item.name,
            quantity: item.quantity ?? 0,
            amount: item.amount,
            store: receipt.store_name,
          });
        }
      }
    } else if (receipt.category_totals && Object.keys(receipt.category_totals).length > 0) {
      for (const [slug, amount] of Object.entries(receipt.category_totals)) {
        if (excluded.has(slug) || amount <= 0) continue;
        const key = `${slug}|${receipt.store_name ?? ''}`;
        const existing = byKey.get(key);
        if (existing) {
          existing.amount += amount;
        } else {
          byKey.set(key, {
            name: slug,
            quantity: 1,
            amount,
            store: receipt.store_name,
          });
        }
      }
    } else if ((receipt.total ?? 0) > 0) {
      // Last resort: receipt has a total but no line items or category
      // breakdown (e.g. items weren't hydrated by the Supabase join).
      // Show the receipt as a single "Recibo" entry with its store.
      const key = `recibo|${receipt.store_name ?? ''}`;
      const existing = byKey.get(key);
      if (existing) {
        existing.amount += receipt.total!;
      } else {
        byKey.set(key, {
          name: 'Ticket',
          quantity: 1,
          amount: receipt.total!,
          store: receipt.store_name,
        });
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
  );
}

/**
 * Effective spend for a single day (ISO date): the sum of
 * `effectiveReceiptTotal` across that day's receipts. This is EXACTLY the
 * number the weekly bar chart shows for the same day, so the day-detail
 * sheet can pin the same headline total the bar displayed — even when
 * post-items discounts make `receipt.total` disagree with the item list
 * (the bar and the items live at different grains on purpose). Only
 * receipts whose `purchase_date` matches `isoDate` contribute;
 * categories listed in `excludeCategories` (e.g. "servicios") are removed
 * per receipt, with each receipt clamped at 0.
 */
export function aggregateDayTotal(
  records: ReceiptSpendRecord[],
  isoDate: string,
  excludeCategories: string[] = [],
): number {
  const excluded = new Set(excludeCategories);
  let total = 0;
  for (const receipt of records) {
    if (receipt.purchase_date.slice(0, 10) !== isoDate) continue;
    total += effectiveReceiptTotal(receipt, excluded);
  }
  return total;
}

/**
 * Index of the highest-spend bucket in a chart series, or `-1` when every
 * value is $0. First maximum wins on ties. Pure and testable — the weekly
 * bar chart uses it to decide which bar gets the rose highlight (the day
 * with the most spend, not today), so the highlight rule can be proven
 * instead of living inline in the component.
 */
export function pickMaxSpendIndex(amounts: readonly number[]): number {
  if (amounts.length === 0) return -1;
  let max = -1;
  let maxIndex = -1;
  for (let i = 0; i < amounts.length; i += 1) {
    if (amounts[i] > max) {
      max = amounts[i];
      maxIndex = i;
    }
  }
  return max > 0 ? maxIndex : -1;
}

/**
 * Highest-spend day of a month, derived for the hero insight line.
 * `amount` uses the services-INCLUDED daily base (same numbers as the
 * hero bars); `multiple` compares that day against the monthly daily
 * average. See `buildDailyInsight` for the exact derivation.
 */
export interface DailyInsight {
  /** Day of the month of the highest-spend day (first max wins on ties). */
  day: number;
  /** Locale-aware full weekday name of that day, e.g. 'Lunes' (es-AR). */
  weekday: string;
  /** That day's total (servicios included — the hero bars' base). */
  amount: number;
  /** `Math.max(1, Math.round(amount / (sum(dailyData) / spendDayCount)))`. */
  multiple: number;
}

/**
 * Pure insight for the hero card: which day cost the most in `monthKey`
 * and how many times that day exceeds the month's daily average. The
 * average derives from `dailyData` itself (sum ÷ the count of days with
 * any spend) — a zero day contributes 0 to the sum, so it must not weight
 * the average (day-consistent with the numerator). The function is a pure
 * function of the card's own props.
 *
 * `locale` selects the weekday name (default `'es-AR'` keeps the previous
 * output). Names come from `src/lib/format`, which mirrors the `date`
 * catalog (AD-12), so this module stays pure.
 *
 * Returns `null` when no day has spend (all-zero month — `pickMaxSpendIndex`
 * yields -1), which also covers an empty series. The math notes:
 * max ≥ mean always, so `Math.round(max ÷ avg) ≥ 1` — `max(1, ·)` is
 * defense-in-depth; the avg = 0 edge is unreachable (maxIndex !== -1
 * implies max > 0, so the sum and average are > 0). Guards are enforced
 * so the result never carries 0/NaN.
 */
export function buildDailyInsight(
  dailyData: readonly DailySpendPoint[],
  monthKey: string,
  locale: FormatDateLocale = 'es-AR',
): DailyInsight | null {
  // Strict `YYYY-MM` month key (zero-padded): an unpadded key ('2026-8') or
  // a full ISO date ('2026-08-15') is malformed for this function and must
  // not silently parse as a valid month.
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return null;
  const [year, month] = monthKey.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  // Highest-spend day (first max wins on ties); -1 when every day is $0.
  const maxIndex = pickMaxSpendIndex(dailyData.map((point) => point.total));
  if (maxIndex === -1) return null;
  const maxPoint = dailyData[maxIndex];
  // Services-INCLUDED daily average over the days with any spend (sum ÷
  // spend-day count) — NOT the services-excluded "Promedio diario" card
  // base. Day-consistent with the numerator (sum of `dailyData.total`): a
  // zero day contributes 0 to the sum, so it must not weight the average.
  // Guard: no spend days → average 0 (unreachable here because maxIndex
  // !== -1 implies at least one non-zero day, but kept defensive).
  const spendDayCount = dailyData.filter((point) => point.total > 0).length;
  const average =
    spendDayCount > 0
      ? dailyData.reduce((sum, point) => sum + point.total, 0) / spendDayCount
      : 0;
  const multiple = Math.max(1, Math.round(maxPoint.total / average));
  return {
    day: maxPoint.day,
    weekday: fullWeekdayForLocale(
      locale,
      new Date(year, month - 1, maxPoint.day).getDay(),
    ),
    amount: maxPoint.total,
    multiple,
  };
}
