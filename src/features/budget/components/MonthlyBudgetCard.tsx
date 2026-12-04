import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { BudgetCard, Card, Icon, Pressable, Text, View } from '@/components';
import type { BudgetUnitTotal } from '@/components/organisms/BudgetCard/BudgetCard';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { formatCurrency } from '@/lib/format';
import {
  buildSpendDelta,
  formatMicroSpendDeltaSentence,
  hasCompleteSpendComparison,
  type SpendDeltaDirection,
  type SpendDeltaTranslate,
} from '@/lib/spend-delta';
import { colors, radii, spacing } from '@/theme';

export interface MonthlyBudgetCardProps {
  spent: number;
  limit: number;
  currency: string;
  /**
   * 0..1, or `null` when no honest percentage exists (viewer currency has no
   * receipts but other units do — issue #214). Forwarded straight to
   * `BudgetCard`, which must never recompute it.
   */
  percent: number | null;
  /**
   * The real per-unit totals (units other than the viewer currency) to show in
   * the mismatch state. Forwarded to `BudgetCard`.
   */
  foreignUnitTotals?: BudgetUnitTotal[];
  /** When true, also renders a "Wants / Snacks" callout under the card. */
  showCallout?: boolean;
  wantsSnacksTotal?: number;
  /**
   * Previous month's want/impulse total in the viewer currency. When finite
   * and > 0 the callout shows a month-over-month comparison badge; a missing
   * or zero baseline hides it rather than fabricating a percentage.
   */
  previousMonthSnacksTotal?: number | null;
  /** Localized previous-month name used by the comparison badge. */
  previousMonthName?: string | null;
  /**
   * True when the selected month is still in progress. The badge then reads
   * "you've spent so far" instead of the past-tense sentence.
   */
  isCurrentMonth?: boolean;
  /**
   * Optional tap handler for the "Wants / Snacks" callout. When provided,
   * the callout becomes a pressable affordance that opens a per-item
   * breakdown of impulse spend (the home screen owns the modal — the card
   * itself only declares the affordance). When omitted, the callout stays
   * static so callers without a wired handler keep their previous layout.
   */
  onPressSnacks?: () => void;
}

/**
 * Feature-level composition: a `BudgetCard` and, optionally, the
 * "Wants / Snacks" micro-expense callout that lives next to it on
 * the home screen. When `onPressSnacks` is provided the callout body
 * becomes a Pressable, preserving the existing Card chrome. The callout
 * stays a static `View` when no handler is wired so callers without the
 * breakdown modal still render unchanged. Copy reads from the `settings`
 * namespace (it owns the budget domain).
 */
