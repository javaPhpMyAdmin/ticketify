import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { Card, Icon, Pressable, Text, View, type IconName } from '@/components';
import {
  monthKeyToLabel,
  monthKeyToMonthName,
  previousMonthKey,
} from '@/features/home/hooks/useHomeFeed';
import type { RunRateResult } from '@/features/home/lib/runRate';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import {
  buildSpendDelta,
  formatDeltaMagnitude,
  formatSpendDeltaSentence,
  hasCompleteSpendComparison,
  type SpendDeltaDirection,
  type SpendDeltaTranslate,
} from '@/lib/spend-delta';
import { formatCurrency, formatCurrencyWhole } from '@/lib/format';
import { colors, radii, spacing, typography } from '@/theme';

export interface RunRateCardProps {
  /**
   * Aggregated run-rate. The PARENT only renders the card when this is
   * non-null (AD-6 — hidden states render nothing), so `result` is always
   * a real datum here: no skeleton, no placeholder, no focusable stub.
   */
  result: RunRateResult;
  /** ISO 4217 currency code from `useSettingsStore` (Home index.tsx:60). */
  currency: string;
  /**
   * The `YYYY-MM` bucket the result was aggregated for (the selected Home
   * month — past or current). Drives the accessibility label's month name.
   * The parent passes its own `monthKey` (R3 review) — the card derives
   * NOTHING from the wall clock, so the label can never disagree with the
   * month the figures describe.
   */
  monthKey: string;
}

/**
 * Run-rate card for the current month (spec `monthly-run-rate`, REQ-7):
 * MTD spend, a signed delta vs. the baseline (previous month's
 * same-calendar-day window OR the user's prorated average, told apart by
 * `result.source`), and a linear end-of-month projection framed as an
 * estimate («al ritmo actual cerras en ~$Z») so it never reads as a
 * guarantee (NFR-4).
 *
 * Presentational: all figures arrive pre-computed through
 * `aggregateRunRate`; tapping the card navigates to the Analytics tab.
 *
 * Badge color semantics follow `MonthlyOverviewCard`: spending ABOVE the
 * baseline is a warning tint, spending below is `primaryContainer`.
 * The delta always renders signed (`+12,5%` / `-5%` / `0%` flat — the
 * pure function already normalizes `-0`, AD-7).
 */
