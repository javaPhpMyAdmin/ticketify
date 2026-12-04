/**
 * Pro charts screen (pro-subscription spec — REQ-CHART-1..6).
 *
 * Wraps the body in `<ProRouteGuard>` so a free user opening `/pro/charts`
 * sees the lock screen instead of the charts; once entitled, the body
 * renders the full Pro experience — the Insights v2 redesign that used to
 * live in the free analytics tab: hero spend card, insight banner, weekly
 * bar chart, summary cards, and the category budget rows.
 *
 * The month selector moves within the months that actually have receipts
 * (`getAvailableMonthKeys`), same pattern as the History tab, and every
 * month-scoped block follows the chosen month — hero (daily spend curve,
 * servicios included), banner, summary cards, category rows, and the
 * per-store bars. The weekly chart is store-derived and covers the
 * current week regardless of the selected month; utility bills
 * ("servicios") are excluded from the daily bars, the daily average, and
 * the day-detail sheet. Tapping a daily bar opens the day's item detail;
 * tapping a store bar drills into `/stores/[name]?month=...`. The
 * category rows keep the RPC-backed loading/error/empty states; the
 * hero/weekly/summary/store cards are store-derived and render
 * immediately.
 *
 * "Volver" closes the route — the screen is always pushed from the
 * analytics charts entry card, so back is the right action.
 */
import { Stack, router } from 'expo-router';
import i18next from 'i18next';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BreakdownRowSkeleton,
  Card,
  EmptyState,
  Icon,
  Pressable,
  Text,
} from '@/components';
import {
  CategoryBudgetRow,
  categoryRowKey,
  InsightBanner,
  MetricSummaryCard,
  buildOverviewHeadline,
  useMonthlyCacheData,
  useMonthlyOverview,
  useMonthlyTotals,
} from '@/features/analytics';
import {
  InsightHeroCard,
  CapsuleBarChart,
  DayDetailModal,
  StoreBars,
  type StoreBar,
  bindViewerRows,
  aggregateDayItems,
  aggregateDayTotal,
  aggregateWeeklySpend,
  aggregateYearlySpend,
  availableYearsFromCache,
  withStoreDeltas,
  annualTrendFromCacheRows,
  yearlyPointsFromCacheRows,
  resolveChartFamilyState,
  resolveStoreComparisonStatus,
  type ChartFamilyState,
  categoryDetailHref,
  getMondayOfWeek,
  pickMaxSpendIndex,
  chartCacheRowForMonth,
  computeHouseholdChangePct,
  computeHouseholdSpendDelta,
  householdRowsToReceipts,
  useHouseholdChartSeries,
} from '@/features/charts';
import { useSessionUser } from '@/features/auth';
import {
  resolveCategoryIdentity,
  resolveHouseholdCategoryVisuals,
} from '@/features/home/categories';
import { useCategoryCatalog } from '@/features/categories/hooks/useCategoryCatalog';
import { readPurchaseListByMonth } from '@/features/home/api';
import {
  aggregateCategoriesByMonth,
  currentMonthKey,
  getMonthKey,
  groupTotalsByUnit,
  monthKeyToLabel,
  monthKeyToMonthName,
  previousMonthKey,
  useAvailableMonthKeys,
  useMonthNavigation,
} from '@/features/home/hooks/useHomeFeed';
import {
  useCategoryLabel,
  useCategoryTranslator,
} from '@/i18n/hooks/useCategoryLabel';
import { useScreenTitle } from '@/i18n/hooks/useScreenTitle';
import { useLocaleStore } from '@/i18n/stores/useLocaleStore';
import { formatCurrency, todayLocalISO, yearLabel } from '@/lib/format';
import { buildResolvedSpendDelta } from '@/lib/spend-delta';
import { queryKeys } from '@/lib/query-keys';
import { readMonthlyCacheRows } from '@/lib/supabase/feature-access';
import { toQueryData } from '@/lib/supabase/query-adapters';
import { ProRouteGuard } from '@/features/pro';
import { useHouseholdStore } from '@/stores/use-household-store';
import { useReceiptsStore } from '@/stores/use-receipts-store';
import { useSettingsStore } from '@/stores/use-settings-store';
import { colors, radii, spacing, typography } from '@/theme';

/**
 * Build a chronological window of `count` months ending at `monthKey`.
 * Used to feed the hero line chart a stable x-axis regardless of which
 * months actually have receipts.
 */
function lastNMonths(monthKey: string, count: number): string[] {
  const months: string[] = [monthKey];
  let current = monthKey;
  for (let i = 1; i < count; i++) {
    current = previousMonthKey(current);
    months.unshift(current);
  }
  return months;
}

/** Granularity of the capsule bar chart card. */
type ChartPeriod = 'week' | 'month' | 'year';

/**
 * Capitalized short month name for a `YYYY-MM` key (e.g. `2026-08` → `Ago`).
 * Reads the locale-aware `date` namespace via `i18next.t()` — the same
 * source `calendar.ts` uses (per AD-12). Capitalization for chart label
 * style (e.g. `Ago` vs `ago`) happens client-side so the JSON stays
 * lowercase per the es-AR typography convention.
 */
function shortMonthLabel(monthKey: string): string {
  const month = Number(monthKey.slice(5, 7));
  if (!i18next.isInitialized) return '';
  const label = i18next.t(`date:monthAbbr.${month - 1}` as 'date:monthAbbr.0');
  if (!label) return '';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Full weekday + day-of-month label for a day ISO, e.g. "Lunes 11".
 * Reads the locale-aware `date.weekdaySunFirstFull.<day>` from
 * `i18next.t()` — single source of truth shared with the calendar
 * header (per AD-12).
 */
function dayLabel(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  const weekday = i18next.isInitialized
    ? i18next.t(
        `date:weekdaySunFirstFull.${date.getDay()}` as 'date:weekdaySunFirstFull.0',
      )
    : '';
  return i18next.isInitialized
    ? i18next.t('pro:dayLabel', { weekday, day: date.getDate() })
    : `${weekday} ${date.getDate()}`;
}

/**
 * ISO date of the `index`-th day of the week whose Monday is
 * `weekStartISO` (0 = Monday), using the exact same Monday-start math as
 * `aggregateWeeklySpend` so the tapped bar and the bar's amount always
 * agree. The week start comes from the caller (one local-derived value
 * shared by the bars, the highlight, and this tap mapping — they can
 * never diverge).
 */
function weekDayISO(weekStartISO: string, index: number): string {
  const date = new Date(`${weekStartISO}T00:00:00`);
  date.setDate(date.getDate() + index);
  return date.toISOString().slice(0, 10);
}

export default function ChartsScreen() {
  // Per-screen Stack title via `useScreenTitle` (AD-11) — keeps the
  // header reactive to locale changes without a `useTranslation` import
  // in every screen file. Falls back to the es-AR literal during the
  // brief pre-init window.
  const chartsTitle = useScreenTitle('pro:chartsTitle');
  const { t } = useTranslation(['pro', 'analytics', 'common', 'errors']);
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <Stack.Screen options={{ title: chartsTitle }} />
      <ProRouteGuard
        lockTitle={t('pro:lockTitle')}
        lockBody={t('pro:lockBody')}
        lockActionLabel={t('pro:lockActionLabel')}
      >
        <ChartsBody />
      </ProRouteGuard>
    </SafeAreaView>
  );
}

