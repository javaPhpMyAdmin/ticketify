import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Image, Platform, StyleSheet } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import {
  EmptyState,
  Fab,
  Icon,
  MonthlyBudgetCardSkeleton,
  Pressable,
  ReceiptRow,
  ReceiptRowSkeleton,
  Text,
  View,
} from '@/components';
import {
  MonthlyBudgetCard,
  SnacksBreakdownModal,
  useBudget,
} from '@/features/budget';
import { useCategoryCatalog } from '@/features/categories/hooks/useCategoryCatalog';
import {
  currentMonthKey,
  mapPurchaseRowsToHomeFeed,
  monthKeyToLabel,
  monthKeyToMonthName,
  previousMonthKey,
  RunRateCard,
  useAvailableMonthKeys,
  useHouseholdMonthTotal,
  useMonthNavigation,
  useMonthReceipts,
  useRunRate,
  useScanQuotaGate,
} from '@/features/home';
import {
  HouseholdCard,
  HouseholdCardSkeleton,
  useHousehold,
} from '@/features/household';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { buildSpendDelta } from '@/lib/spend-delta';
import { useSettingsStore } from '@/stores/use-settings-store';
import { colors, radii, spacing, typography } from '@/theme';
import { useSessionStore, useSessionUser } from '../../features/auth';

/**
 * NativeTabs (iOS) does not push screen content up: the first ScrollView
 * adjusts its own content inset automatically, but absolutely-positioned
 * siblings (the scan FAB) render behind the native tab bar. `TAB_BAR_HEIGHT`
 * is the UIKit base height (49pt); the home-indicator inset is added at
 * render time via `useSafeAreaInsets` so the FAB floats above the tab bar,
 * not behind its glass. On Android the Material 3 NavigationBar is taller
 * (80dp) and renders fully opaque, so we bump the offset on that platform.
 */
const TAB_BAR_HEIGHT = Platform.select({ ios: 49, android: 80, default: 49 });

