import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { Card, Pressable, Text, View } from '@/components';
import { monthKeyToLabel } from '@/features/home/hooks/useHomeFeed';
import type { RunRateResult } from '@/features/home/lib/runRate';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { formatCurrencyWhole } from '@/lib/format';
import { colors, spacing, typography } from '@/theme';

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
 * Run-rate card for the selected month (spec `monthly-run-rate`, REQ-7):
 * MTD spend and a projected month close estimated from the recent 14-day
 * median daily spend, framed as an estimate with a leading `~` and explicit
 * 14-day wording so it never reads as a guarantee (NFR-4). The previous-month
 * comparison badge was deliberately removed: the card states the recent pace
 * and projection only, never a delta against another period.
 *
 * Presentational: all figures arrive pre-computed through
 * `aggregateRunRate`; tapping the card navigates to the Analytics tab.
 */
export function RunRateCard({ result, currency, monthKey }: RunRateCardProps) {
  // The tap-through hint lives in the `a11y` namespace; the accessibility
  // label lives in `analytics` — same figures the card renders.
  const { t } = useTranslation(['analytics', 'a11y']);
  const locale = useLocaleStore((s) => s.activeLocale);
  // The active UI locale comes from the locale store (set before
  // `changeLanguage` fires), so the month label re-renders on locale swaps.
  const monthLabel = monthKeyToLabel(locale, monthKey);
  const mtd = formatCurrencyWhole(result.mtd, currency);
  const projection = formatCurrencyWhole(result.projection, currency);

  return (
    <Pressable
      onPress={() => router.push('/analytics')}
      accessibilityRole="button"
      // VoiceOver label: one flat sentence over the same figures the card
      // renders (month, MTD, projection). There is no comparison clause to
      // announce because the card no longer compares against a baseline.
      accessibilityLabel={t('runRateA11yNoDelta', {
        monthLabel,
        mtd,
        projection,
      })}
      accessibilityHint={t('a11y:openAnalytics')}
    >
      <Card>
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
  body: {
    ...typography.bodyMd,
    color: colors.textPrimary,
    marginTop: spacing.md,
  },
});
