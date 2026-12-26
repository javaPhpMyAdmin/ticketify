/**
 * Test double for the non-run-rate Home dependencies in
 * `scripts/test-run-rate-home.mjs`.
 *
 * `HomeScreen` is rendered for real against the REAL compiled `useRunRate`,
 * `aggregateRunRate`, and `RunRateCard` modules (re-exported below), so the
 * visibility gate, data scoping, and placeholder absence under test are
 * production behavior. Only unrelated surfaces (budget, household, catalog,
 * month-receipt feeds, native navigation containers) are inert doubles.
 */
import React from 'react';

import { RunRateCard } from '../../src/features/home/components/RunRateCard';
import { useRunRate } from '../../src/features/home/hooks/useRunRate';
import { todayLocalISO } from './format';

export { __setUserId, useSessionUser } from './auth';
export { RunRateCard, useRunRate };

// --- Clock / month helpers ---------------------------------------------
// Bound to the controllable `@/lib/format` clock so Home and useRunRate agree
// on the selected/current month with no real-time dependency.

export function currentMonthKey(): string {
  return todayLocalISO().slice(0, 7);
}

export function monthKeyToLabel(_locale: string, monthKey: string): string {
  return monthKey;
}

export function monthKeyToMonthName(_locale: string, monthKey: string): string {
  return monthKey;
}

export function previousMonthKey(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function useFocusEffect(effect: () => void | (() => void)): void {
  React.useEffect(() => {
    effect();
  }, [effect]);
}

export function SafeAreaView(props: Record<string, unknown>): React.ReactElement {
  return React.createElement('SafeAreaView', null, props.children as React.ReactNode);
}

export function useSafeAreaInsets(): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  return { top: 0, bottom: 0, left: 0, right: 0 };
}

export function useSessionStore(): { profileReady: boolean; session: null } {
  return { profileReady: true, session: null };
}

// --- Inert feature surfaces --------------------------------------------

export interface StubReceipt {
  id: string;
  name: string;
  date: string;
  amount: number;
  currency?: string;
  imageUrl?: string | null;
  isManual: boolean;
}

export function mapPurchaseRowsToHomeFeed(..._args: unknown[]): {
  receipts: StubReceipt[];
  wantsSnacksTotal: number;
} {
  return { receipts: [], wantsSnacksTotal: 0 };
}

export function useAvailableMonthKeys(..._args: unknown[]): string[] {
  return ['2026-09'];
}

export function useMonthNavigation(..._args: unknown[]): {
  canGoNewer: boolean;
  canGoOlder: boolean;
  goNewer: () => void;
  goOlder: () => void;
} {
  return {
    canGoNewer: false,
    canGoOlder: false,
    goNewer: () => undefined,
    goOlder: () => undefined,
  };
}

export function useMonthReceipts(..._args: unknown[]): {
  data: unknown[];
  isLoading: boolean;
} {
  return { data: [], isLoading: false };
}

export function useHouseholdMonthTotal(..._args: unknown[]): {
  householdTotal: number;
  householdTotals: unknown[];
  changePct: number | null;
  previousTotal: number | null;
  isLoading: boolean;
} {
  return {
    householdTotal: 0,
    householdTotals: [],
    changePct: null,
    previousTotal: null,
    isLoading: false,
  };
}

export function useScanQuotaGate(..._args: unknown[]): () => Promise<boolean> {
  return async () => true;
}

export function useBudget(..._args: unknown[]): {
  budget: { amount: number };
  spent: number;
  percent: number;
  unitTotals: Record<string, number>;
  currencyMismatch: boolean;
  error: string | null;
  isLoading: boolean;
  hasData: boolean;
  isRefetching: boolean;
} {
  return {
    budget: { amount: 0 },
    spent: 0,
    percent: 0,
    unitTotals: {},
    currencyMismatch: false,
    error: null,
    isLoading: false,
    hasData: true,
    isRefetching: false,
  };
}

export function useCategoryCatalog(..._args: unknown[]): { catalog: unknown[] } {
  return { catalog: [] };
}

export function useHousehold(..._args: unknown[]): {
  household: unknown;
  members: unknown[];
  isLoading: boolean;
} {
  return { household: null, members: [], isLoading: false };
}

export function MonthlyBudgetCard(
  _props: Record<string, unknown>,
): React.ReactElement {
  return React.createElement('MonthlyBudgetCard');
}

export function SnacksBreakdownModal(
  _props: Record<string, unknown>,
): React.ReactElement {
  return React.createElement('SnacksBreakdownModal');
}

export function HouseholdCard(
  _props: Record<string, unknown>,
): React.ReactElement {
  return React.createElement('HouseholdCard');
}

export function HouseholdCardSkeleton(
  _props: Record<string, unknown>,
): React.ReactElement {
  return React.createElement('HouseholdCardSkeleton');
}
