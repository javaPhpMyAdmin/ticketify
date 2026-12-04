/**
 * Per-store totals for the selected month (pro-subscription spec —
 * REQ-CHART-4), rendered as legible rows instead of a raw axis chart:
 * each row shows the FULL store name, the spend amount, and a
 * proportional bar so the dominant store is visually obvious. Sorted
 * longest → shortest (the aggregator already returns that order; the
 * component just renders whatever it's given).
 *
 * The row is the tap target: pressing it fires `onRowPress` so the
 * screen can route to `/stores/[name]?month=...`. The parent decides
 * whether a given store is drillable (e.g. receipts without a store
 * name are inert).
 *
 * Empty state: when `data` is empty, renders a placeholder rather than
 * an empty chart — an empty axis is hard to read on mobile and the user
 * can't tell whether the screen is broken or genuinely has no spend.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Icon, Text } from '@/components';
import { formatCurrency } from '@/lib/format';
import {
  deriveSpendDeltaDirection,
  formatSpendDeltaSentence,
  hasCompleteSpendComparison,
  type SpendDeltaTranslate,
} from '@/lib/spend-delta';
import { colors, radii, spacing, typography } from '@/theme';

import { CHART_PALETTE } from '../constants';
import type { StoreComparisonStatus } from '../resolvedSources';

export interface StoreBar {
  /** Stable identifier (lowercased store name fallback). */
  storeId: string;
  /** Display name shown on the row. */
  storeName: string;
  /** Sum of receipt totals for this store. */
  total: number;
  /**
   * Signed one-decimal % vs. the previous month, already derived by the
   * pure `withStoreDeltas` helper. `null`/`undefined` hides the chip (the
   * store did not exist last month or there is no comparison base).
   */
  deltaPct?: number | null;
  /**
   * Absolute (non-negative) money difference vs. the previous month, in the
   * same currency/scope as `deltaPct`. The chip renders it alongside the
   * percentage; a missing amount hides the chip just like a missing pct.
   */
  deltaAmount?: number | null;
}

export interface StoreBarsProps {
  data: StoreBar[];
  /**
   * Fired with the pressed `StoreBar` when the user taps a row. The
   * screen uses this to navigate to `/stores/[name]?month=...`.
   */
  onRowPress?: (store: StoreBar) => void;
  /** Currency code for the per-store amount. */
  currency?: string;
  /** Minimum pixel height of the empty state. */
  emptyHeight?: number;
  /** Localized previous-month name used by the chip and its a11y copy. */
  previousMonthName: string;
  /**
   * True when the selected month is still in progress. The comparison then
   * uses the ongoing "you've spent so far" copy instead of past tense.
   */
  isCurrentMonth?: boolean;
  /**
   * Comparison source state. `ready` (the default, and the only state that
   * shows delta chips) keeps the existing layout; `loading` and `unavailable`
   * add an explicit localized status label instead of silently hiding chips.
   */
  comparisonStatus?: StoreComparisonStatus;
}

interface StoreDeltaPresentation {
  /**
   * Full localized sentence. It is BOTH the visible chip copy and the suffix
   * in the row's accessibility label — one readable sentence, not two.
   */
  sentence: string;
  chipForeground: string;
  iconName?: 'arrow.up.right' | 'arrow.down.right';
}

/**
 * Pure presentation for one store's month-over-month chip. Keeping the
 * normalization, sentence, and colors here leaves the row map focused on
 * layout and guarantees color and copy cannot drift apart.
 */
function getStoreDeltaPresentation(
  deltaPct: number | null | undefined,
  deltaAmount: number | null | undefined,
  previousMonthName: string,
  currency: string,
  t: SpendDeltaTranslate,
  locale: string,
  isCurrentMonth: boolean,
): StoreDeltaPresentation | null {
  const pct =
    typeof deltaPct === 'number' && Number.isFinite(deltaPct) ? deltaPct : null;
  const amount =
    typeof deltaAmount === 'number' && Number.isFinite(deltaAmount)
      ? deltaAmount
      : null;
  // A comparison needs BOTH figures AND a named period: a blank month name
  // would render "...than in .". The shared gate hides it instead.
  if (
    pct === null ||
    amount === null ||
    !hasCompleteSpendComparison(pct, amount, previousMonthName)
  ) {
    return null;
  }

  const dir = deriveSpendDeltaDirection(pct, amount);
  return {
    sentence: formatSpendDeltaSentence(
      { direction: dir, deltaPct: pct, deltaAmount: amount, currency },
      { kind: 'month', monthName: previousMonthName, ongoing: isCurrentMonth },
      t,
      locale,
    ),
    chipForeground:
      dir === 'up'
        ? colors.danger
        : dir === 'down'
          ? colors.primaryDark
          : colors.textSecondary,
    iconName:
      dir === 'up'
        ? 'arrow.up.right'
        : dir === 'down'
          ? 'arrow.down.right'
          : undefined,
  };
}

