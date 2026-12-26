import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSessionUser } from '@/features/auth';
import { useSettingsStore } from '@/stores/use-settings-store';
import { currentMonthKey } from '@/features/home/hooks/useHomeFeed';
import {
  aggregateRunRate,
  type RunRateResult,
} from '@/features/home/lib/runRate';
import { todayLocalISO } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';
import {
  readMonthlyCacheRows,
  triggerMonthlyRecalc,
} from '@/lib/supabase/feature-access';
import { toQueryData } from '@/lib/supabase/query-adapters';

/**
 * Run-rate hook for the current month (spec `monthly-run-rate`).
 *
 * Reads the personal `monthly_user_totals` cache row for the current month
 * only (projection no longer depends on previous-month baselines), triggers
 * the existing auto-recalc on a current-month cache miss, and derives the
 * card data through the pure `aggregateRunRate`.
 *
 * Returns `{ data: null }` while the card must stay hidden (REQ-5): past
 * month selected (no reads fire), loading, cache-miss pending, a read failure
 * with no data to show (never fabricate numbers; a failed background refetch
 * keeps the last-good figures), or any visibility gate inside `aggregateRunRate`.
 */
export function useRunRate(monthKey: string): { data: RunRateResult | null } {
  const { userId } = useSessionUser();
  const queryClient = useQueryClient();
  const isCurrent = monthKey === currentMonthKey();

  // AD-4: the key lives under the shared `monthlyCachePrefix` so existing
  // cache-row invalidation (receipt writes) refetches run-rate too.
  const query = useQuery({
    queryKey: [
      ...queryKeys.monthlyCachePrefix(userId ?? ''),
      'run-rate',
      monthKey,
    ],
    enabled: isCurrent && !!userId,
    queryFn: () =>
      readMonthlyCacheRows(userId!, [monthKey]).then(toQueryData),
  });

  // Cache-miss (REQ-6): recalc via RPC when the read resolved WITHOUT the
  // current-month row and no recalc of this key is already in flight.
  const triggerMutation = useMutation({
    mutationKey: ['recalc-monthly-totals'],
    mutationFn: () =>
      triggerMonthlyRecalc(userId!, monthKey).then(toQueryData),
    onSuccess: () => {
      void query.refetch();
    },
  });

  // Auto-trigger recalc when the batch resolved without the current-month row
  // and no recalc is in flight. `!query.isError` keeps the effect inert on a
  // failed read (a failed read must not trigger recalc that would mask it).
  useEffect(() => {
    const rows = query.data ?? [];
    if (
      isCurrent &&
      !!userId &&
      !query.isError &&
      !rows.some((row) => row.year_month === monthKey) &&
      !query.isLoading &&
      !triggerMutation.isPending &&
      queryClient.isMutating({ mutationKey: ['recalc-monthly-totals'] }) === 0
    ) {
      triggerMutation.mutate();
    }
  }, [isCurrent, userId, monthKey, query.data, query.isLoading, query.isError, queryClient]); // eslint-disable-line react-hooks/exhaustive-deps

  // NFR-2: re-derive on local-day flip so a month boundary mid-session never
  // serves yesterday's math. Computed outside memo so dep is stable string.
  const today = todayLocalISO();
  // Single-series binding: read viewer-currency rows only; never blend units.
  const currency = useSettingsStore((s) => s.currency);
  const viewerRows = useMemo(
    () => (query.data ?? []).filter((row) => row.currency === currency),
    [query.data, currency],
  );
  const result = useMemo(
    () => aggregateRunRate(viewerRows, today),
    [viewerRows, today],
  );

  // REQ-6 error contract: initial read error without data hides (never
  // fabricate); background refetch error with data keeps last-good figures.
  const hasData = query.data !== undefined;
  const hideOnReadError = query.isError && !hasData;
  return { data: hideOnReadError ? null : result };
}
