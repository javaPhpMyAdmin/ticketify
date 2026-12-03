/**
 * Pro charts feature barrel (pro-subscription spec — REQ-CHART-1..6).
 *
 *   import { InsightHeroCard, StoreBars, aggregateDailySpend } from '@/features/charts';
 *
 * The aggregations are pure and re-exported alongside the visual
 * components so a single import covers both the math and the chart.
 * `aggregateCategoriesByMonth` is re-exported from the home feed hook
 * (single source of truth between the donut and the analytics strip).
 */
export {
  bindViewerRows,
  aggregateSpendTrend,
  aggregateStoresByMonth,
  withStoreDeltas,
  aggregateCategoriesByMonth,
  aggregateMonthlyDelta,
  aggregateWeeklySpend,
  aggregateDailyAverage,
  aggregateDailySpend,
  aggregateDayItems,
  aggregateDayTotal,
  aggregateYearlySpend,
  availableYearsFromCache,
  yearlyPointsFromCache,
  getMondayOfWeek,
  pickMaxSpendIndex,
  buildVisibleDailySeries,
  buildDailyInsight,
  weekdayInitialsForMonth,
} from './aggregate';
export type {
  SpendTrendPoint,
  StoreSpend,
  StoreDeltaBar,
  StoreDeltaBarInput,
  PreviousStoreTotals,
  HomeCategory,
  MonthlyDelta,
  WeeklySpendPoint,
  DayItemGroup,
  DailyInsight,
  DailySpendPoint,
  YearlySpendPoint,
  VisibleDailySeries,
} from './aggregate';

export { categoryDetailHref } from './categoryHref';

export {
  chartCacheRowForMonth,
  computeHouseholdChangePct,
  computeHouseholdSpendDelta,
  householdRowsToReceipts,
} from './householdSeries';
export type {
  ChartCacheRow,
  HouseholdChangeInput,
  HouseholdSpendDeltaInput,
} from './householdSeries';
export {
  annualTrendFromCacheRows,
  resolveChartFamilyState,
  resolveStoreComparisonStatus,
  yearlyPointsFromCacheRows,
} from './resolvedSources';
export type {
  ChartFamilyState,
  ResolvedCacheRow,
  StoreComparisonStatus,
} from './resolvedSources';
export { useHouseholdChartSeries } from './hooks/useHouseholdChartSeries';

export { CapsuleBarChart } from './components/CapsuleBarChart';
export type {
  CapsuleBarChartItem,
  CapsuleBarChartProps,
} from './components/CapsuleBarChart';

export { DayDetailModal } from './components/DayDetailModal';
export type { DayDetailModalProps } from './components/DayDetailModal';

export { InsightHeroCard } from './components/InsightHeroCard';
export type { InsightHeroCardProps } from './components/InsightHeroCard';

export { CategoryDonut } from './components/CategoryDonut';
export type {
  CategoryDonutProps,
  CategorySlice,
} from './components/CategoryDonut';

export { CHART_PALETTE } from './constants';

export { StoreBars } from './components/StoreBars';
export type { StoreBarsProps, StoreBar } from './components/StoreBars';

export { ChartLegend } from './components/ChartLegend';
export type { ChartLegendItem } from './components/ChartLegend';

export { ChartTooltip } from './components/ChartTooltip';
export { useChartTooltip } from './hooks/useChartTooltip';
export type { TooltipState, UseChartTooltipResult } from './hooks/useChartTooltip';