function StoreDeltaChip({
  presentation,
}: {
  presentation: StoreDeltaPresentation;
}) {
  return (
    <View style={styles.deltaRow}>
      {presentation.iconName ? (
        <Icon
          name={presentation.iconName}
          size={12}
          color={presentation.chipForeground}
        />
      ) : null}
      <Text
        accessible={false}
        style={[styles.deltaChipText, { color: presentation.chipForeground }]}
      >
        {presentation.sentence}
      </Text>
    </View>
  );
}

/**
 * An explicit status instead of silently missing chips. Text — not a bare
 * spinner — tells the user whether the comparison is still loading or truly
 * unavailable; the very same copy is the accessibility label so screen
 * readers announce it too.
 */
function StoreComparisonStatusLabel({
  status,
  translate,
}: {
  status: Exclude<StoreComparisonStatus, 'ready'>;
  translate: SpendDeltaTranslate;
}) {
  const copy = translate(
    status === 'loading'
      ? 'analytics:comparisonLoading'
      : 'analytics:comparisonUnavailable',
    {},
  );
  return (
    <Text
      accessible
      accessibilityRole="text"
      accessibilityLabel={copy}
      style={styles.comparisonStatus}
    >
      {copy}
    </Text>
  );
}

export function StoreBars({
  data,
  onRowPress,
  currency = 'UYU',
  emptyHeight = 120,
  previousMonthName,
  isCurrentMonth = false,
  comparisonStatus = 'ready',
}: StoreBarsProps) {
  // PR 3 (`app-i18n`): the empty-state copy and the per-row a11y label
  // (which interpolates the localized amount) read from the `analytics`
  // namespace + the shared `formatCurrency` helper.
  const { t, i18n } = useTranslation(['analytics']);
  const translate = t as unknown as SpendDeltaTranslate;
  const locale = i18n.language;
  if (data.length === 0) {
    return (
      <View style={[styles.empty, { minHeight: emptyHeight }]}>
        <Text style={styles.emptyText}>{t('analytics:storeBarsEmpty')}</Text>
      </View>
    );
  }

  // A comparison status only makes sense above actual store rows; the empty
  // state already explains why there is nothing to compare.
  const statusLabel =
    comparisonStatus === 'ready' ? null : (
      <StoreComparisonStatusLabel
        status={comparisonStatus}
        translate={translate}
      />
    );
  const maxTotal = data.reduce((max, store) => Math.max(max, store.total), 0);

  return (
    <View style={styles.container}>
      {statusLabel}
      {data.map((store) => {
        const ratio = maxTotal > 0 ? store.total / maxTotal : 0;
        // Keep a sliver of fill even for tiny totals so the row never
        // looks empty.
        const fillPct = `${Math.max(ratio, 0.03) * 100}%` as `${number}%`;
        const delta =
          comparisonStatus === 'ready'
            ? getStoreDeltaPresentation(
                store.deltaPct,
                store.deltaAmount,
                previousMonthName,
                currency,
                translate,
                locale,
                isCurrentMonth,
              )
            : null;
        const baseLabel = t('analytics:storeBarRowA11y', {
          storeName: store.storeName,
          amount: formatCurrency(store.total, currency),
        });
        return (
          <Pressable
            key={store.storeId}
            onPress={() => onRowPress?.(store)}
            accessibilityRole="button"
            accessibilityLabel={
              delta ? `${baseLabel} ${delta.sentence}` : baseLabel
            }
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <View style={styles.rowHeader}>
              <Text style={styles.storeName} numberOfLines={2}>
                {store.storeName}
              </Text>
              <Text style={styles.storeTotal}>
                {formatCurrency(store.total, currency)}
              </Text>
            </View>
            {delta ? <StoreDeltaChip presentation={delta} /> : null}
            <View style={styles.track}>
              <View
                style={[styles.fill, { width: fillPct }]}
                accessibilityElementsHidden
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.md,
  },
  row: {
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    // Same subtle elevation as the shared Card so every store reads as its
    // own surface instead of a flat list row.
    boxShadow: '1px 2px 6px rgba(0, 0, 0, 0.3)',
  },
  rowPressed: {
    opacity: 0.6,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  storeName: {
    ...typography.bodyLg,
    color: colors.textPrimary,
    flex: 1,
  },
  storeTotal: {
    ...typography.bodyLg,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  comparisonStatus: {
    ...typography.labelSm,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
  },
  deltaChipText: {
    ...typography.labelSm,
    fontWeight: '700',
    flexShrink: 1,
  },
  track: {
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.chipBg,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: CHART_PALETTE[0],
  },
  empty: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.chipBg,
    borderRadius: radii.md,
  },
  emptyText: {
    ...typography.bodyMd,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
  },
});