export function RunRateCard({ result, currency, monthKey }: RunRateCardProps) {
  // The tap-through hint lives in the `a11y` namespace; the accessibility
  // label and its source variants live in `analytics` — same figures the
  // card renders.
  const { t } = useTranslation(['analytics', 'a11y']);
  const translate = t as SpendDeltaTranslate;
  const locale = useLocaleStore((s) => s.activeLocale);
  // The card owns the MTD/baseline pair, so it derives the shared delta itself:
  // the same percentage AND absolute amount every other comparison badge shows.
  const delta = buildSpendDelta(result.mtd, result.baseline, currency);
  const dir: SpendDeltaDirection = delta ? delta.direction : 'same';
  const up = dir === 'up';
  const down = dir === 'down';
  const trendIcon: IconName = up ? 'arrow.up.right' : 'arrow.down.right';
  // Localized baseline label — the badge and the accessibility label below
  // share the same `runRateSource*` keys (same figures on both surfaces).
  const sourceCopy =
    result.source === 'mom'
      ? t('runRateSourceMom')
      : t('runRateSourceFallback');
  // The active UI locale comes from the locale store (set before
  // `changeLanguage` fires), so the month label re-renders on locale swaps.
  const monthLabel = monthKeyToLabel(locale, monthKey);
  const mtd = formatCurrencyWhole(result.mtd, currency);
  const projection = formatCurrencyWhole(result.projection, currency);
  const deltaAmount = delta ? formatCurrency(delta.deltaAmount, currency) : '';
  // MoM comparisons name the month; the prorated fallback has no single month
  // to name, so its copy says "your average" instead of a real month name.
  const comparisonMonthName =
    monthKeyToMonthName(locale, previousMonthKey(monthKey)) ||
    previousMonthKey(monthKey);
  // A badge (and its accessible label) states BOTH figures against the named
  // comparison month. A missing baseline/amount is half a comparison: hide it
  // rather than fall back to a percentage-only pill or an empty "()".
  const hasCompleteComparison = hasCompleteSpendComparison(
    delta && delta.deltaPct,
    delta && delta.deltaAmount,
    comparisonMonthName,
  );
  const badgeSentence =
    hasCompleteComparison && delta
      ? formatSpendDeltaSentence(
          delta,
          result.source === 'mom'
            ? { kind: 'month', monthName: comparisonMonthName }
            : { kind: 'average' },
          translate,
          locale,
        )
      : '';

  // The accessible label must state the SAME figures the chip shows. A `same`
  // move (the amount rounds to 0, e.g. JPY 100 vs 99.6 → 0 JPY) renders the
  // "same" copy, so the label drops the delta clause instead of announcing a
  // raw sub-unit percentage the card never displays. A real move uses the
  // active locale's decimal mark (matching the chip's `formatDeltaMagnitude`).
  const a11yDelta =
    hasCompleteComparison && delta && delta.direction !== 'same' ? delta : null;
  const deltaPrefix = a11yDelta
    ? a11yDelta.direction === 'up'
      ? '+'
      : '-'
    : '';
  const a11yDeltaPct = a11yDelta
    ? formatDeltaMagnitude(locale, Math.abs(a11yDelta.deltaPct))
    : '';

  return (
    <Pressable
      onPress={() => router.push('/analytics')}
      accessibilityRole="button"
      // VoiceOver label: one flat sentence over the same figures the card
      // renders (month, MTD, delta vs. source, projection). When the
      // comparison is incomplete we drop the amount clause entirely instead
      // of announcing an empty "()".
      accessibilityLabel={
        a11yDelta
          ? t('runRateA11y', {
              monthLabel,
              mtd,
              deltaPrefix,
              deltaPct: a11yDeltaPct,
              deltaAmount,
              source: sourceCopy,
              projection,
            })
          : t('runRateA11yNoDelta', {
              monthLabel,
              mtd,
              source: sourceCopy,
              projection,
            })
      }
      accessibilityHint={t('a11y:openAnalytics')}
    >
      <Card>
        {/* The trend badge owns its own top-right row. A floating
            absolute badge overlapped the kicker ("RITMO DEL MES") on
            narrow screens once the source copy widened it; a flow row
            right-aligns it and keeps the kicker clear at every width. */}
        {hasCompleteComparison && delta ? (
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: up
                    ? colors.dangerContainer
                    : down
                      ? colors.primaryContainer
                      : colors.chipBg,
                },
              ]}
            >
              {up || down ? (
                <Icon
                  name={trendIcon}
                  size={14}
                  color={up ? 'red' : colors.primaryDark}
                />
              ) : null}
              <Text
                style={[
                  styles.badgeText,
                  {
                    color: up
                      ? 'red'
                      : down
                        ? colors.primaryDark
                        : colors.textSecondary,
                  },
                ]}
              >
                {badgeSentence}
              </Text>
            </View>
          </View>
        ) : null}
        <View style={styles.content}>
          <Text style={styles.kicker}>{t('runRateKicker')}</Text>
          <Text style={styles.total}>{mtd}</Text>
        </View>
        <Text style={styles.body}>
          {t('runRateProjection', { projection })}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.sm,
    backgroundColor: colors.surface,
  },
  // The badge owns the top-right row; the kicker/total flow below it,
  // so the two can never collide at any card width.
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  kicker: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.textSecondary,
  },
  total: {
    fontSize: 25,
    fontWeight: '900',
    // lineHeight: 40,
    color: colors.textPrimary,
    marginTop: spacing.xs + 15,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
  },
  badgeText: {
    fontWeight: '900',
    fontSize: 14,
    fontStyle: 'normal',
    color: 'red',
    flexShrink: 1,
  },
  body: {
    ...typography.bodyMd,
    color: colors.textPrimary,
    marginTop: spacing.md,
  },
});
