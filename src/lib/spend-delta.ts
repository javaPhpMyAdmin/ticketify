/**
 * Shared month-over-month spend-delta presenter.
 *
 * Every monthly comparison badge (store chips, the trends hero, the analytics
 * overview, the insight banner, the home run-rate card and the household card)
 * shows the same two figures: the signed percentage AND the absolute amount the
 * spend moved. Keeping the normalization in one pure helper guarantees the two
 * can never drift apart across surfaces (a 12,5% badge on one card and a 13%
 * badge on another would be the same bug class the percentage-only badges had).
 *
 * Rules, identical to the existing percentage helpers:
 *   - A comparison exists ONLY when the previous figure is finite and > 0 and
 *     the current figure is finite. A missing/zero baseline hides the badge
 *     rather than fabricating `+∞%` / `NaN%` / a fake `$0`.
 *   - The percentage is rounded to one decimal and `-0` is normalized to `0`.
 *   - `deltaAmount` is the non-negative magnitude of the difference (the
 *     sentence owns the "más"/"menos" wording), rounded to the currency's
 *     MINOR UNIT (0 for CLP/JPY, 2 for UYU/USD, 3 for KWD/OMR — the same
 *     `currencyMinorUnit` rule `formatCurrency` uses). Rounding at display
 *     precision means a sub-unit move cannot leak as `$U 0,004`.
 *   - `direction` is derived from the DISPLAYED values, not the raw
 *     subtraction: if `deltaAmount` rounds to zero or `deltaPct` is 0 the move
 *     is `same`, otherwise the sign decides. `buildSpendDelta` and every
 *     consumer that re-derives a direction call `deriveSpendDeltaDirection`,
 *     so a sub-rounding move can never read "up" on one card and "same" on
 *     another.
 */
import { currencyMinorUnit, formatCurrency } from './format';

export type SpendDeltaDirection = 'up' | 'down' | 'same';

export interface SpendDelta {
  /** Signed one-decimal percentage change vs. the previous figure. */
  deltaPct: number;
  /** Absolute (non-negative) money difference, rounded to the currency's minor unit. */
  deltaAmount: number;
  /** Direction of the move, derived from the displayed values. */
  direction: SpendDeltaDirection;
  /** Currency code the amount is denominated in. */
  currency: string;
}

/**
 * The ONE direction contract every spend-delta surface shares.
 *
 * It reads the DISPLAYED figures, not the raw subtraction: a move that rounds
 * away at display precision (`deltaAmount === 0`) or whose percentage displays
 * as `0` is `same` — never `up`/`down` that would render a contradictory
 * "0 more" sentence. Otherwise the sign of the percentage decides.
 */
export function deriveSpendDeltaDirection(
  deltaPct: number,
  deltaAmount: number,
): SpendDeltaDirection {
  if (deltaPct === 0 || deltaAmount === 0) return 'same';
  return deltaPct > 0 ? 'up' : 'down';
}

/**
 * Derive the shared delta for a current/previous pair.
 *
 * Returns `null` when there is no valid comparison base: a finite, positive
 * previous total and a finite current total are required.
 */
export function buildSpendDelta(
  current: number | null | undefined,
  previous: number | null | undefined,
  currency: string,
): SpendDelta | null {
  if (
    typeof previous !== 'number' ||
    !Number.isFinite(previous) ||
    previous <= 0
  ) {
    return null;
  }
  if (typeof current !== 'number' || !Number.isFinite(current)) {
    return null;
  }

  const raw = current - previous;
  const rawPct = (raw / previous) * 100;
  // A near-zero baseline can overflow the percentage to Infinity. There is no
  // meaningful displayed delta then, so suppress the badge instead of leaking
  // a non-finite value into the copy.
  if (!Number.isFinite(rawPct)) return null;

  const roundedPct = Math.round(rawPct * 10) / 10;
  // Rounding itself can overflow a finite raw percentage (e.g. 1e308 * 10).
  if (!Number.isFinite(roundedPct)) return null;
  const deltaPct = Object.is(roundedPct, -0) ? 0 : roundedPct;

  // Round to the currency's own minor unit — never a hard-coded 2 decimals,
  // which would drop a fils (KWD) or fabricate one (CLP).
  const factor = 10 ** currencyMinorUnit(currency);
  const roundedAmount = Math.round(Math.abs(raw) * factor) / factor;
  const deltaAmount = Object.is(roundedAmount, -0) ? 0 : roundedAmount;

  // Direction follows the DISPLAYED values so every consumer agrees.
  const direction = deriveSpendDeltaDirection(deltaPct, deltaAmount);

  return { deltaPct, deltaAmount, direction, currency };
}

/**
 * Build the shared delta only once BOTH months have actually resolved.
 *
 * `useMonthlyCache` reports `monthTotal = 0` while its query is still pending
 * (and after a failed recalc), so feeding that placeholder into
 * `buildSpendDelta` would fabricate a false `-100%` against a cached previous
 * month. Callers must pass each month's `hasData` (and withhold the delta while
 * loading) — this helper is the one place that contract is enforced, so the
 * personal Analytics and Trends screens cannot drift apart.
 */
export function buildResolvedSpendDelta(
  current: number | null | undefined,
  previous: number | null | undefined,
  currentResolved: boolean,
  previousResolved: boolean,
  currency: string,
): SpendDelta | null {
  if (!currentResolved || !previousResolved) return null;
  return buildSpendDelta(current, previous, currency);
}

/** Narrow the i18next generic signature to the one the sentence builder needs. */
export type SpendDeltaTranslate = (
  key: string,
  options: Record<string, string>,
) => string;

