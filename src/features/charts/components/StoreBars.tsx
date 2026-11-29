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
   * Comparison source state. `ready` (the default, and the only state that
   * shows delta chips) keeps the existing layout; `loading` and `unavailable`
   * add an explicit localized status label instead of silently hiding chips.
   */
  comparisonStatus?: StoreComparisonStatus;
}

type DeltaDirection = 'up' | 'down' | 'same';

interface StoreDeltaPresentation {
  /**
   * Full localized sentence. It is BOTH the visible chip copy and the suffix
   * in the row's accessibility label — one readable sentence, not two.
   */
  sentence: string;
  chipBackground: string;
  chipForeground: string;
  iconName?: 'arrow.up.right' | 'arrow.down.right';
}

/** Narrow the i18next generic signature to the one this helper needs. */
type Translate = (key: string, options: Record<string, string>) => string;

/**
 * One-decimal magnitude with the decimal mark of the ACTIVE locale — no
 * language table. CLDR resolves the `es-419` region tag to a dot, so the
 * generic language subtag is what selects the locale convention here:
 * `en` → `88.2`, `es` → `88,2`, `pt` → `88,2`.
 */
function formatDeltaMagnitude(locale: string, magnitude: number): string {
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
    // readable rather than crashing the whole Trends screen. `toLocaleString`
    // still resolves the active language's decimal mark WITHOUT constructing
    // Intl.NumberFormat and without a per-language table; `toFixed` remains
    // the last resort if even that locale data is unavailable.
    try {
      return magnitude.toLocaleString(language, options);
    } catch {
      return magnitude.toFixed(1);
    }
  }
}

/**
 * Pure presentation for one store's month-over-month chip. Keeping the
 * normalization, sentence, and colors here leaves the row map focused on
 * layout and guarantees color and copy cannot drift apart.
 */
function getStoreDeltaPresentation(
  deltaPct: number | null | undefined,
  previousMonthName: string,
  t: Translate,
  locale: string,
): StoreDeltaPresentation | null {
  const delta =
    typeof deltaPct === 'number' && Number.isFinite(deltaPct) ? deltaPct : null;
  if (delta === null) return null;

  const direction: DeltaDirection =
    delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
  return {
    sentence: t(
      direction === 'up'
        ? 'insightMore'
        : direction === 'down'
          ? 'insightLess'
          : 'insightSame',
      {
        pct: formatDeltaMagnitude(locale, Math.abs(delta)),
        month: previousMonthName,
      },
    ),
    chipBackground:
      direction === 'up'
        ? colors.dangerContainer
        : direction === 'down'
          ? colors.primaryContainer
          : colors.chipBg,
    chipForeground:
      direction === 'up'
        ? colors.danger
        : direction === 'down'
          ? colors.primaryDark
          : colors.textSecondary,
    iconName:
      direction === 'up'
        ? 'arrow.up.right'
        : direction === 'down'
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
      <View
        style={[
          styles.deltaChip,
          { backgroundColor: presentation.chipBackground },
        ]}
      >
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
  translate: Translate;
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
  comparisonStatus = 'ready',
}: StoreBarsProps) {
  // PR 3 (`app-i18n`): the empty-state copy and the per-row a11y label
  // (which interpolates the localized amount) read from the `analytics`
  // namespace + the shared `formatCurrency` helper.
  const { t, i18n } = useTranslation(['analytics']);
  const translate = t as unknown as Translate;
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
                previousMonthName,
                translate,
                locale,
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
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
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
  },
  deltaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
    maxWidth: '100%',
    flexShrink: 1,
  },
  deltaChipText: {
    ...typography.labelSm,
    fontWeight: '700',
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
