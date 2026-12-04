import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { Card, Icon, Text, View, type IconName } from '@/components';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { formatCurrency } from '@/lib/format';
import {
  deriveSpendDeltaDirection,
  formatSpendDeltaSentence,
  hasCompleteSpendComparison,
  type SpendDeltaDirection,
  type SpendDeltaTranslate,
} from '@/lib/spend-delta';
import { colors, radii, spacing } from '@/theme';
import type { CurrencyTotal } from '@/types';

export interface MonthlyOverviewCardProps {
  /**
   * Per-unit headline figures (decision 9). A mixed month renders ONE
   * labeled figure per currency; a single-currency month renders today's
   * single figure (client-state s1). `null` renders the neutral placeholder
   * ("—") — the headline scope has not resolved yet, so the card never
   * states a false "$0.00".
   */
  totals: CurrencyTotal[] | null;
  /** Signed change-% badge value; null omits the badge. */
  changePct: number | null;
  /**
   * Absolute (non-negative) money change vs. the previous month, in the same
   * viewer currency/scope as `changePct`. Required beside the percentage; a
   * missing amount omits the badge just like a missing percentage.
   */
  deltaAmount?: number | null;
  /** Name of the comparison month, e.g. "Julio" — shown in the badge. */
  previousMonthName: string;
  /**
   * True when the selected month is still in progress. The badge then reads
   * "you've spent so far" instead of the past-tense sentence.
   */
  isCurrentMonth?: boolean;
  /** Viewer currency fallback for groups without a unit (legacy rows). */
  currency: string;
  /**
   * True while the unresolved household headline is still loading. Renders
   * a spinner + "Loading household data…" instead of the bare "—" dash;
   * on error (false) the neutral dash stays and the body shows the error.
   */
  isLoading?: boolean;
}

/**
 * Top stat card of the analytics tab: total spent this month plus a badge
 * comparing against the previous month. Badge semantics follow the design:
 * spending MORE is a warning (danger), spending less is positive (primary).
 * When there is no previous-month base (`changePct` null) the badge is
 * omitted — a missing comparison reads cleaner than a fabricated one.
 */
export function MonthlyOverviewCard({
  totals,
  changePct,
  deltaAmount,
  previousMonthName,
  isCurrentMonth = false,
  currency: viewerCurrency,
  isLoading = false,
}: MonthlyOverviewCardProps) {
  const { t } = useTranslation('analytics');
  const translate = t as SpendDeltaTranslate;
  const locale = useLocaleStore((s) => s.activeLocale);
  const hasChange = hasCompleteSpendComparison(
    changePct,
    deltaAmount,
    previousMonthName,
  );
  const dir: SpendDeltaDirection = hasChange
    ? deriveSpendDeltaDirection(changePct as number, deltaAmount as number)
    : 'same';
  const up = dir === 'up';
  const down = dir === 'down';
  const trendIcon: IconName = up ? 'arrow.up.right' : 'arrow.down.right';
  const groups = totals ?? [];
  const badgeSentence = hasChange
    ? formatSpendDeltaSentence(
        {
          direction: dir,
          deltaPct: changePct as number,
          deltaAmount: deltaAmount as number,
          currency: viewerCurrency,
        },
        {
          kind: 'month',
          monthName: previousMonthName,
          ongoing: isCurrentMonth,
        },
        translate,
        locale,
      )
    : '';

  return (
    <Card>
      {hasChange ? (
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
        <Text style={styles.kicker}>{t('overviewKicker')}</Text>
        {totals === null ? (
          isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>{t('loadingHousehold')}</Text>
            </View>
          ) : (
            <Text style={styles.total}>—</Text>
          )
        ) : (
          groups.map((group) => (
            <Text key={group.currency ?? 'viewer'} style={styles.total}>
              {formatCurrency(group.total, group.currency ?? viewerCurrency)}
            </Text>
          ))
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.sm,
    backgroundColor: colors.surface,
  },
  kicker: {
    fontSize: 17,
    fontWeight: 900,
    color: colors.textSecondary,
  },
  total: {
    fontSize: 25,
    fontWeight: 900,
    lineHeight: 40,
    color: colors.textPrimary,
    marginTop: spacing.xs + 15,
  },
  // Loading placeholder keeps the headline's footprint (same top margin +
  // 40pt line) so swapping in the real figure doesn't shift the card.
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
    marginTop: spacing.xs + 15,
    backgroundColor: 'transparent',
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  // Top chip row: the badge renders first inside the Card, in normal flow,
  // so it can never overlap the kicker/amount text below it.
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    // The sentence now carries an amount too, so a long localized month name
    // must wrap inside the badge instead of widening it past the card.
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
});