/**
 * Whether a comparison badge may render at all.
 *
 * A badge states BOTH figures — the signed percentage and the absolute amount
 * — against a named period. A comparison that only knows one figure, or none
 * of the two, is HALF a sentence and must stay hidden rather than fall back to
 * a percentage-only pill. A missing/blank period name also hides it: the copy
 * would otherwise read "...than in ." with a dangling preposition.
 *
 * This is the single gate every comparison surface shares (overview card,
 * insight banner, hero chip, run-rate card, household card) so no surface can
 * drift back to a percentage-only fallback.
 */
export function hasCompleteSpendComparison(
  deltaPct: number | null | undefined,
  deltaAmount: number | null | undefined,
  previousMonthName?: string | null,
): boolean {
  return (
    typeof deltaPct === 'number' &&
    Number.isFinite(deltaPct) &&
    typeof deltaAmount === 'number' &&
    Number.isFinite(deltaAmount) &&
    typeof previousMonthName === 'string' &&
    previousMonthName.trim().length > 0
  );
}

/**
 * One-decimal magnitude with the decimal mark of the ACTIVE locale — no
 * language table. CLDR resolves the `es-419` region tag to a dot, so the
 * generic language subtag is what selects the locale convention here:
 * `en` → `88.2`, `es` → `88,2`, `pt` → `88,2`.
 */
export function formatDeltaMagnitude(locale: string, magnitude: number): string {
  const language = locale.split('-')[0] || 'en';
  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    useGrouping: false,
  };
  try {
    return new Intl.NumberFormat(language, options).format(magnitude);
  } catch {
    // Hermes/ICU can be unavailable on a constrained runtime; keep the chip
    // readable rather than crashing the whole screen. `toLocaleString` still
    // resolves the active language's decimal mark WITHOUT constructing
    // Intl.NumberFormat and without a per-language table; `toFixed` remains
    // the last resort if even that locale data is unavailable.
    try {
      return magnitude.toLocaleString(language, options);
    } catch {
      return magnitude.toFixed(1);
    }
  }
}

/** What the comparison is against — drives the sentence wording. */
export type SpendDeltaComparison =
  | {
      kind: 'month';
      monthName: string;
      /**
       * True when the current figure is a month still in progress. The copy
       * then reads "you've spent so far" instead of the past-tense sentence.
       */
      ongoing?: boolean;
    }
  | { kind: 'average' };

/**
 * Build the full localized comparison sentence. The amount is rendered with
 * the same currency formatter as the surrounding card; the percentage uses the
 * active locale's decimal mark. `same` keeps the existing month copy (and its
 * dedicated average variant) because there is no difference to state.
 */
export function formatSpendDeltaSentence(
  delta: Pick<SpendDelta, 'direction' | 'deltaPct' | 'deltaAmount' | 'currency'>,
  comparison: SpendDeltaComparison,
  t: SpendDeltaTranslate,
  locale: string,
): string {
  if (delta.direction === 'same') {
    return comparison.kind === 'month'
      ? comparison.ongoing
        ? t('insightCurrentSame', { month: comparison.monthName })
        : t('insightSame', { month: comparison.monthName })
      : t('runRateFallbackSameAmount', {});
  }

  const pct = formatDeltaMagnitude(locale, Math.abs(delta.deltaPct));
  const amount = formatCurrency(delta.deltaAmount, delta.currency);

  if (comparison.kind === 'month') {
    if (comparison.ongoing) {
      return delta.direction === 'up'
        ? t('insightCurrentMoreWithAmount', {
            amount,
            month: comparison.monthName,
            pct,
          })
        : t('insightCurrentLessWithAmount', {
            amount,
            month: comparison.monthName,
            pct,
          });
    }
    return delta.direction === 'up'
      ? t('insightMoreWithAmount', {
          amount,
          month: comparison.monthName,
          pct,
        })
      : t('insightLessWithAmount', {
          amount,
          month: comparison.monthName,
          pct,
        });
  }

  return delta.direction === 'up'
    ? t('runRateFallbackMoreAmount', { amount, pct })
    : t('runRateFallbackLessAmount', { amount, pct });
}

/**
 * Build the localized sentence for the "Wants / Snacks" micro-spending
 * comparison. It mirrors `formatSpendDeltaSentence` but reads the `settings`
 * micro-insight keys and distinguishes a current (ongoing) month from a past
 * one, so the callout says "you've spent so far" only while the month is live.
 */
export function formatMicroSpendDeltaSentence(
  delta: Pick<SpendDelta, 'direction' | 'deltaPct' | 'deltaAmount' | 'currency'>,
  monthName: string,
  ongoing: boolean,
  t: SpendDeltaTranslate,
  locale: string,
): string {
  if (delta.direction === 'same') {
    return ongoing
      ? t('microInsightCurrentSame', { month: monthName })
      : t('microInsightPastSame', { month: monthName });
  }

  const pct = formatDeltaMagnitude(locale, Math.abs(delta.deltaPct));
  const amount = formatCurrency(delta.deltaAmount, delta.currency);

  if (ongoing) {
    return delta.direction === 'up'
      ? t('microInsightCurrentMoreWithAmount', { amount, month: monthName, pct })
      : t('microInsightCurrentLessWithAmount', { amount, month: monthName, pct });
  }

  return delta.direction === 'up'
    ? t('microInsightPastMoreWithAmount', { amount, month: monthName, pct })
    : t('microInsightPastLessWithAmount', { amount, month: monthName, pct });
}