export default function HomeScreen() {
  const { t } = useTranslation(['household', 'receipts', 'tickets', 'common']);
  const [snacksOpen, setSnacksOpen] = useState(false);
  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const currency = useSettingsStore((s) => s.currency);
  // The active UI locale comes from the locale store (set before
  // `changeLanguage` fires), so month labels re-render on locale swaps.
  const locale = useLocaleStore((s) => s.activeLocale);
  // Budget limit is global (one `monthly_budget` profile value); only
  // `spent` is scoped to the selected month.
  const {
    budget,
    spent,
    percent: budgetPercent,
    unitTotals: budgetUnitTotals,
    currencyMismatch: budgetCurrencyMismatch,
    error: budgetError,
    isLoading: budgetLoading,
    hasData: budgetHasData,
    isRefetching: budgetRefetching,
  } = useBudget(monthKey);
  // Kept only for the household card + its loading flag. The receipts list,
  // categories and snacks total come from `useMonthReceipts` below so every
  // month renders the SAME unified structure off the full-month rows.
  const {
    householdTotal,
    householdTotals,
    changePct: householdChangePct,
    previousTotal: householdPreviousTotal,
    isLoading: feedLoading,
  } = useHouseholdMonthTotal(monthKey);
  // Absolute month-over-month change for the household card, derived from the
  // SAME viewer-currency totals that produced `householdChangePct`.
  const householdDelta = buildSpendDelta(
    householdTotal,
    householdPreviousTotal,
    currency,
  );
  // Full-month receipts for whichever month is selected. Powers the
  // receipts list, category strip and snacks total for ANY month, and never
  // writes the receipts store (REQ-10). isLoading is surfaced so the month
  // view never flashes an empty state as a false empty month.
  const { data: monthList, isLoading: monthLoading } =
    useMonthReceipts(monthKey);
  // Both creation paths (camera + manual) share one quota gate so a free
  // user at the monthly cap cannot enter either screen; the gate shows the
  // Pro paywall dialog and returns false.
  const ensureCanScan = useScanQuotaGate();

  const handleScanPress = useCallback(async () => {
    if (!(await ensureCanScan())) return;
    router.push('/ticket/camera');
  }, [ensureCanScan]);

  const handleManualPress = useCallback(async () => {
    if (!(await ensureCanScan())) return;
    router.push('/ticket/manual');
  }, [ensureCanScan]);

  // Display convergence (REQ-008): the merged catalog converges the Home
  // feed's category rows with the other tabs — same hook, same query key,
  // same static-first resolution for canonical slugs (W-2).
  const { catalog } = useCategoryCatalog();
  const insets = useSafeAreaInsets();
  const { session } = useSessionStore();
  const { userId } = useSessionUser();
  const {
    household,
    members: householdMembers,
    isLoading: householdLoading,
  } = useHousehold();

  // Reset to the current month whenever the Home tab re-focuses (REQ-11):
  // month navigation is deliberately NOT persisted across navigations.
  useFocusEffect(
    useCallback(() => {
      setMonthKey(currentMonthKey());
    }, []),
  );
  // Canonical name key is `full_name` (see profile-sync); `name` is kept as a
  // legacy fallback. Both can be absent (email signup sets no metadata).
  const fullName =
    session?.user?.user_metadata?.full_name ??
    session?.user?.user_metadata?.name ??
    '';
  const firstName = fullName.trim().split(' ')[0];
  const displayName = firstName || t('common:userFallback');
  const avatarUrl = session?.user?.user_metadata?.avatar_url;

  // ── Month selector (REQ-5) ──────────────────────────────────────────────
  // Available months derive from the full-month query data (not the store),
  // newest first. The current (possibly empty) month is always reachable
  // via the "newer" chevron, so navigating older never strands the user.
  const monthKeys = useAvailableMonthKeys(userId);
  const { canGoNewer, canGoOlder, goNewer, goOlder } = useMonthNavigation(
    monthKeys,
    monthKey,
    setMonthKey,
  );
  // Monthly run-rate card. Returns `{ data: null }` until every visibility
  // gate passes (current month selected REQ-5a, ≥3 spend days REQ-5b,
  // current-month cache row resolved) — the parent renders nothing on null.
  const runRate = useRunRate(monthKey);

  // Unified per-month feed: receipts + categories + snacks total derived
  // from the FULL month's rows for the SELECTED month. Works identically
  // for the current and past months, and never writes the receipts store.
  // The merged catalog (W-2) converges the category rows with the other
  // tabs: custom slugs render their own visuals, canonical stays static.
  // `currency` binds the snacks total to the viewer unit only — it renders
  // under the budget card's single viewer-currency label, so a mixed month
  // must never be summed across units (Invariants). Client-Side Read Contract
  // s4: accepted under-report, never re-denominated.
  const monthFeed = useMemo(
    () => mapPurchaseRowsToHomeFeed(monthList, householdTotal, monthKey, catalog, currency),
    [monthList, householdTotal, monthKey, catalog, currency],
  );

  // Previous-month snacks total powers the micro-spending comparison badge on
  // the budget callout. Derived from THAT month's full rows (never the current
  // month's store) and bound to the viewer unit, exactly like `monthFeed`.
  const previousMonth = previousMonthKey(monthKey);
  const { data: previousMonthList } = useMonthReceipts(previousMonth);
  const previousMonthFeed = useMemo(
    () =>
      mapPurchaseRowsToHomeFeed(
        previousMonthList,
        null,
        previousMonth,
        catalog,
        currency,
      ),
    [previousMonthList, previousMonth, catalog, currency],
  );

  // Section-title counter with the origin breakdown (migration 0029):
  // "N tickets" while the month has no manual entries — the exact previous
  // copy — and "N tickets escaneados · M manual" (per-segment plural) once
  // a manual ticket exists. Derived from the feed's required isManual flag.
  const totalCount = monthFeed.receipts.length;
  const manualCount = monthFeed.receipts.filter((r) => r.isManual).length;
  const scannedCount = totalCount - manualCount;
  const counterCopy =
    manualCount === 0
      ? t(
          totalCount === 1 ? 'receipts:countAll_one' : 'receipts:countAll_other',
          { count: totalCount },
        )
      : `${t(
          scannedCount === 1
            ? 'receipts:countScanned_one'
            : 'receipts:countScanned_other',
          { count: scannedCount },
        )} · ${t(
          manualCount === 1 ? 'receipts:countManual_one' : 'receipts:countManual_other',
          { count: manualCount },
        )}`;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <FlatList
        // While the month read is in flight the list must render the
        // loading skeletons (ListEmptyComponent), so `data` is gated on
        // `monthLoading` — preserves the previous ScrollView ternary,
        // where loading masked both stale store rows and a false empty
        // month. The derivation itself (`mapPurchaseRowsToHomeFeed` +
        // `useMonthReceipts`) is untouched.
        data={monthLoading ? [] : monthFeed.receipts}
        keyExtractor={(r) => r.id}
        renderItem={({ item: r }) => (
          <ReceiptRow
            name={r.name}
            date={r.date}
            amount={r.amount}
            currency={r.currency ?? currency}
            imageUrl={r.imageUrl}
            isManual={r.isManual}
            onPress={() => router.push(`/receipts/${r.id}`)}
          />
        )}
        ListHeaderComponent={
          // Everything above the virtualized rows keeps the EXACT order
          // and content of the previous ScrollView; only the receipts
          // themselves became list items. `listHeader` carries the outer
          // scroll rhythm (16pt between sections) that used to live on
          // `scrollContent.gap`.
          <View style={styles.listHeader}>
            <View style={styles.greeting}>
              <View style={styles.greetingLeft}>
                <Text style={styles.greetingText}>
                  {t('household:greeting', { name: displayName })}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push('/profile')}
                accessibilityLabel={t('household:openProfile')}
                accessibilityRole="button"
              >
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Text style={styles.avatarInitial}>
                      {displayName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
              </Pressable>
            </View>

            {/* Month selector — lets you browse any month. The current month is
                always reachable via the "newer" chevron even when it has no
                receipts (REQ-5 / forward-navigation fix). */}
            <View style={styles.monthSelector}>
              <Pressable
                onPress={goOlder}
                disabled={!canGoOlder}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t('household:previousMonth')}
                accessibilityState={{ disabled: !canGoOlder }}
              >
                <Icon
                  name="chevron.left"
                  size={22}
                  color={canGoOlder ? colors.textPrimary : colors.textSecondary}
                />
              </Pressable>
              <Text style={styles.monthLabel}>
                {monthKeyToLabel(locale, monthKey)}
              </Text>
              <Pressable
                onPress={goNewer}
                disabled={!canGoNewer}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t('household:nextMonth')}
                accessibilityState={{ disabled: !canGoNewer }}
              >
                <Icon
                  name="chevron.right"
                  size={22}
                  color={canGoNewer ? colors.textPrimary : colors.textSecondary}
                />
              </Pressable>
            </View>

            {/* Run-rate card — below the month selector, above the budget card
                (REQ-8). Renders only when the hook yields data; on null (past
                month, loading, cache-miss pending, read failure, or any
                visibility gate) nothing occupies the slot (AD-6), so the
                `listHeader` gap absorbs the collapse. */}
            {runRate.data ? (
              <RunRateCard
                result={runRate.data}
                currency={currency}
                monthKey={monthKey}
              />
            ) : null}

            {/* Budget card + snacks callout — shown for ALL months, scoped to
                the selected month's `spent`. */}
            {budgetLoading ? (
              <MonthlyBudgetCardSkeleton />
            ) : budgetError && !budgetHasData ? (
              // A failed budget read must never look like "Límite: $0" —
              // surface the user-safe message instead of a card claiming a
              // limit that was never read.
              <Text style={styles.error}>{budgetError}</Text>
            ) : (
              <>
                <MonthlyBudgetCard
                  spent={spent}
                  limit={budget.amount}
                  currency={currency}
                  percent={budgetPercent}
                  foreignUnitTotals={
                    budgetCurrencyMismatch ? budgetUnitTotals : undefined
                  }
                  showCallout
                  wantsSnacksTotal={monthFeed.wantsSnacksTotal}
                  previousMonthSnacksTotal={previousMonthFeed.wantsSnacksTotal}
                  previousMonthName={
                    monthKeyToMonthName(locale, previousMonth) ||
                    previousMonth
                  }
                  isCurrentMonth={monthKey === currentMonthKey()}
                  onPressSnacks={() => setSnacksOpen(true)}
                />
                {/* Background refetch failed but the last good budget is on
                    screen — keep the section, only show error when NOT refetching
                    so transient failures after save don't flash red. */}
                {budgetError && !budgetRefetching ? (
                  <Text style={styles.error}>{budgetError}</Text>
                ) : null}
              </>
            )}

            {/* Household summary card — only when the user has a household.
                Shown even for solo households: the user's visual styling on
                this card should always stay visible (per user preference),
                and the card disappears once no household exists. The card
                has two async inputs: the household/members read (`useHousehold`)
                and the month total (`useHouseholdMonthTotal`). While EITHER
                is in flight the skeleton owns the footprint so the card
                never pops in fully formed; `householdLoading` is true only
                when the household query is enabled and pending, so users
                without a household never see a phantom skeleton. */}
            {household || householdLoading ? (
              householdLoading || feedLoading ? (
                <HouseholdCardSkeleton />
              ) : (
                <HouseholdCard
                  householdTotals={householdTotals}
                  changePct={householdChangePct}
                  deltaAmount={householdDelta?.deltaAmount ?? null}
                  previousMonthName={
                    monthKeyToMonthName(locale, previousMonth) ||
                    previousMonth
                  }
                  isCurrentMonth={monthKey === currentMonthKey()}
                  isLoading={feedLoading}
                />
              )
            ) : null}

            {/* Total + receipt list — shown for ALL months. `sectionBottom`
                reproduces the old 12pt `section` rhythm between the title
                and the first row / empty state below (the rows now live
                outside this View, so the section gap is inert here). */}
            <View style={[styles.section, styles.sectionBottom]}>
              <View style={styles.totalRow}>
                {monthFeed.receipts.length > 0 ? (
                  <Text style={styles.sectionTitle}>
                    {monthLoading ? '…' : counterCopy}
                  </Text>
                ) : (
                  ''
                )}
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          // Loading wins over the empty state — exactly like the old
          // ternary (`monthLoading` → skeletons, else empty month).
          monthLoading ? (
            <View style={styles.receiptList}>
              {[0, 1, 2].map((i) => (
                <ReceiptRowSkeleton key={i} />
              ))}
            </View>
          ) : (
            <EmptyState
              icon="doc.text"
              title={t('household:homeEmptyTitle')}
              body={t('household:homeEmptyBody')}
            />
          )
        }
        ItemSeparatorComponent={() => <View style={styles.rowSeparator} />}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={10}
      />

      <View
        style={[
          styles.fabWrap,
          { bottom: insets.bottom + TAB_BAR_HEIGHT + spacing.sm },
        ]}
        pointerEvents="box-none"
      >
        <Fab
          icon="camera.fill"
          iconSize={32}
          // Post-cutover (0039, revenuecat-trial-migration slice B + C):
          // the gate is binary (no 'frozen' state). The route-level gate
          // blocks frozen-trial users from reaching this screen — no per-
          // action `guard()` wrapper is needed. The previous
          // `useFrozenGuard().guard()` wrapper (migration 0035) is now a
          // no-op pass-through; inlined for clarity.
          onPress={handleScanPress}
          accessibilityLabel={t('receipts:scanA11y')}
          style={styles.fabCircle}
        />
        <Fab
          icon="plus"
          iconSize={32}
          // Manual entry consumes a scan too, so it goes through the same
          // quota gate as the camera FAB.
          onPress={handleManualPress}
          accessibilityLabel={t('tickets:manualTitle')}
          style={styles.fabCircle}
        />
      </View>

      <SnacksBreakdownModal
        visible={snacksOpen}
        onClose={() => setSnacksOpen(false)}
        monthKey={monthKey}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    // Clear the floating FAB stack: it sits right-aligned at
    // insets.bottom + TAB_BAR_HEIGHT + spacing.xl and now holds two
    // FABs (scan pill + circular "Cargar compra"), so content must scroll
    // past the taller stack or the last card hides behind it.
    paddingBottom: Platform.select({ ios: 260, android: 260, default: 260 }),
  },
  // Header wrapper above the virtualized rows: carries the 16pt section
  // rhythm the removed `scrollContent.gap` used to provide (FlatList gaps
  // would also space the ROWS, shifting the receipts zone 12→16pt, so the
  // gap moved here instead — see `rowSeparator`/`sectionBottom`).
  listHeader: {
    gap: spacing.lg,
  },
  // The receipts title is the header's LAST block; the 12pt below it
  // reproduces the old `section.gap` between title and rows/empty state
  // (the rows now live outside the section View, so its gap is inert).
  sectionBottom: {
    marginBottom: spacing.md,
  },
  // 12pt between virtualized rows — the old `receiptList.gap`.
  rowSeparator: {
    height: spacing.md,
  },
  greeting: {
    paddingTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  greetingLeft: {
    flex: 1,
  },
  greetingText: {
    ...typography.headlineLgMobile,
    color: colors.textPrimary,
  },
  section: {
    gap: spacing.md,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  monthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: '1px 2px 6px rgba(0, 0, 0, 0.3)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  monthLabel: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.textSecondary,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    gap: spacing.sm,
  },
  receiptList: {
    gap: spacing.md,
  },
  error: {
    ...typography.labelSm,
    color: colors.danger,
  },
  fabWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'flex-end',
    paddingRight: spacing.xl,
    gap: spacing.md,
    backgroundColor: 'transparent',
  },
  // Icon-only FABs: force the base pill into a circle (56 x 56; radii.full
  // on the base already rounds it). 56 is not a theme token, so it's
  // hard-coded here. The base pill's horizontal padding (spacing.xl) would
  // squeeze a 20px icon into ~16px and clip it, so icon-only circles must
  // zero the horizontal padding and rely on centering instead.
  fabCircle: {
    width: 56,
    height: 56,
    paddingHorizontal: 0,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  avatarFallback: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    ...typography.headlineMd,
    color: colors.background,
  },
});
