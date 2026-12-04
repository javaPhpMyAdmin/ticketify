import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Bar, CartesianChart } from 'victory-native';

import { Icon, Text } from '@/components';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { formatCurrency } from '@/lib/format';
import {
  deriveSpendDeltaDirection,
  formatSpendDeltaSentence,
  hasCompleteSpendComparison,
  type SpendDeltaTranslate,
} from '@/lib/spend-delta';
import { colors, radii, spacing, typography } from '@/theme';

import type { DailySpendPoint } from '../aggregate';
import {
  buildDailyInsight,
  buildVisibleDailySeries,
  weekdayInitialsForMonth,
} from '../aggregate';
import type { CurrencyTotal } from '@/types';

/**
 * Horizontal space allotted to each day of the month, in dp. The chart is a
 * horizontally scrollable strip (one fixed-width slot per day) so every day
 * gets room for its bar AND its label: the number plus the weekday initial
 * sit centered under the bar instead of being crammed into a squeezed
 * month-wide axis (the old full-width layout drifted the labels away from
 * the bars — days 13-14 read as 15-16 and days 10-11 looked empty).
 */
const DAY_SLOT_WIDTH = 44;

export interface InsightHeroCardProps {
  /** Display label for the selected month, e.g. "Agosto 2026". */
  monthLabel: string;
  /** `YYYY-MM` of the selected month; drives the weekday initials row. */
  monthKey: string;
  /**
   * Total spent in the selected month, one figure PER UNIT (decision 9) —
   * a mixed month renders one labeled amount per currency, never a
   * cross-currency sum (R1). `null` renders the neutral placeholder ("—")
   * instead of the numeric total: used when the headline scope's data has
   * not resolved yet (e.g. the household RPC still loading), so the card
   * never states a false "$0.00" — mirrors `MonthlyOverviewCard`'s
   * placeholder contract.
   */
  totals: CurrencyTotal[] | null;
  /** Month-over-month percentage change; null hides the delta chip. */
  deltaPct: number | null;
  /**
   * Absolute (non-negative) money change vs. the previous month, in the same
   * viewer currency/scope as `deltaPct`. Required beside the percentage so the
   * chip states the amount too; a missing amount hides the chip.
   */
  deltaAmount?: number | null;
  /** Name of the comparison month, e.g. "Julio" — shown in the chip. */
  previousMonthName?: string | null;
  /**
   * True when the selected month is still in progress. The comparison chip
   * then uses the ongoing "you've spent so far" copy instead of past tense.
   */
  isCurrentMonth?: boolean;
  /**
   * One point per day of the selected month (1..days-in-month, zero-filled
   * by `aggregateDailySpend`) — the hero bars' x-axis.
   */
  dailyData: DailySpendPoint[];
  /**
   * Viewer currency fallback: renders unit-less legacy groups and the
   * single-series insight line (highest-spend day). The insight stays a
   * SINGLE figure under the viewer unit — the daily bars and the insight
   * line are single-series surfaces and read the viewer-currency series
   * only (decision 9 / pass-3 §3). ACCEPTED under-report (s4): in a switch
   * month the viewer-currency series alone mildly under-reports the month;
   * re-denominating would fabricate a rate, so it is not done.
   */
  currency?: string;
  /** Pixel height of the chart canvas. */
  chartHeight?: number;
  /**
   * Called when a non-zero bar is tapped. The argument is the 0-based day
   * index (0 = day 1). When omitted, taps are no-ops (read-only mode).
   */
  onDayPress?: (dayIndex: number) => void;
}

/**
 * Dark hero card for the Pro trends screen.
 *
 * Shows "Gastado este mes", the selected-month total, a white victory-native
 * bar chart of the daily spend (30/31 daily bars for the selected month,
 * day-of-month on the x-axis), and a previous-month delta chip. The chip is
 * hidden when there is no previous-month base (`deltaPct === null`), matching
 * the spec edge case for a missing comparison.
 *
 * Each day is its own bar so the height under a day label is EXACTLY that
 * day's scaled spend: a connecting line made day 14 read as a tall peak
 * (it sat on the descending slope from the day-13 spike) even though $812
 * and $560 are near-equal in cbrt space, and days without receipts made a
 * flat trace across the future that read as phantom spending. Zero days
 * simply have no bar.
 *
 * The month is a horizontally scrollable strip: one fixed-width slot per
 * day, so every bar is wide enough to read and the day number plus weekday
 * initial (L M M J V S D) fit centered under their own bar. Tapping a bar
 * toggles a small red legend with the day name and that day's real spend
 * (e.g. "Sáb 13 · $5.862"); tapping anywhere outside the bar dismisses it.
 * The chart is intentionally minimal: no grid, no persistent tooltip — the
 * only axis is this manual day-of-month row.
 */
