import type { MonthlyTotalsCacheRow } from '@/types';

/**
 * Minimum number of days with a non-zero daily total required to render a
 * run-rate (REQ-5). Days 1-2 of a month are too sparse to project from, so the
 * card stays hidden until the third spend day.
 */
const MIN_SPEND_DAYS = 3;

/**
 * Recent calendar-day window used for projection (REQ-4). Clamped to the
 * current month start; missing days inside the window count as zero spend.
 */
const RECENT_WINDOW_DAYS = 14;

export interface RunRateResult {
  /** Raw sum of the current-month daily totals on or before `referenceDate`. */
  mtd: number;
  /**
   * Raw projected month close: MTD + median(recent 14-day window) * daysRemaining.
   * Formatted and prefixed with `~` at display time.
   */
  projection: number;
}

/**
 * Pure month-to-date run-rate aggregation over the personal
 * `monthly_user_totals` cache rows (spec `monthly-run-rate`).
 *
 * Projects the month close from recent pace, not full-month average:
 * `projection = mtd + median(last 14 calendar days, zero-filled) * daysRemaining`.
 * The window is clamped to the current month start and never includes
 * previous-month days. Missing days inside the window contribute 0.
 *
 * Deterministic: no clock. `referenceDate` is the explicit device-local
 * `YYYY-MM-DD` (produced by `todayLocalISO`) so tests can fix fixtures.
 *
 * Returns `null` when any visibility gate fails (REQ-5): current-month row
 * missing, or fewer than `MIN_SPEND_DAYS` spend days on/before referenceDate.
 * No baseline rows are required.
 */
export function aggregateRunRate(
  rows: MonthlyTotalsCacheRow[],
  referenceDate: string,
): RunRateResult | null {
  const currentKey = referenceDate.slice(0, 7);
  const dayOfMonth = Number(referenceDate.slice(8, 10));

  // Gate 1 (REQ-5/REQ-6): nothing renders until the current-month row exists.
  const current = rows.find((row) => row.year_month === currentKey);
  if (!current) return null;

  // Gates 2-3 (REQ-5): spend days = current-month daily totals on or before
  // `referenceDate` with a non-zero value. ISO `YYYY-MM-DD` keys compare
  // lexicographically, so future days are clamped by `key <= referenceDate`
  // and stray foreign-month keys are dropped by the prefix check.
  const spendEntries = Object.entries(current.daily_totals).filter(
    ([dayKey, value]) =>
      dayKey.startsWith(currentKey) && dayKey <= referenceDate && value > 0,
  );
  if (spendEntries.length < MIN_SPEND_DAYS) return null;
  const mtd = spendEntries.reduce((sum, [, value]) => sum + value, 0);

  const daysInMonth = new Date(
    Number(currentKey.slice(0, 4)),
    Number(currentKey.slice(5, 7)),
    0,
  ).getDate();
  const window = buildRecentWindow(current.daily_totals, currentKey, dayOfMonth);
  const dailyMedian = median(window);
  const daysRemaining = daysInMonth - dayOfMonth;

  return {
    mtd,
    projection: mtd + dailyMedian * daysRemaining,
  };
}

/**
 * Build the zero-filled recent calendar window for the current month.
 * Window is `max(1, dayOfMonth-13)..dayOfMonth` (up to 14 days), clamped to
 * month start. Missing `daily_totals` keys contribute 0.
 */
function buildRecentWindow(
  dailyTotals: Record<string, number>,
  currentKey: string,
  dayOfMonth: number,
): number[] {
  const startDay = Math.max(1, dayOfMonth - (RECENT_WINDOW_DAYS - 1));
  const values: number[] = [];
  for (let day = startDay; day <= dayOfMonth; day += 1) {
    const dayKey = `${currentKey}-${String(day).padStart(2, '0')}`;
    values.push(dailyTotals[dayKey] ?? 0);
  }
  return values;
}

/** Pure median (no trimming). Even-sized windows average the middle two values. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}