export function MonthlyBudgetCard({
  spent,
  limit,
  currency,
  percent,
  foreignUnitTotals,
  showCallout = false,
  wantsSnacksTotal = 0,
  previousMonthSnacksTotal = null,
  previousMonthName,
  isCurrentMonth = false,
  onPressSnacks,
}: MonthlyBudgetCardProps) {
  const { t } = useTranslation('settings');
  const locale = useLocaleStore((s) => s.activeLocale);
  // The spend-delta helper speaks plain `string` keys; i18next's `TFunction`
  // is key-generic, so a single narrowing cast at this boundary is required.
  const translate = t as unknown as SpendDeltaTranslate;
  // The badge states a real current/previous pair against a named month. A
  // missing or zero baseline yields `null` from `buildSpendDelta`, and the
  // shared gate then hides it — never a percentage-only fallback.
  const microDelta = buildSpendDelta(
    wantsSnacksTotal,
    previousMonthSnacksTotal,
    currency,
  );
  const microHasComparison = microDelta
    ? hasCompleteSpendComparison(
        microDelta.deltaPct,
        microDelta.deltaAmount,
        previousMonthName,
      )
    : false;
  const microDir: SpendDeltaDirection = microDelta
    ? microDelta.direction
    : 'same';
  const microUp = microDir === 'up';
  const microDown = microDir === 'down';
  const microBadgeSentence =
    microHasComparison && microDelta
      ? formatMicroSpendDeltaSentence(
          microDelta,
          previousMonthName as string,
          isCurrentMonth,
          translate,
          locale,
        )
      : '';
  // The Card chrome (background, border, padding, radius) is provided by
  // the organism and shared by both branches. Only the body container
  // switches between a static View and a Pressable, so the layout is
  // pixel-stable across states.
  const body = (
    <>
      {/* The comparison pill owns its own row at the top, mirroring the
          Household/Overview cards. Keeping it out of the content row prevents
          a long localized sentence from pushing the figure out of the card. */}
      {microHasComparison && microDelta ? (
        <View style={styles.microBadgeRow}>
          <View
            style={[
              styles.microBadge,
              {
                backgroundColor: microUp
                  ? colors.dangerContainer
                  : microDown
                    ? colors.primaryContainer
                    : colors.chipBg,
              },
            ]}
          >
            {microUp || microDown ? (
              <Icon
                name={microUp ? 'arrow.up.right' : 'arrow.down.right'}
                size={14}
                color={microUp ? 'red' : colors.primaryDark}
              />
            ) : null}
            <Text
              style={[
                styles.microBadgeText,
                {
                  color: microUp
                    ? 'red'
                    : microDown
                      ? colors.primaryDark
                      : colors.textSecondary,
                },
              ]}
            >
              {microBadgeSentence}
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.calloutRow}>
        <View style={styles.calloutHeader}>
          <Text style={styles.kicker}>{t('snacksCalloutKicker')}</Text>
          <Text style={styles.calloutLabel}>{t('snacksCalloutLabel')}</Text>
        </View>
        <View style={styles.calloutAmountBlock}>
          <Text style={styles.calloutTotal}>
            {formatCurrency(wantsSnacksTotal, currency)}
          </Text>
          <Text style={styles.calloutAmount}>{t('snacksThisMonth')}</Text>
        </View>
      </View>
    </>
  );

  return (
    <View style={styles.wrap}>
      <BudgetCard
        spent={spent}
        limit={limit}
        currency={currency}
        percent={percent}
        foreignUnitTotals={foreignUnitTotals}
      />
      {showCallout ? (
        onPressSnacks ? (
          <Card style={styles.calloutCard}>
            <Pressable
              onPress={onPressSnacks}
              disabled={wantsSnacksTotal === 0}
              accessibilityRole="button"
              accessibilityLabel={
                microHasComparison
                  ? `${t('snacksBreakdownA11y')} ${microBadgeSentence}`
                  : t('snacksBreakdownA11y')
              }
              accessibilityState={{ disabled: wantsSnacksTotal === 0 }}
              style={({ pressed }) => [
                styles.calloutPressable,
                pressed && styles.calloutPressed,
              ]}
            >
              {body}
            </Pressable>
          </Card>
        ) : (
          <Card style={styles.calloutCard}>
            <View style={styles.calloutPressable}>{body}</View>
          </Card>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.lg,
  },
  calloutCard: {
    padding: 0,
    overflow: 'hidden',
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
  calloutPressable: {
    alignItems: 'stretch',
    justifyContent: 'flex-start',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  calloutPressed: {
    opacity: 0.85,
  },
  calloutHeader: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
  },
  calloutAmountBlock: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  calloutTotal: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.primary,
  },
  microBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  kicker: {
    // ...typography.labelCaps,
    fontSize: 17,
    fontWeight: '900',
    color: colors.textSecondary,
  },
  calloutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: spacing.md,
    backgroundColor: colors.surface,
  },
  calloutLabel: {
    // ...typography.bodyLg,
    color: colors.textPrimary,
    top: 2,
    fontWeight: '600',
    fontSize: 20,
    lineHeight: 34,
    letterSpacing: 0.5,
  },
  calloutAmount: {
    // ...typography.labelSm,
    color: colors.textSecondary,
    fontSize: 17.6,
    fontWeight: '900',
  },
  // Month-over-month comparison pill. Same responsive recipe as every other
  // spend-delta badge: it wraps inside the callout instead of overflowing.
  microBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
  },
  microBadgeText: {
    fontWeight: '900',
    fontSize: 14,
    flexShrink: 1,
  },
});