export function InsightHeroCard({
  monthLabel,
  monthKey,
  totals,
  deltaPct,
  deltaAmount,
  previousMonthName,
  isCurrentMonth = false,
  dailyData,
  currency = 'UYU',
  chartHeight = 120,
  onDayPress,
}: InsightHeroCardProps) {
  // PR 3 (`app-i18n`): the kicker and the empty-state copy read from
  // the `analytics` namespace; the rest of the card (month label, totals,
  // weekday initials) is user-data or already localized.
  const { t } = useTranslation(['analytics']);
  // Reactive locale for the locale-aware aggregates (weekday names and
  // initials) — read from the store so the card re-renders on locale
  // swaps, matching the pattern used across the app.
  const locale = useLocaleStore((s) => s.activeLocale);
  const translate = t as SpendDeltaTranslate;
  // The chip needs BOTH the percentage and the absolute amount against a
  // NAMED month: a comparison missing any of the three is treated as
  // unavailable rather than printing half a sentence (or a dangling "...than
  // in ." when the previous-month name is blank).
  const hasChange = hasCompleteSpendComparison(
    deltaPct,
    deltaAmount,
    previousMonthName,
  );
  const dir = hasChange
    ? deriveSpendDeltaDirection(deltaPct as number, deltaAmount as number)
    : 'same';
  const isUp = dir === 'up';
  const isDown = dir === 'down';
  const chipSentence = hasChange
    ? formatSpendDeltaSentence(
        {
          direction: dir,
          deltaPct: deltaPct as number,
          deltaAmount: deltaAmount as number,
          currency,
        },
        { kind: 'month', monthName: previousMonthName as string, ongoing: isCurrentMonth },
        translate,
        locale,
      )
    : '';

  // First-mount draw-in animation for the bars; cleared after the initial
  // paint so month swaps do not re-trigger it.
  const [hasMounted, setHasMounted] = useState(false);
  useEffect(() => {
    const handle = setTimeout(() => setHasMounted(true), 0);
    return () => clearTimeout(handle);
  }, []);

  const hasData = dailyData.some((point) => point.total > 0);

  // Highest-spend day + "Nx tu promedio" for the insight line. Pure
  // function of the card's own props; null on all-zero months, so a
  // no-spend month hides BOTH the line and the chart consistently.
  const insight = useMemo(
    () => buildDailyInsight(dailyData, monthKey, locale),
    [dailyData, monthKey, locale],
  );

  // Cbrt-scale the daily totals (see `buildVisibleDailySeries`) so small
  // days stay visible next to outliers; each bar keeps its day's real
  // scaled value.
  const { points: scaledData, yMax } = buildVisibleDailySeries(dailyData);
  const yDomain: [number, number] = [0, yMax];
  // One day per fixed slot: `DAY_SLOT_WIDTH` dp each. The scroll strip is
  // exactly `daysInMonth` slots wide, and the chart's x domain is
  // [0.5, daysInMonth + 0.5] so day N's bar is centered in slot N — the
  // label row below uses the same slots, so numbers land under their bars.
  const daysInMonth = dailyData.length || 1;
  const totalWidth = daysInMonth * DAY_SLOT_WIDTH;
  const xDomain: [number, number] = [0.5, daysInMonth + 0.5];
  // Drawn bar width inside a slot: `innerPadding` is 0.25, so each bar
  // occupies 75% of its 44dp slot, centered.
  const barWidth = DAY_SLOT_WIDTH * 0.75;

  // ── Derived bar geometry (deterministic, no setState during render) ──
  // Bar x/y positions are derived here instead of being captured with
  // setState inside the CartesianChart render prop (React forbids setting
  // state on THIS component while victory-native's internal child renders).
  // The math is deterministic and equals what the chart draws:
  //   - day N's bar is centered in its `DAY_SLOT_WIDTH` slot — the same slot
  //     math the manual label row uses, so numbers stay under their bars.
  //   - the y scale maps the [0, yMax] plot domain onto the canvas height
  //     minus the top domain padding: y=0 → baseline, y=yMax → canvas top.
  const barCenterX = useMemo(
    () =>
      Array.from(
        { length: daysInMonth },
        (_, index) => DAY_SLOT_WIDTH * (index + 0.5),
      ),
    [daysInMonth],
  );
  // Bottom edge of the plot area (the bars' baseline). Equal to
  // `chartBounds.bottom` for the given `domainPadding.top = spacing.sm`.
  const baselineY = chartHeight - spacing.sm;
  // Pixel y of a bar whose plotted (cbrt-scaled) value is `scaledValue`.
  const barTop = (scaledValue: number) =>
    chartHeight -
    spacing.sm -
    (scaledValue / yMax) * (chartHeight - spacing.sm);

  // Day labels rendered manually below the chart — victory-native's own
  // axis labels proved unreliable here (they didn't render on device), so
  // we draw the numbers ourselves. EVERY day of the month is labeled,
  // one per slot, with the locale-aware weekday initial under it
  // (es-AR: L M M J V S D; en: S M T W T F S; pt-BR: D S T Q Q S S).
  const dayTicks = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const weekdayInitials = weekdayInitialsForMonth(monthKey, locale);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {/* The delta chip owns its own top-right row (RunRateCard.badgeRow
            precedent). A row/space-between header let a long localized
            month name push the chip past the card edge; here the chip is
            flow-right-aligned above the text block, never beside it. */}
        {hasChange ? (
          <View style={styles.chipRow}>
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: isUp
                    ? colors.dangerContainer
                    : isDown
                      ? colors.primaryContainer
                      : colors.chipBg,
                },
              ]}
            >
              {isUp || isDown ? (
                <Icon
                  name={isUp ? 'arrow.up.right' : 'arrow.down.right'}
                  size={14}
                  color={isUp ? colors.danger : colors.primary}
                />
              ) : null}
              <Text
                style={[
                  styles.chipText,
                  {
                    color: isUp
                      ? colors.danger
                      : isDown
                        ? colors.primary
                        : colors.textSecondary,
                  },
                ]}
              >
                {chipSentence}
              </Text>
            </View>
          </View>
        ) : null}
        <View>
          <Text style={styles.kicker}>{t('analytics:heroKicker')}</Text>
          <Text style={styles.month}>{monthLabel}</Text>
          {totals === null ? (
            <Text style={styles.total}>—</Text>
          ) : (
            totals.map((group) => (
              <Text key={group.currency ?? 'viewer'} style={styles.total}>
                {formatCurrency(group.total, group.currency ?? currency)}
              </Text>
            ))
          )}
        </View>
      </View>

      {insight ? (
        <Text
          style={styles.insight}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {t('analytics:heroMostExpensiveDay', {
            weekday: insight.weekday,
            day: insight.day,
            amount: formatCurrency(insight.amount, currency),
            multiple: insight.multiple,
          })}
        </Text>
      ) : null}

      {hasData ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chartScroll}
          contentContainerStyle={styles.chartScrollContent}
        >
          <View style={{ width: totalWidth }}>
            <View style={[styles.chart, { height: chartHeight }]}>
              <CartesianChart
                data={scaledData}
                xKey="day"
                yKeys={['total']}
                domain={{ x: xDomain, y: yDomain }}
                domainPadding={{
                  left: 0,
                  right: 0,
                  // Room for the tallest bar's rounded top inside the
                  // canvas (it reaches the y-domain top by design).
                  top: spacing.sm,
                }}
              >
                {({ points, chartBounds }) => (
                  <Bar
                    points={points.total}
                    chartBounds={chartBounds}
                    color={colors.heroLine}
                    // Each day is its own bar so the height under a day
                    // label is EXACTLY that day's scaled spend. A
                    // connecting line made day 14 read as tall (it sat on
                    // the descending slope from the day-13 spike) and day
                    // 10 as a valley, even though $812 and $560 are
                    // near-equal in cbrt space.
                    roundedCorners={{ topLeft: 3, topRight: 3 }}
                    innerPadding={0.25}
                    animate={
                      hasMounted ? undefined : { type: 'timing', duration: 600 }
                    }
                  />
                )}
              </CartesianChart>
              {/* Tap handling: one Pressable per non-zero bar that opens
                  the day detail modal via onDayPress. */}
              {onDayPress
                ? dayTicks.map((day, index) => {
                    const total = dailyData[index]?.total ?? 0;
                    if (total <= 0) return null;
                    // Use the plotted (cbrt-scaled) value so the derived
                    // geometry matches the bar the chart actually drew.
                    const scaledTotal = scaledData[index]?.total ?? 0;
                    const barTopY = barTop(scaledTotal);
                    const barHeight = baselineY - barTopY;
                    if (barHeight <= 0) return null;
                    return (
                      <Pressable
                        key={day}
                        style={[
                          styles.tapBar,
                          {
                            left: barCenterX[index] - barWidth / 2,
                            top: barTopY,
                            width: barWidth,
                            height: barHeight,
                          },
                        ]}
                        onPress={() => onDayPress(index)}
                      />
                    );
                  })
                : null}
            </View>
            <View style={styles.dayAxis}>
              {dayTicks.map((day, index) => {
                // Center each label on its bar's slot — the same derived
                // x the bars use, so numbers stay under their bars.
                const center = barCenterX[index];
                return (
                  <View
                    key={day}
                    style={[
                      styles.daySlot,
                      { left: center - DAY_SLOT_WIDTH / 2 },
                    ]}
                  >
                    <Text style={styles.dayTick}>{day}</Text>
                    <Text style={styles.weekdayTick}>
                      {weekdayInitials[day - 1] ?? ''}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </ScrollView>
      ) : (
        <View style={[styles.emptyChart, { height: chartHeight }]}>
          <Text style={styles.emptyText}>{t('analytics:heroEmpty')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.heroBackground,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  // Column flow + full-width rows below: the chip can no longer sit beside
  // the text block and escape the card on a long locale string.
  header: {
    flexDirection: 'column',
    gap: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  kicker: {
    ...typography.labelCaps,
    color: colors.heroText,
    opacity: 0.7,
  },
  month: {
    ...typography.headlineMd,
    color: colors.heroText,
    marginTop: spacing.xs,
  },
  total: {
    ...typography.displayCurrency,
    color: colors.heroText,
    marginTop: spacing.sm,
  },
  // Single-line daily-spend insight ("Your most expensive day was Monday 3
  // ($20,289.51 · 15x your average)"). Shrinks to fit on narrow screens
  // instead of wrapping — one line, per spec.
  insight: {
    ...typography.bodyMd,
    color: colors.heroText,
    opacity: 0.7,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    // A long comparison-month name wraps inside the chip instead of
    // widening it past the card (RunRateCard.badge precedent).
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
  },
  chipText: {
    ...typography.labelSm,
    fontWeight: '700',
    flexShrink: 1,
  },
  chartScroll: {
    marginHorizontal: -spacing.lg,
  },
  chartScrollContent: {
    paddingHorizontal: spacing.lg,
  },
  chart: {
    width: '100%',
  },
  // Invisible tap target exactly over a drawn bar. No visual — the bar
  // itself is the affordance.
  tapBar: {
    position: 'absolute',
  },
  // Day-number row under the bars. Each day is a fixed `DAY_SLOT_WIDTH`
  // column centered on its bar's x, so the number + weekday initial sit
  // exactly under the bar they describe.
  dayAxis: {
    position: 'relative',
    height: 24,
    marginTop: spacing.xs,
  },
  daySlot: {
    position: 'absolute',
    width: DAY_SLOT_WIDTH,
    alignItems: 'center',
  },
  dayTick: {
    fontSize: 10,
    color: colors.heroText,
    opacity: 0.6,
    // Keep the baseline of two-digit and one-digit labels aligned.
    lineHeight: 13,
  },
  weekdayTick: {
    fontSize: 9,
    color: colors.heroText,
    opacity: 0.4,
    lineHeight: 11,
  },
  // Empty-state box mirrors the chart canvas height: the inline
  // `{ height: chartHeight }` on the usage keeps it coupled to the
  // `chartHeight` prop (default 120) instead of a hardcoded duplicate.
  emptyChart: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    ...typography.bodyMd,
    color: colors.heroText,
    opacity: 0.6,
  },
});