/**
 * Inline state for ONE chart family. Returning `null` for 'ready' lets every
 * resolved surface keep rendering while a different family is still pending
 * or failed — the old single screen-wide gate hid all three windows.
 */
function ChartFamilyNotice({
  state,
  errorTitle,
  noDataTitle,
  retryLabel,
  onRetry,
}: {
  state: ChartFamilyState;
  errorTitle: string;
  noDataTitle: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  if (state === 'ready') return null;
  if (state === 'error') {
    return (
      <EmptyState
        framed
        icon="exclamationmark.triangle.fill"
        title={errorTitle}
        actionLabel={retryLabel}
        onAction={onRetry}
      />
    );
  }
  if (state === 'pending') {
    return (
      <View style={styles.householdPending}>
        <BreakdownRowSkeleton />
      </View>
    );
  }
  return <EmptyState framed icon="chart.pie.fill" title={noDataTitle} />;
}

/**
 * Charts body. Pulled out so the `<ProRouteGuard>` doesn't re-mount the
 * scroll view + month selector every time the gate flips — the lock is
 * the only thing that swaps.
 */
function ChartsBody() {
  // PR 3 (`app-i18n`): single `useTranslation(['pro', 'analytics',
  // 'common'])` call covers every hardcoded string the screen renders —
  // trend copy, view toggle, period selector, summary cards, section
  // headings, a11y labels.
  const { t } = useTranslation(['pro', 'analytics', 'common', 'errors']);
  const localizeCategory = useCategoryLabel();
  const categoryTranslator = useCategoryTranslator();
  // The home feed hook owns the `records` query and hydrates the
  // receipts store; reading the store directly is the same data path
  // the History tab takes, so all screens stay in sync.
  const list = useReceiptsStore((s) => s.list);
  const currency = useSettingsStore((s) => s.currency);
  // The active UI locale comes from the locale store (set before
  // `changeLanguage` fires), so month/weekday labels re-render on locale
  // swaps (`getState()` outside a selector would miss those renders).
  const locale = useLocaleStore((s) => s.activeLocale);
  const [monthKey, setMonthKey] = useState(currentMonthKey);
  const currentYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [period, setPeriod] = useState<ChartPeriod>('week');
  // ISO date of the day whose detail sheet is open (`null` = closed).
  const [tappedDay, setTappedDay] = useState<string | null>(null);
  // Hero bars include servicios in their totals; weekly bars exclude them.
  // The day-detail modal must match the source's exclusion rule.
  const [tappedFromHero, setTappedFromHero] = useState(false);
  // Personal vs household view toggle. Only shown when the user has a household.
  const [viewMode, setViewMode] = useState<'personal' | 'household'>('personal');
  // Single source for every mode gate below: derive the household flag first
  // so personal is always its exact complement (no half-switched reads).
  const isHouseholdView = viewMode === 'household';
  const isPersonalView = !isHouseholdView;

  const householdId = useHouseholdStore((s) => s.household?.id);
  const hasHousehold = !!householdId;
  const { userId } = useSessionUser();
  // Display convergence (REQ-008): the merged catalog resolves custom
  // category visuals (label/icon/color) at every display site on this
  // screen. The hook returns `{}` before the first load, which keeps
  // this screen byte-identical until the catalog arrives.
  const { catalog } = useCategoryCatalog();

  // ── Month-scoped full receipt list ────────────────────────────────
  // Home no longer paginates: it renders from the same shared full-month
  // `monthReceipts` query used here, so the store `list` is only a
  // loading fallback. Charts detail views (day tap, category drill-down)
  // still need the full month's receipts, fetched independently so
  // detail aggregations are always accurate.
  const monthReceiptsQuery = useQuery({
    queryKey: queryKeys.monthReceipts(userId!, monthKey),
    enabled: !!userId && isPersonalView,
    queryFn: () =>
      readPurchaseListByMonth(userId!, monthKey).then(toQueryData),
  });
  // Use full month data for detail views; fall back to store list. Household
  // mode has NO personal fallback — its cache-shaped source is the 0048 RPC.
  const monthList = useMemo(
    () => (isPersonalView ? monthReceiptsQuery.data ?? list : []),
    [isPersonalView, monthReceiptsQuery.data, list],
  );
  // Single-series binding (decision 9 / pass-3 §3): the trend, weekly/daily
  // bars, store bars, day-detail, donut and top-category each render ONE
  // figure, so they consume the VIEWER-unit rows only. A row with no recorded
  // unit falls back to the viewer (REQ-8 s4). ACCEPTED under-report (Read
  // Contract s4): on a switch month the other unit's rows are excluded, not
  // re-denominated. Grouped surfaces keep `monthList`.
  const viewerList = useMemo(
    () => bindViewerRows(monthList, currency),
    [monthList, currency],
  );

  const monthKeys = useAvailableMonthKeys(userId, isPersonalView);

  // Monday of the current week, derived from the LOCAL today. Single source
  // of truth for the weekly bars, the today highlight, and the tap → day
  // ISO: a UTC slice (`toISOString`) drifts a day for late-evening stamps
  // in UTC-x zones (Sunday evening would mis-highlight and mis-week), so
  // the app convention is `todayLocalISO()` everywhere else — this keeps
  // the week chart on the same calendar.
  const weekStartISO = useMemo(() => getMondayOfWeek(todayLocalISO()), []);

  const {
    totals,
    householdTotals,
    isLoading: totalsLoading,
    error,
    hasData: totalsHasData,
    refetch,
  } = useMonthlyTotals(
    monthKey,
    isHouseholdView ? householdId : null,
  );
  // Personal cache reads/recalc writes are disabled in household mode: the
  // 0048 RPC is the only household source and must never mutate the personal
  // cache.
  const overview = useMonthlyOverview(monthKey, isPersonalView);

  // ── Cache data ──────────────────────────────────────────────────────
  const cacheRow = useMonthlyCacheData(monthKey, isPersonalView);

  // The 36-month cache window is anchored to the CURRENT month (not the
  // selected `monthKey`): `aggregateYearlySpend` always renders
  // [currentYear-2 .. currentYear], so a window ending at an older selected
  // month would slice the newest year's buckets to $0 while the annual card
  // (keyed on `selectedYear`) still shows real totals.
  const monthKeys36 = useMemo(() => lastNMonths(currentMonthKey(), 36), []);
  const monthKeys6 = lastNMonths(monthKey, 6);
  const monthsOfYear = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) =>
        `${selectedYear}-${String(i + 1).padStart(2, '0')}`,
      ),
    [selectedYear],
  );

  // Household mode: one read-only RPC window per chart family. The hook calls
  // `readHouseholdChartSeries` (migration 0048) and never writes the personal
  // cache. The query keys embed the sorted month list so the three windows
  // cache independently and a write invalidates all of them through
  // `queryKeys.householdChartSeriesPrefix`.
  const householdTrend = useHouseholdChartSeries(
    householdId,
    monthKeys6,
    isHouseholdView,
  );
  const householdYearly = useHouseholdChartSeries(
    householdId,
    monthKeys36,
    isHouseholdView,
  );
  const householdAnnual = useHouseholdChartSeries(
    householdId,
    monthsOfYear,
    isHouseholdView,
  );

  // Household mode substitutes the 0048 RPC row/receipts for BOTH the personal
  // cache row and the personal receipt list. Personal mode keeps the exact
  // previous references, so its renders remain byte-identical.
  const householdCacheRow = useMemo(
    () => chartCacheRowForMonth(householdTrend.rows, monthKey, currency),
    [householdTrend.rows, monthKey, currency],
  );
  const householdReceipts = useMemo(
    () => householdRowsToReceipts(householdTrend.rows, monthKey, currency),
    [householdTrend.rows, monthKey, currency],
  );
  const activeCacheRow = isHouseholdView ? householdCacheRow : cacheRow;
  const activeViewerList = isHouseholdView ? householdReceipts : viewerList;

  // Viewer-unit month-over-month % for the household hero badge, derived from
  // the same 0048 RPC trend window the chart uses. The delta math lives in the
  // pure, tested `computeHouseholdChangePct` helper; personal mode never runs it.
  const householdChangePct = useMemo(
    () =>
      isHouseholdView
        ? computeHouseholdChangePct({
            rows: householdTrend.rows,
            monthKey,
            previousMonthKey: previousMonthKey(monthKey),
            currency,
            hasData: householdTrend.hasData,
            failed: !!householdTrend.error,
          })
        : null,
    [
      isHouseholdView,
      householdTrend.rows,
      householdTrend.hasData,
      householdTrend.error,
      monthKey,
      currency,
    ],
  );

  // Per-family gates: a slow/failed RPC window must not hide windows that
  // already resolved. Personal mode is always 'ready', so this block has no
  // effect on the byte-identical personal render path.
  const householdTrendHasViewerData =
    householdCacheRow !== null || householdReceipts.length > 0;
  const householdYearlyHasViewerData =
    bindViewerRows(householdYearly.cacheRows, currency).length > 0;
  const householdAnnualHasViewerData =
    bindViewerRows(householdAnnual.cacheRows, currency).length > 0;

  const trendFamily = resolveChartFamilyState({
    isHouseholdView,
    failed: !!householdTrend.error,
    hasData: householdTrend.hasData,
    hasViewerData: householdTrendHasViewerData,
  });
  const yearlyFamily = resolveChartFamilyState({
    isHouseholdView,
    failed: !!householdYearly.error,
    hasData: householdYearly.hasData,
    hasViewerData: householdYearlyHasViewerData,
  });
  const annualFamily = resolveChartFamilyState({
    isHouseholdView,
    failed: !!householdAnnual.error,
    hasData: householdAnnual.hasData,
    hasViewerData: householdAnnualHasViewerData,
  });
  // The capsule card switches family with its period selector.
  const capsuleFamily = period === 'year' ? yearlyFamily : trendFamily;

  const trendQuery = useQuery({
    queryKey: queryKeys.monthlyCache(userId ?? '', `trend:${monthKey}`),
    enabled: !!userId && isPersonalView,
    queryFn: () =>
      readMonthlyCacheRows(userId!, monthKeys6).then(toQueryData),
  });
  const spendTrend = useMemo(
    () =>
      annualTrendFromCacheRows({
        rows: isHouseholdView ? householdTrend.cacheRows : trendQuery.data,
        fallbackRows: viewerList,
        monthKeys: monthKeys6,
        currency,
      }),
    [isHouseholdView, householdTrend.cacheRows, trendQuery.data, viewerList, monthKeys6, currency],
  );

  // Previous month's `store_totals` for the by-store ranking, from the SAME
  // source as the current bars: personal reuses the 6-month cache rows
  // already fetched for the trend card, household binds the viewer-unit row
  // from the 0048 RPC trend window. The comparison base is looked up
  // independently of the selected month's cache row, so a receipt-list
  // fallback month can still resolve `ready` when the previous month is in
  // that window. No new query and no fabricated zero.
  const previousStoreTotals = useMemo(() => {
    const previousMonth = previousMonthKey(monthKey);
    if (isHouseholdView) {
      return (
        chartCacheRowForMonth(householdTrend.rows, previousMonth, currency)
          ?.store_totals ?? null
      );
    }
    return (
      bindViewerRows(trendQuery.data ?? [], currency).find(
        (row) => row.year_month === previousMonth,
      )?.store_totals ?? null
    );
  }, [
    isHouseholdView,
    householdTrend.rows,
    trendQuery.data,
    monthKey,
    currency,
  ]);

  // Explicit status for the by-store comparison. A previous row already on
  // screen wins during a background refetch of that same month, so real deltas
  // are not replaced by a skeleton. This does not promise cross-month
  // stability: a first visit to a new month can still show loading. Otherwise
  // the SOURCE that owns the previous month says whether we are still loading
  // (no data yet) or the comparison is unavailable (failed, or genuinely no
  // comparison base).
  // Personal reads the 6-month cache query; household reads the same 0048 RPC
  // window as the rest of the trend family. No new query, no retry UI here —
  // ChartFamilyNotice owns retry.
  const storeComparisonStatus = resolveStoreComparisonStatus({
    pending: isHouseholdView ? !householdTrend.hasData : trendQuery.isPending,
    failed: isHouseholdView ? !!householdTrend.error : trendQuery.isError,
    hasPreviousTotals: previousStoreTotals !== null,
  });

  // 3-year spend from the materialized cache (personal mode). The store
  // list only holds optimistic scan-flow rows and is empty in practice,
  // so the "Por año" hero chart and the annual card's year navigator read
  // the cache instead — mirroring `trendQuery` / `yearQuery`.
  const yearlyQuery = useQuery({
    queryKey: queryKeys.monthlyCache(userId ?? '', `yearly:${monthKey}`),
    enabled: !!userId && isPersonalView,
    queryFn: () =>
      readMonthlyCacheRows(userId!, monthKeys36).then(toQueryData),
  });

  // Daily spend curve for the hero line chart: read from cache
  // (`daily_totals` jsonb, servicios included) or fall back to list.
  const dailySpend = useMemo(() => {
    if (activeCacheRow) {
      const [year, month] = monthKey.split('-').map(Number);
      const daysInMonth = new Date(year, month, 0).getDate();
      return Array.from({ length: daysInMonth }, (_, i) => {
        const dd = String(i + 1).padStart(2, '0');
        const dateKey = `${monthKey}-${dd}`;
        return {
          day: i + 1,
          total: activeCacheRow.daily_totals[dateKey] ?? 0,
        };
      });
    }
    // Cache not loaded: fall back to list aggregation (personal only).
    const [year, month] = monthKey.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const totalsByDay = new Map<number, number>();
    for (const receipt of activeViewerList) {
      if (getMonthKey(receipt.purchase_date) !== monthKey) continue;
      const day = Number(receipt.purchase_date.slice(8, 10));
      totalsByDay.set(day, (totalsByDay.get(day) ?? 0) + (receipt.total ?? 0));
    }
    return Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      total: totalsByDay.get(i + 1) ?? 0,
    }));
  }, [activeCacheRow, activeViewerList, monthKey]);

  // Per-store totals from cache (`store_totals` jsonb) or list aggregation.
  // The month-over-month percentage is attached by ONE pure helper after the
  // bars are built, so personal and household share the same semantics.
  const stores = useMemo(() => {
    let bars: StoreBar[];
    if (activeCacheRow) {
      const entries = Object.entries(activeCacheRow.store_totals);
      bars = entries
        .map(([name, { total }]) => ({
          storeId: name,
          storeName: name,
          total,
        }))
        .sort((a, b) => b.total - a.total);
    } else {
      const totalsByStore = new Map<string, { storeName: string; total: number }>();
      for (const receipt of activeViewerList) {
        if (getMonthKey(receipt.purchase_date) !== monthKey) continue;
        const rawName = receipt.store_name ?? '';
        const displayName = rawName.trim() || 'Sin tienda';
        const key = displayName.toLowerCase();
        const entry = totalsByStore.get(key) ?? { storeName: displayName, total: 0 };
        entry.total += receipt.total ?? 0;
        if (entry.storeName !== displayName && entry.storeName.toLowerCase() !== key) {
          entry.storeName = displayName;
        }
        totalsByStore.set(key, entry);
      }
      bars = [...totalsByStore.entries()]
        .map(([storeId, { storeName, total }]) => ({ storeId, storeName, total }))
        .sort((a, b) => {
          if (b.total !== a.total) return b.total - a.total;
          return a.storeName.localeCompare(b.storeName);
        });
    }
    return withStoreDeltas(bars, previousStoreTotals, currency);
  }, [activeCacheRow, activeViewerList, monthKey, previousStoreTotals, currency]);

  // Daily average from list aggregation or cache fallback: the month's
  // services-excluded total divided by the number of DISTINCT days actually
  // spent (a day whose only spend is servicios contributes 0 to the
  // numerator, so it must not count in the denominator — day-consistent).
  // Servicios are excluded in BOTH paths — only the hero card includes them.
  // The receipt-based list path is preferred because it can subtract
  // servicios per receipt AND count only the exact services-excluded spend
  // days; the cache has no per-day category breakdown, so it can only
  // approximate that count and is used purely as a pre-load/cache-only
  // fallback.
  const dailyAverage = useMemo(() => {
    // Preferred path: aggregate the month's REAL receipts.
    const excluded = new Set(['servicios']);
    let total = 0;
    const spendDays = new Set<number>();
    for (const receipt of activeViewerList) {
      if (getMonthKey(receipt.purchase_date) !== monthKey) continue;
      let excludedAmount = 0;
      for (const slug of excluded) {
        excludedAmount += receipt.category_totals?.[slug] ?? 0;
      }
      const effective = Math.max(0, (receipt.total ?? 0) - excludedAmount);
      total += effective;
      if (effective > 0) {
        spendDays.add(Number(receipt.purchase_date.slice(8, 10)));
      }
    }
    // Prefer the list result whenever there is at least one receipt for this
    // month. A month whose spend is entirely servicios legitimately yields 0
    // (still the correct list-derived value), so presence of receipts — not a
    // positive result — decides whether the list is authoritative.
    const monthHasReceipts = activeViewerList.some(
      (receipt) => getMonthKey(receipt.purchase_date) === monthKey,
    );
    if (monthHasReceipts) {
      return spendDays.size > 0 ? total / spendDays.size : 0;
    }
    // Fallback path: no raw viewer-unit receipt for this month in `activeViewerList` yet (the
    // monthly query is still loading and the store is empty, or a cache-only
    // imported month without raw receipts). Best effort from the cache.
    if (activeCacheRow) {
      const [year, month] = monthKey.split('-').map(Number);
      const daysInMonth = new Date(year, month, 0).getDate();
      // The cache total includes servicios; category_totals carries the
      // per-slug totals, so subtract servicios before averaging (same
      // exclusion as the primary list path).
      const serviciosTotal = activeCacheRow.category_totals?.['servicios']?.total ?? 0;
      // LIMITATION: the cache has no PER-DAY category breakdown, so the
      // spend-day count uses the closest per-day signal — every distinct day
      // with a positive `daily_totals` entry (servicios included). A day
      // dominated by a one-off servicios billing can still count toward the
      // denominator here. This is exactly why the receipt-based list path is
      // preferred: it counts the precise services-excluded spend days.
      let spendDayCount = 0;
      for (let i = 1; i <= daysInMonth; i += 1) {
        const dd = String(i).padStart(2, '0');
        if ((activeCacheRow.daily_totals[`${monthKey}-${dd}`] ?? 0) > 0) {
          spendDayCount += 1;
        }
      }
      return spendDayCount > 0 ? (activeCacheRow.total - serviciosTotal) / spendDayCount : 0;
    }
    return 0;
  }, [activeCacheRow, activeViewerList, monthKey]);

  // Top category from cache `category_totals` or list aggregation.
  const topCategory = useMemo(() => {
    if (activeCacheRow) {
      const entries = Object.entries(activeCacheRow.category_totals);
      if (entries.length === 0) return null;
      const sorted = entries.sort(([, a], [, b]) => b.total - a.total);
      const [slug, { total }] = sorted[0];
      // An unknown custom slug is an identity, not a 'Otros' data point: the
      // resolver keeps the slug as its label even with an empty catalog.
      const identity = resolveCategoryIdentity(catalog, slug);
      return {
        key: slug,
        name: localizeCategory(slug, identity.label),
        amount: total,
        icon: identity.icon,
      };
    }
    const categories = aggregateCategoriesByMonth(
      activeViewerList,
      monthKey,
      catalog,
      categoryTranslator,
    );
    return categories[0] ?? null;
  }, [
    activeCacheRow,
    activeViewerList,
    monthKey,
    catalog,
    localizeCategory,
    categoryTranslator,
  ]);

  // Check if any budgets are configured for the selected month
  const hasAnyBudgets = useMemo(
    () => totals.some((t) => t.budget_limit !== null),
    [totals],
  );
  // Line items for the open day-detail sheet. `tappedDay` guards the
  // aggregator so it never runs on an empty ISO date.
  const tappedDayItems = useMemo(() => {
    if (!tappedDay) return [];
    // Hero includes servicios; weekly excludes them.
    const exclude = tappedFromHero ? [] : ['servicios'];
    return aggregateDayItems(activeViewerList, tappedDay, exclude);
  }, [activeViewerList, tappedDay, tappedFromHero]);
  // Headline total for the open day-detail sheet — the EXACT number the
  // weekly bar showed for that day (`aggregateDayTotal`: receipt totals
  // minus servicios, clamped at 0). The item list alone can't reproduce
  // it (items are pre-discount lines), so the modal displays this instead
  // of re-summing the rows.
  const tappedDayTotal = useMemo(() => {
    if (!tappedDay) return 0;
    const exclude = tappedFromHero ? [] : ['servicios'];
    return aggregateDayTotal(activeViewerList, tappedDay, exclude);
  }, [activeViewerList, tappedDay, tappedFromHero]);

  // ── Annual trend card ──────────────────────────────────────────────
  // Years present in the cache-shaped source (the 36-month window), unioned
  // with the current year so prev-year navigation stays enabled even before
  // data for the current year exists. Household mode uses the 0048 RPC rows.
  const availableYears = useMemo(() => {
    if (isHouseholdView) {
      return availableYearsFromCache(
        bindViewerRows(householdYearly.cacheRows, currency),
        currentYear,
      );
    }
    if (yearlyQuery.data) {
      return availableYearsFromCache(yearlyQuery.data, currentYear);
    }
    return [...new Set(list.map((r) => r.purchase_date.slice(0, 4)))].sort();
  }, [isHouseholdView, householdYearly.cacheRows, yearlyQuery.data, list, currentYear, currency]);

  // Annual trend from the materialized cache (personal mode) or the household
  // series RPC. Both bind to the viewer unit; neither sums across units.
  const yearQuery = useQuery({
    queryKey: queryKeys.monthlyCache(userId ?? '', `annual:${selectedYear}`),
    enabled: !!userId && isPersonalView,
    queryFn: () =>
      readMonthlyCacheRows(userId!, monthsOfYear).then(toQueryData),
  });
  const annualTrend = useMemo(
    () =>
      annualTrendFromCacheRows({
        rows: isHouseholdView ? householdAnnual.cacheRows : yearQuery.data,
        fallbackRows: viewerList,
        monthKeys: monthsOfYear,
        currency,
      }),
    [isHouseholdView, householdAnnual.cacheRows, yearQuery.data, viewerList, monthsOfYear, currency],
  );
  const hasAnnualData = annualTrend.some((p) => p.total > 0);
  const currentMonthIdx = new Date().getMonth(); // 0–11
  const highlightIdx = selectedYear === currentYear ? currentMonthIdx : -1;

  const canGoPrevYear =
    availableYears.length > 0 && selectedYear > availableYears[0];
  const canGoNextYear = selectedYear < currentYear;
  const goPrevYear = () =>
    setSelectedYear(String(Number(selectedYear) - 1));
  const goNextYear = () =>
    setSelectedYear(String(Number(selectedYear) + 1));

  /** Store rows are only drillable for personal, named stores. */
  const handleStorePress = (store: StoreBar) => {
    if (isHouseholdView) return;
    if (store.storeId === 'sin tienda') return;
    router.push(
      `/stores/${encodeURIComponent(store.storeId)}?month=${monthKey}`,
    );
  };

  /**
   * Items for the capsule bar chart card, derived from the selected
   * granularity. The highlight marks the "active" bucket: the max-spend
   * day for the week view, the last (selected) month for the 6-month
   * trend, and the current calendar year for the year view.
   */
  const chartData = useMemo(() => {
    if (period === 'week') {
      // The highlighted bar is the day with the HIGHEST amount (first max
      // wins when tied); when every day is $0 no bar is highlighted. The
      // week start comes from `weekStartISO` (local-derived, shared with
      // the tap→day mapping), so bars and the detail sheet stay aligned.
      const weekPoints = aggregateWeeklySpend(
        activeViewerList,
        weekStartISO,
        ['servicios'],
        locale,
      );
      const maxIndex = pickMaxSpendIndex(weekPoints.map((p) => p.amount));
      return {
        title: t('pro:periodThisWeek'),
        // Utility bills (servicios) stay out of the daily bars — the same
        // exclusion the day-detail sheet applies.
        items: weekPoints.map((point, index) => ({
          // Short day name (Lun/Tue/Seg…) rather than the single-letter
          // initial: en/pt-BR initials collide (Sat+Sun `S S`, pt Wed+Thu
          // `Q Q`) and the week-only view has room for the full short name.
          label: point.day,
          value: point.amount,
          highlight: maxIndex === index,
        })),
      };
    }
    if (period === 'month') {
      const lastIndex = spendTrend.length - 1;
      return {
        title: t('pro:periodLast6Months'),
        items: spendTrend.map((point, index) => ({
          label: shortMonthLabel(point.month),
          value: point.total,
          highlight: index === lastIndex,
        })),
      };
    }
    // Cache-backed path: monthly cache rows become minimal
    // `ReceiptSpendRecord`-shaped points (first-of-month dates) so the
    // same aggregator feeds both sources. Household mode uses the 0048 rows;
    // personal mode keeps its cache path and empty-store fallback unchanged.
    // Single-series binding (decision 9): viewer-currency rows only.
    // A resolved empty personal window stays empty; only `undefined` falls
    // back to the list. Household never uses the personal list.
    if (isHouseholdView && householdYearly.cacheRows.length === 0) {
      return { title: t('pro:periodByYear'), items: [] };
    }
    const yearlyPoints = yearlyPointsFromCacheRows({
      rows: isHouseholdView ? householdYearly.cacheRows : yearlyQuery.data,
      fallbackRows: list,
      currency,
    });
    return {
      title: t('pro:periodByYear'),
      items: aggregateYearlySpend(yearlyPoints).map((point) => ({
        label: point.year,
        value: point.total,
        highlight: point.year === currentYear,
      })),
    };
  }, [period, spendTrend, weekStartISO, isHouseholdView, householdYearly.cacheRows, yearlyQuery.data, list, locale, t, activeViewerList, currency, currentYear]);

  // Household month keys come from the RPC windows, never the personal
  // `month-keys` query. Sorted newest-first, same contract as `monthKeys`.
  const householdMonthKeys = useMemo(
    () =>
      [
        ...new Set(
          [
            ...bindViewerRows(householdTrend.cacheRows, currency),
            ...bindViewerRows(householdYearly.cacheRows, currency),
            ...bindViewerRows(householdAnnual.cacheRows, currency),
          ].map((row) => row.year_month),
        ),
      ]
        .sort()
        .reverse(),
    [householdTrend.cacheRows, householdYearly.cacheRows, householdAnnual.cacheRows, currency],
  );
  const effectiveMonthKeys = isHouseholdView ? householdMonthKeys : monthKeys;

  // `effectiveMonthKeys` is newest-first. The selected month may not be in it
  // (e.g. the current month with no receipts yet): `useMonthNavigation`
  // synthesizes the current month at the front so it stays reachable via
  // "newer".
  const { canGoNewer, canGoOlder, goOlder, goNewer } = useMonthNavigation(
    effectiveMonthKeys,
    monthKey,
    setMonthKey,
  );

  // The shared delta chips require a real comparison-month NAME: a malformed
  // month key would otherwise render "vs " / "...en .". Fall back to the raw
  // key so the chip always has something meaningful to interpolate.
  const previousMonthName =
    monthKeyToMonthName(locale, previousMonthKey(monthKey)) ||
    previousMonthKey(monthKey);

  // Hero headline decision shared with the analytics overview card: in
  // household mode the hero total stays the per-unit household RPC total
  // (one figure per unit since 0044, decision 9), while the change-% badge
  // comes from the viewer-unit RPC trend window (same series as the chart);
  // totals remain per-unit and no scope/currency mix. While the RPC has not
  // resolved (loading) or errored the headline is null → the card renders a
  // neutral placeholder instead of a false "$0.00" (pinned by
  // test:analytics-headline). Personal mode: per-unit groups from the
  // selected month's rows — the cache `currentTotal` can lag a recalc, so the
  // hero states the true month sum grouped by unit.
  const householdHeadlineTotals = useMemo(() => {
    const groups =
      householdTotals.length > 0
        ? householdTotals.map((g) => ({
            currency: g.currency ?? currency,
            total: g.total,
          }))
        : [{ currency, total: 0 }];
    return isHouseholdView ? groups : [];
  }, [householdTotals, currency, isHouseholdView]);
  const overviewTotals = useMemo(() => {
    if (isHouseholdView) return [];
    const totals = groupTotalsByUnit(
      monthList
        .filter((r) => r.purchase_date.slice(0, 7) === monthKey)
        .map((r) => ({ amount: r.total ?? 0, currency: r.currency })),
      currency,
    );
    return totals.length > 0 ? totals : [{ currency, total: 0 }];
  }, [monthList, monthKey, currency, isHouseholdView]);
  const headline = buildOverviewHeadline(viewMode, {
    householdTotals: householdHeadlineTotals,
    overviewTotals,
    // The personal cache defaults `monthTotal` to 0 until it resolves; treat
    // that placeholder as unknown, not as a real zero (no false -100% badge).
    personalChangePct:
      overview.currentHasData && overview.previousHasData && !overview.isLoading
        ? overview.changePct
        : null,
    householdChangePct,
    hasHouseholdData: totalsHasData,
  });
  // Absolute month-over-month change for the hero/banner, derived from the
  // SAME scope/series that produced `headlineChangePct`: household viewer-unit
  // RPC rows vs. the personal cache totals. Kept separate from the pure
  // headline builder so its pinned contract stays untouched.
  const headlineDeltaAmount = useMemo(() => {
    if (viewMode === 'household') {
      if (!totalsHasData) return null;
      return (
        computeHouseholdSpendDelta({
          rows: householdTrend.rows,
          monthKey,
          previousMonthKey: previousMonthKey(monthKey),
          currency,
          hasData: householdTrend.hasData,
          failed: !!householdTrend.error,
        })?.deltaAmount ?? null
      );
    }
    return (
      buildResolvedSpendDelta(
        overview.currentTotal,
        overview.previousTotal,
        overview.currentHasData && !overview.isLoading,
        overview.previousHasData && !overview.isLoading,
        currency,
      )?.deltaAmount ?? null
    );
  }, [
    viewMode,
    totalsHasData,
    householdTrend.rows,
    householdTrend.hasData,
    householdTrend.error,
    monthKey,
    currency,
    overview.currentTotal,
    overview.previousTotal,
    overview.currentHasData,
    overview.previousHasData,
    overview.isLoading,
  ]);

  return (
    <>
      <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('pro:trendsTitle')}</Text>
        <Text style={styles.subtitle}>{t('pro:trendsSubtitle')}</Text>
      </View>

      {/* Personal / Household toggle — only when the user has a household */}
      {hasHousehold ? (
        <View style={styles.viewToggle}>
          {(['personal', 'household'] as const).map((mode) => {
            const active = viewMode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => setViewMode(mode)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.viewSegment, active && styles.viewSegmentActive]}
              >
                <Text
                  style={[
                    styles.viewSegmentLabel,
                    active && styles.viewSegmentLabelActive,
                  ]}
                >
                  {mode === 'personal' ? t('pro:viewPersonal') : t('pro:viewHousehold')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.monthSelector}>
        <Pressable
          onPress={goOlder}
          disabled={!canGoOlder}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('pro:previousMonthA11y')}
          accessibilityState={{ disabled: !canGoOlder }}
        >
          <Icon
            name="chevron.left"
            size={22}
            color={canGoOlder ? colors.textPrimary : colors.textSecondary}
          />
        </Pressable>
        <Text style={styles.monthLabel}>{monthKeyToLabel(locale, monthKey)}</Text>
        <Pressable
          onPress={goNewer}
          disabled={!canGoNewer}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('pro:nextMonthA11y')}
          accessibilityState={{ disabled: !canGoNewer }}
        >
          <Icon
            name="chevron.right"
            size={22}
            color={canGoNewer ? colors.textPrimary : colors.textSecondary}
          />
        </Pressable>
      </View>

      {/* Month-scoped surfaces read the trend window. The capsule card
          switches source with `period`, so it has its own family gate. */}
      <ChartFamilyNotice
        state={trendFamily}
        errorTitle={t('errors:featureAccess.generic')}
        noDataTitle={t('pro:householdNoData')}
        retryLabel={t('common:retry')}
        onRetry={() => { void householdTrend.refetch(); }}
      />
      {trendFamily === 'ready' ? (
        <>
          <InsightHeroCard
            monthLabel={monthKeyToLabel(locale, monthKey)}
            monthKey={monthKey}
            totals={headline.headlineTotals}
            deltaPct={headline.headlineChangePct}
            deltaAmount={headlineDeltaAmount}
            previousMonthName={previousMonthName}
            isCurrentMonth={monthKey === currentMonthKey()}
            dailyData={dailySpend}
            currency={currency}
            onDayPress={(dayIndex) => {
              const day = String(dayIndex + 1).padStart(2, '0');
              setTappedFromHero(true);
              setTappedDay(`${monthKey}-${day}`);
            }}
          />
          <InsightBanner
            deltaPct={headline.headlineChangePct}
            deltaAmount={headlineDeltaAmount}
            currency={currency}
            previousMonthName={previousMonthName}
            isCurrentMonth={monthKey === currentMonthKey()}
          />
        </>
      ) : null}

      {capsuleFamily !== trendFamily || period === 'year' ? (
        <ChartFamilyNotice
          state={capsuleFamily}
          errorTitle={t('errors:featureAccess.generic')}
          noDataTitle={t('pro:householdNoData')}
          retryLabel={t('common:retry')}
          onRetry={() => {
            if (period === 'year') void householdYearly.refetch();
            else void householdTrend.refetch();
          }}
        />
      ) : null}
      {capsuleFamily === 'ready' ? (
        <Card>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle} numberOfLines={1}>
              {chartData.title}
            </Text>
            <View style={styles.segmentedControl}>
              {(['week', 'month', 'year'] as const).map((key) => {
                const active = period === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setPeriod(key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.segment, active && styles.segmentActive]}
                  >
                    <Text
                      style={[
                        styles.segmentLabel,
                        active && styles.segmentLabelActive,
                      ]}
                    >
                      {key === 'week'
                        ? t('pro:periodDay')
                        : key === 'month'
                          ? t('pro:periodMonth')
                          : t('pro:periodYear')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {/* The weekly bars exclude servicios (utility bills); the caption
              documents that so the card title isn't read as the full daily
              spend. Month/year views include servicios, so the note only
              renders for the week period. */}
          {period === 'week' ? (
            <Text style={styles.weeklyCaption}>{t('pro:weeklyCaption')}</Text>
          ) : null}
          <CapsuleBarChart
            items={chartData.items}
            currency={currency}
            onPressItem={
              period === 'week'
                ? (_item, index) => {
                    setTappedFromHero(false);
                    setTappedDay(weekDayISO(weekStartISO, index));
                  }
                : undefined
            }
          />
        </Card>
      ) : null}

      {trendFamily === 'ready' ? (
        <View style={styles.summaryRow}>
          <MetricSummaryCard
            label={t('pro:topCategory')}
            value={topCategory?.name ?? t('pro:topCategoryDash')}
            subtext={
              topCategory
                ? // Single-series binding (decision 9) — see the `viewerList`
                  // comment above for the full rationale.
                  formatCurrency(topCategory.amount, currency)
                : t('pro:noSpending')
            }
            icon="chart.pie.fill"
          />
          <MetricSummaryCard
            label={t('pro:dailyAverage')}
            // Single-series binding (decision 9); see `viewerList` above.
            value={formatCurrency(dailyAverage, currency)}
            subtext={t('pro:dailyAverageSubtext')}
            icon="calendar"
          />
        </View>
      ) : null}

      {/* ── Tendencia anual ──────────────────────────────────────────── */}
      <ChartFamilyNotice
        state={annualFamily}
        errorTitle={t('errors:featureAccess.generic')}
        noDataTitle={t('pro:householdNoData')}
        retryLabel={t('common:retry')}
        onRetry={() => { void householdAnnual.refetch(); }}
      />
      <Card>
        <View style={styles.yearSelector}>
          <Pressable
            onPress={goPrevYear}
            disabled={!canGoPrevYear}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('pro:previousYearA11y')}
            accessibilityState={{ disabled: !canGoPrevYear }}
          >
            <Icon
              name="chevron.left"
              size={22}
              color={canGoPrevYear ? colors.textPrimary : colors.textSecondary}
            />
          </Pressable>
          <Text style={styles.yearLabel}>{yearLabel(selectedYear)}</Text>
          <Pressable
            onPress={goNextYear}
            disabled={!canGoNextYear}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('pro:nextYearA11y')}
            accessibilityState={{ disabled: !canGoNextYear }}
          >
            <Icon
              name="chevron.right"
              size={22}
              color={canGoNextYear ? colors.textPrimary : colors.textSecondary}
            />
          </Pressable>
        </View>
        {annualFamily === 'ready' ? (
          hasAnnualData ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ minWidth: 12 * 44 }}
            >
              <CapsuleBarChart
                cellWidth={44}
                items={annualTrend.map((point, i) => ({
                  label: shortMonthLabel(point.month),
                  value: point.total,
                  highlight: i === highlightIdx,
                }))}
                currency={currency}
                onPressItem={(_item, index) => {
                  const monthKey = monthsOfYear[index];
                  setMonthKey(monthKey);
                }}
              />
            </ScrollView>
          ) : (
            <Text style={styles.emptyYear}>{t('pro:noSpendingYear')}</Text>
          )
        ) : null}
      </Card>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('pro:byCategory')}</Text>
          <Pressable
            onPress={() => router.push('/settings/category-budgets')}
            style={({ pressed }) => [
              styles.budgetLink,
              pressed && styles.budgetLinkPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('pro:configureBudgetsA11y')}
          >
            <Icon
              name="pencil"
              size={14}
              color={colors.primary}
            />
            <Text style={styles.budgetLinkText}>
              {hasAnyBudgets ? t('pro:editBudgets') : t('pro:configureBudgets')}
            </Text>
          </Pressable>
        </View>
        {totalsLoading ? (
          <View style={styles.skeletonList}>
            {[0, 1, 2, 3].map((i) => (
              <BreakdownRowSkeleton key={i} />
            ))}
          </View>
        ) : error && !totalsHasData ? (
          // The failed RPC read must not render as a false "no data" —
          // show the user-safe message with a retry instead of the
          // breakdown (only when there is no retained data to keep).
          <EmptyState
            framed
            icon="exclamationmark.triangle.fill"
            title={error}
            actionLabel={t('common:retry')}
            onAction={() => refetch()}
          />
        ) : (
          <>
            {totals.length === 0 ? (
              <EmptyState title={t('analytics:noCategories')} />
            ) : (
              <>
              <Card padding={spacing.lg}>
                {/* Category rows are item-level line-item sums, not the
                paid total (discounts are not attributed per category —
                0029 §3): the hero headline is the only net-paid surface. */}
                <View style={styles.categoryList}>
                  {totals.map((t) => {
                    // W-5: RPC rows belong to the SPENDING member — never
                    // resolve them through the viewer's personal catalog.
                    const visual = resolveHouseholdCategoryVisuals(
                      catalog,
                      t.category_id,
                      t.category_slug,
                    );
                    return (
                      <CategoryBudgetRow
                        key={categoryRowKey(t.category_id, t.currency)}
                        categoryKey={t.category_slug}
                        name={localizeCategory(t.category_slug, t.category_name)}
                        amount={t.total}
                        percent={t.percent_of_total}
                        icon={visual.icon}
                        backgroundColor={visual.background}
                        foregroundColor={visual.foreground}
                        limit={t.budget_limit ?? undefined}
                        currency={t.currency ?? currency}
                        // Drill into the existing category detail screen
                        // (same History pattern via `categoryDetailHref`):
                        // current month omits the month param, any other
                        // month scopes it.
                        onPress={() =>
                          router.push(
                            categoryDetailHref(
                              t.category_slug,
                              monthKey,
                              currentMonthKey(),
                              isHouseholdView ? 'household' : 'personal',
                            ),
                          )
                        }
                      />
                    );
                  })}
                </View>
              </Card>
              </>
            )}
            {/* Background refetch failed but the last good totals are on
                screen — keep them and add a subtle inline note. */}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </>
        )}
      </View>

      {trendFamily === 'ready' ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('pro:byStore')}</Text>
          <Card padding={spacing.lg}>
            <StoreBars
              data={stores}
              comparisonStatus={storeComparisonStatus}
              // The chip and its screen-reader copy reuse the same comparison
              // month as the hero badge; a missing previous row yields no chip.
              previousMonthName={previousMonthName}
              // Ongoing-month copy ("Llevas gastado...") only for the live
              // month; past months keep the past-tense sentence.
              isCurrentMonth={monthKey === currentMonthKey()}
              // The absolute amount in the chip must be denominated in the
              // viewer's currency, not the component default.
              currency={currency}
              // Receipts with no store name aggregate to the `sin tienda`
              // fallback, whose drill-down screen can't reproduce the bar's
              // total (empty store_name normalizes to '' on that screen).
              // Tapping it would open a $0 page — so the row is inert.
              // The /stores/[name] drill-down is personal-scoped, so household
              // bars stay informational — tapping one would show another user's
              // data under the wrong scope. See `handleStorePress`.
              onRowPress={handleStorePress}
            />
          </Card>
        </View>
      ) : null}

      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel={t('common:back')}
        style={({ pressed }) => [
          styles.backButton,
          pressed && styles.backPressed,
        ]}
      >
        <Icon name="arrow.left" size={18} color={colors.primary} />
        <Text style={styles.backText}>{t('common:back')}</Text>
      </Pressable>
      </ScrollView>
      <DayDetailModal
        visible={tappedDay !== null}
        isoDate={tappedDay ?? ''}
        dayLabel={tappedDay ? dayLabel(tappedDay) : ''}
        items={tappedDayItems}
        total={tappedDayTotal}
        currency={currency}
        onClose={() => { setTappedDay(null); setTappedFromHero(false); }}
      />
    </>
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
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    ...typography.headlineLg,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.bodyMd,
    color: colors.textSecondary,
  },
  viewToggle: {
    flexDirection: 'row',
    backgroundColor: colors.border,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    padding: 3,
    gap: 2,
  },
  viewSegment: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  viewSegmentActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  viewSegmentLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  viewSegmentLabelActive: {
    color: colors.textPrimary,
    fontWeight: '700',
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
  yearSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  yearLabel: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.textSecondary,
  },
  emptyYear: {
    ...typography.bodyMd,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
  householdPending: {
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  chartTitle: {
    ...typography.bodyLg,
    color: colors.textPrimary,
    fontWeight: '700',
    flexShrink: 1,
  },
  // Documentational note under the weekly card title: the bars exclude
  // servicios. Only rendered for the week period.
  weeklyCaption: {
    ...typography.labelSm,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: colors.border,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    padding: 3,
    gap: 2,
  },
  segment: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  segmentActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segmentLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  segmentLabelActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  budgetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  budgetLinkPressed: {
    backgroundColor: colors.surface,
  },
  budgetLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  categoryList: {
    gap: spacing.sm,
  },
  skeletonList: {
    gap: spacing.lg,
  },
  error: {
    ...typography.labelSm,
    color: colors.danger,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.lg,
  },
  backPressed: {
    opacity: 0.85,
  },
  backText: {
    ...typography.bodyMd,
    color: colors.primary,
    fontWeight: '700',
  },
});
