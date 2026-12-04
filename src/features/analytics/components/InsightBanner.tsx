import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Icon, Text } from '@/components';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import {
  deriveSpendDeltaDirection,
  formatSpendDeltaSentence,
  hasCompleteSpendComparison,
  type SpendDeltaDirection,
  type SpendDeltaTranslate,
} from '@/lib/spend-delta';
import { colors, radii, spacing, typography } from '@/theme';

export interface InsightBannerProps {
  /** Month-over-month percentage change. */
  deltaPct: number | null;
  /**
   * Absolute (non-negative) money change vs. the previous month, in the same
   * viewer currency/scope as `deltaPct`. Required beside the percentage; a
   * missing amount hides the banner instead of stating half the comparison.
   */
  deltaAmount?: number | null;
  /** Currency code the amount is denominated in. */
  currency?: string;
  /** Name of the comparison month, e.g. "Julio". */
  previousMonthName?: string | null;
  /**
   * True when the selected month is still in progress. The banner then uses
   * the ongoing "you've spent so far" copy instead of past tense.
   */
  isCurrentMonth?: boolean;
}

/**
 * Insight banner below the Analytics hero.
 *
 * Renders a direction-tinted banner with an icon and localized copy that
 * calls out the month-over-month spend change: more spend is red, less spend
 * is green, and no change is neutral. The copy states BOTH the absolute amount
 * and the percentage in one sentence. Hidden when there is no previous-month
 * base (`deltaPct === null`), no comparison-month name, or no absolute amount.
 */
export function InsightBanner({
  deltaPct,
  deltaAmount,
  currency = 'UYU',
  previousMonthName,
  isCurrentMonth = false,
}: InsightBannerProps) {
  const { t } = useTranslation('analytics');
  const translate = t as SpendDeltaTranslate;
  const locale = useLocaleStore((s) => s.activeLocale);

  const hasChange = hasCompleteSpendComparison(
    deltaPct,
    deltaAmount,
    previousMonthName,
  );
  if (!hasChange) {
    return null;
  }

  const dir: SpendDeltaDirection = hasChange
    ? deriveSpendDeltaDirection(deltaPct as number, deltaAmount as number)
    : 'same';
  const message = formatSpendDeltaSentence(
    {
      direction: dir,
      deltaPct: deltaPct as number,
      deltaAmount: deltaAmount as number,
      currency,
    },
    { kind: 'month', monthName: previousMonthName as string, ongoing: isCurrentMonth },
    translate,
    locale,
  );

  // One tone drives all three surfaces so the color never contradicts the
  // copy: red for more spend, green for less, neutral for no change.
  const spentMore = dir === 'up';
  const spentLess = dir === 'down';
  const toneBackgroundStyle = spentMore
    ? styles.bannerMore
    : spentLess
      ? styles.bannerLess
      : styles.bannerSame;
  const toneTextStyle = spentMore
    ? styles.textMore
    : spentLess
      ? styles.textLess
      : styles.textSame;
  const toneColor = spentMore
    ? colors.danger
    : spentLess
      ? colors.primary
      : colors.textSecondary;

  return (
    <View style={[styles.banner, toneBackgroundStyle]}>
      <Icon name="chart.bar.fill" size={22} color={toneColor} />
      <Text style={[styles.text, toneTextStyle]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  bannerMore: { backgroundColor: '#f9e9e9' },
  bannerLess: { backgroundColor: '#edf7f0' },
  bannerSame: { backgroundColor: colors.chipBg },
  text: {
    ...typography.bodyMd,
    flex: 1,
    fontWeight: '500',
  },
  textMore: { color: colors.danger },
  textLess: { color: colors.primary },
  textSame: { color: colors.textSecondary },
});
