#!/usr/bin/env node
/**
 * Node harness for the monthly-cache module
 * (`src/features/analytics/hooks/useMonthlyCache.ts`).
 *
 * Covers:
 *   - 5.1: transformCacheToCategoryTotals (pure function)
 *   - 5.2: useMonthlyCache hook — REAL mount via jsdom + react-dom + act()
 *
 * Compiles the analytics hook module plus its dependency graph into a temp
 * directory. A require-hook redirects `@/` paths, `react-native`, and
 * `@/lib/supabase/feature-access` to stubs / controllable mocks.
 * `@tanstack/react-query` is NOT redirected — the real library is used.
 *
 * 5.2 mounts the REAL useMonthlyCache function (its real useEffect,
 * useMutation, and onSuccess→refetch) inside a React tree
 * (jsdom + react-dom/client + act()) wrapped in a real QueryClientProvider.
 * Data functions are controlled via the feature-access mock seams; a
 * `waitFor` poll flushes async query/mutation/refetch work deterministically.
 *
 * Usage: pnpm test:monthly-cache
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require_ = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const tscBin = require_.resolve('typescript/bin/tsc');
const harnessConfig = join(__dirname, 'tsconfig.monthly-cache-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'monthly-cache-test-'));
const outDir = join(workdir, 'out');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    passed += 1;
    console.log(`  ok    ${name} (${Date.now() - started}ms)`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(String((err && err.stack) || err));
  }
}

// ---------------------------------------------------------------------------
// Require-hook: redirect problematic modules to stubs / mocks.
// @tanstack/react-query is NOT redirected — the real package is used.
// ---------------------------------------------------------------------------
function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request === '@/features/auth') {
      request = join(outDir, 'scripts', 'test-stubs', 'auth.js');
    } else if (request === '@/features/home/hooks/useHomeFeed') {
      request = join(outDir, 'scripts', 'test-stubs', 'useHomeFeed.js');
    } else if (request === '@/lib/supabase') {
      request = join(outDir, 'scripts', 'test-stubs', 'supabase.js');
    } else if (request === '@/lib/supabase/feature-access') {
      request = join(__dirname, 'test-mocks', 'feature-access.js');
    } else if (request === '@/lib/supabase/storage-adapter') {
      request = join(outDir, 'scripts', 'test-stubs', 'storage-adapter.js');
    } else if (request === 'react-native') {
      request = join(outDir, 'scripts', 'test-stubs', 'react-native.js');
    } else if (request.startsWith('@/')) {
      request = join(outDir, 'src', request.slice(2));
    }
    return originalResolve.call(this, request, ...rest);
  };
}

// ---------------------------------------------------------------------------
// Compile
// ---------------------------------------------------------------------------
function compile() {
  execFileSync(
    process.execPath,
    [tscBin, '-p', harnessConfig, '--outDir', outDir],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] },
  );
}

function load(mod) {
  return import(pathToFileURL(join(outDir, mod)).href);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeCategoryEntry(slug, name, total, count) {
  return { total, count, name };
}

function makeCacheRow(overrides) {
  return {
    user_id: 'test-user-id',
    year_month: '2026-08',
    total: 0,
    // 0044: the table is re-keyed per unit — one row per (month, currency).
    currency: 'UYU',
    category_totals: {},
    store_totals: {},
    daily_totals: {},
    items_count: 0,
    updated_at: '2026-08-31T00:00:00Z',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
async function run() {
  console.log('\n[tests] compiling monthly-cache modules…');
  await compile();
  globalThis.__DEV__ = false;
  installRequireHook();
  console.log('[tests] loading compiled modules…');

  const hookMod = await load('src/features/analytics/hooks/useMonthlyCache.js');
  const { transformCacheToCategoryTotals, useMonthlyCache } = hookMod;
  const overviewMod = await load(
    'src/features/analytics/hooks/useMonthlyOverview.js',
  );
  const { useMonthlyOverview } = overviewMod;
  const { categoryRowKey } = await load('src/features/analytics/category-row-key.js');

  const authStub = await load('scripts/test-stubs/auth.js');
  if (typeof authStub.__setUserId === 'function') {
    authStub.__setUserId('test-user-id');
  }

  // Feature-access mock (controllable per test via __set* seams)
  const faMock = require_(join(__dirname, 'test-mocks', 'feature-access.js'));

  // Real settings store (shared module instance with the hook's `@/` import).
  // 0044 binds `monthTotal` to the VIEWER-currency row, so the fixtures below
  // (UYU, except 5.2.3 which uses CLP) must set the store's viewer currency.
  const settingsMod = await load('src/stores/use-settings-store.js');
  const useSettingsStore = settingsMod.useSettingsStore;

  // Real React + react-query + react-dom for mounting hooks
  const React = require_('react');
  const { act } = React;
  const { createRoot } = require_('react-dom/client');
  const { QueryClient, QueryClientProvider } = require_('@tanstack/react-query');

  //   React 19 requires this flag for act() to work outside Jest/Vitest
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  // jsdom for a minimal DOM (react-dom/client needs a container element)
  const { JSDOM } = require_('jsdom');
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  Object.defineProperty(globalThis, 'navigator', {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });

  // -----------------------------------------------------------------------
  // Hook-mount helpers
  // -----------------------------------------------------------------------
  function makeQueryClient() {
    return new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });
  }

  /**
   * Mount a hook inside a real React tree with QueryClientProvider.
   * Returns { ref, unmount, waitFor } — ref.current is always the latest hook
   * return. `waitFor(predicate)` polls until `predicate(ref.current)` is
   * truthy (bounded), flushing async query/mutation/refetch work each round.
   */
  function mountHook(hookFn, queryClient) {
    let hookResult = undefined;
    let hookError = null;

    function TestComp() {
      try {
        hookResult = hookFn();
      } catch (e) {
        hookError = e;
      }
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(TestComp),
        ),
      );
    });

    // Wait until predicate passes, flushing async work each round.
    const waitFor = async (predicate, { timeout = 2000 } = {}) => {
      const deadline = Date.now() + timeout;
      // Flush once before first poll so the initial query can resolve.
      for (;;) {
        for (let i = 0; i < 3; i += 1) {
          await act(async () => {
            await new Promise((r) => setTimeout(r, 0));
          });
        }
        if (predicate(hookResult)) return hookResult;
        if (Date.now() > deadline) {
          throw new Error(
            `waitFor timed out after ${timeout}ms; last result: ` +
              JSON.stringify(hookResult),
          );
        }
      }
    };

    return {
      ref: {
        get current() { return hookResult; },
        get error() { return hookError; },
      },
      unmount: () => {
        act(() => root.unmount());
        if (container.parentNode) container.parentNode.removeChild(container);
      },
      queryClient,
      waitFor,
    };
  }

  // 0044: `monthTotal` binds to the viewer-currency row. Fixtures below record
  // in UYU; the household test 5.2.3 overrides to CLP and restores after.
  const setViewerCurrency = (next) => {
    act(() => {
      useSettingsStore.setState({ currency: next });
    });
  };
  setViewerCurrency('UYU');

  // =========================================================================
  // 5.1 — transformCacheToCategoryTotals (pure function)
  // =========================================================================
  console.log('\n[tests] 5.1 transformCacheToCategoryTotals\n');

  await test('null row returns empty array', () => {
    const result = transformCacheToCategoryTotals(null);
    assert.deepEqual(result, []);
  });

  await test('empty category_totals returns empty array', () => {
    const result = transformCacheToCategoryTotals(
      makeCacheRow({ total: 5000, category_totals: {} }),
    );
    assert.deepEqual(result, []);
  });

  await test('single category maps all fields correctly', () => {
    const row = makeCacheRow({
      total: 1000,
      category_totals: {
        supermercado: makeCategoryEntry('supermercado', 'Supermercado', 600, 5),
      },
    });
    const result = transformCacheToCategoryTotals(row);
    assert.equal(result.length, 1);
    assert.equal(result[0].category_id, 'supermercado');
    assert.equal(result[0].category_name, 'Supermercado');
    assert.equal(result[0].category_slug, 'supermercado');
    assert.equal(result[0].total, 600);
    assert.equal(result[0].item_count, 5);
    assert.equal(result[0].budget_limit, null);
  });

  await test('mixed units: same slug yields distinct categoryRowKey values', () => {
    // A mixed-currency month stores one cache row per unit, so the same
    // category slug appears once per currency. The React key must differ or
    // FlatList/React logs "two children with the same key".
    const uyu = transformCacheToCategoryTotals(
      makeCacheRow({
        total: 1000,
        currency: 'UYU',
        category_totals: {
          snacks: makeCategoryEntry('snacks', 'Snacks', 600, 5),
        },
      }),
    )[0];
    const cop = transformCacheToCategoryTotals(
      makeCacheRow({
        total: 5000,
        currency: 'COP',
        category_totals: {
          snacks: makeCategoryEntry('snacks', 'Snacks', 4000, 3),
        },
      }),
    )[0];

    assert.equal(uyu.category_id, cop.category_id);
    assert.notEqual(
      categoryRowKey(uyu.category_id, uyu.currency),
      categoryRowKey(cop.category_id, cop.currency),
    );
    // Legacy unit-less rows fall back to the viewer currency at render time,
    // so their key must also stay unique against a unit-bearing row.
    assert.notEqual(
      categoryRowKey('snacks', undefined),
      categoryRowKey('snacks', 'UYU'),
    );
  });

  await test('percent_of_total computed correctly', () => {    const row = makeCacheRow({
      total: 1000,
      category_totals: {
        food: makeCategoryEntry('food', 'Food', 333, 2),
      },
    });
    const result = transformCacheToCategoryTotals(row);
    // 333/1000 = 0.333 → *1000 = 333 → round = 333 → /10 = 33.3
    assert.equal(result[0].percent_of_total, 33.3);
  });

  await test('percent_of_total is 0 when row.total is 0', () => {
    const row = makeCacheRow({
      total: 0,
      category_totals: {
        food: makeCategoryEntry('food', 'Food', 100, 1),
      },
    });
    const result = transformCacheToCategoryTotals(row);
    assert.equal(result[0].percent_of_total, 0);
  });

  await test('results sorted by total descending', () => {
    const row = makeCacheRow({
      total: 1500,
      category_totals: {
        small: makeCategoryEntry('small', 'Small', 200, 1),
        big: makeCategoryEntry('big', 'Big', 800, 3),
        mid: makeCategoryEntry('mid', 'Mid', 500, 2),
      },
    });
    const result = transformCacheToCategoryTotals(row);
    assert.equal(result[0].category_slug, 'big');
    assert.equal(result[0].total, 800);
    assert.equal(result[1].category_slug, 'mid');
    assert.equal(result[1].total, 500);
    assert.equal(result[2].category_slug, 'small');
    assert.equal(result[2].total, 200);
  });

  await test('multiple categories all mapped correctly', () => {
    const row = makeCacheRow({
      total: 2000,
      category_totals: {
        restaurants: makeCategoryEntry('restaurants', 'Restaurants', 800, 4),
        transport: makeCategoryEntry('transport', 'Transport', 300, 2),
        groceries: makeCategoryEntry('groceries', 'Groceries', 900, 6),
      },
    });
    const result = transformCacheToCategoryTotals(row);
    assert.equal(result.length, 3);
    // Sorted desc: groceries (900), restaurants (800), transport (300)
    assert.equal(result[0].category_slug, 'groceries');
    assert.equal(result[0].percent_of_total, 45); // 900/2000 = 0.45 → 45.0
    assert.equal(result[1].category_slug, 'restaurants');
    assert.equal(result[1].percent_of_total, 40); // 800/2000 = 0.40 → 40.0
    assert.equal(result[2].category_slug, 'transport');
    assert.equal(result[2].percent_of_total, 15); // 300/2000 = 0.15 → 15.0
    assert.equal(result[2].budget_limit, null);
  });

  await test('percent_of_total rounds to one decimal', () => {
    const row = makeCacheRow({
      total: 3000,
      category_totals: {
        misc: makeCategoryEntry('misc', 'Misc', 1001, 1),
      },
    });
    const result = transformCacheToCategoryTotals(row);
    // 1001/3000 = 0.333666… → *1000 = 333.666… → round = 334 → /10 = 33.4
    assert.equal(result[0].percent_of_total, 33.4);
  });

  // =========================================================================
  // 5.2 — useMonthlyCache hook (REAL mount: jsdom + react-query + act)
  //
  // Each test:
  //   1. Arms the feature-access mock seams
  //   2. Mounts the REAL useMonthlyCache via createRoot + act
  //   3. Asserts against the real hook's return values
  //   4. Unmounts and clears the QueryClient
  // =========================================================================
  console.log('\n[tests] 5.2 useMonthlyCache hook (real mount)\n');

  // --- 5.2.1 Personal cache-hit: row present → totals mapped, no recalc ---
  await test('cache hit: row present → totals mapped (real hook)', async () => {
    faMock.__reset();
    const cacheRow = makeCacheRow({
      total: 1000,
      currency: 'UYU',
      category_totals: {
        food: makeCategoryEntry('food', 'Food', 1000, 5),
      },
    });
    // `readMonthlyCacheRowsForMonth` returns an ARRAY since 0044 (one row per unit).
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [cacheRow],
    }));
    faMock.__setTriggerMonthlyRecalc(async () => ({
      status: 'ok',
      data: undefined,
    }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) => !!r && r.hasData === true && r.monthTotal === 1000,
      );
      assert.equal(ref.current.totals.length, 1);
      assert.equal(ref.current.totals[0].total, 1000);
      assert.equal(ref.current.totals[0].category_slug, 'food');
      assert.equal(ref.current.monthTotal, 1000);
      assert.equal(ref.current.isLoading, false);
      assert.equal(ref.current.hasData, true);
      assert.equal(ref.current.error, null);
      // Personal mode surfaces no per-unit household groups.
      assert.deepEqual(ref.current.householdTotals, []);
    } finally {
      unmount();
    }
  });

  // --- 5.2.2 Personal cache-miss → triggerMonthlyRecalc → refetch populates ---
  await test('cache miss: triggers recalc, refetch populates totals (real hook)', async () => {
    faMock.__reset();
    const refetchedRow = makeCacheRow({
      total: 500,
      category_totals: {
        food: makeCategoryEntry('food', 'Food', 500, 3),
      },
    });

    // Counter-based mock: 1st call = empty array (cache miss), 2nd+ = row
    let fetchCount = 0;
    faMock.__setReadMonthlyCacheRowsForMonth(async () => {
      fetchCount += 1;
      if (fetchCount === 1) return { status: 'ok', data: [] };
      return { status: 'ok', data: [refetchedRow] };
    });

    let recalcCalled = false;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalled = true;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      // After mount + resolve: data should be the refetched row
      // (useEffect saw null → mutated → onSuccess → refetch → got row)
      await waitFor(
        (r) => !!r && r.hasData === true && r.totals.length === 1,
      );
      assert.equal(ref.current.totals[0].total, 500);
      assert.equal(ref.current.monthTotal, 500);
      assert.equal(ref.current.hasData, true);
      // The recalc mutation was triggered
      assert.equal(recalcCalled, true);
    } finally {
      unmount();
    }
  });

  // --- 5.2.3 Household mode: net headline + category rows, no recalc ---
  await test('household mode: net headline source, no recalc (real hook)', async () => {
    faMock.__reset();
    const householdTotals = [
      {
        category_id: 'groceries',
        category_name: 'Groceries',
        category_slug: 'groceries',
        total: 480,
        item_count: 3,
        percent_of_total: 96,
        budget_limit: null,
      },
      {
        category_id: 'foods',
        category_name: 'Foods',
        category_slug: 'foods',
        total: 20,
        item_count: 1,
        percent_of_total: 4,
        budget_limit: null,
      },
    ];

    let recalcCalled = false;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalled = true;
      return { status: 'ok', data: undefined };
    });

    // readCategoryTotals is used by the analytics api.ts module's
    // fetchMonthlyTotals — control household DATA (bars) through this seam.
    faMock.__setReadCategoryTotals(async (yearMonth, householdId) => {
      assert.equal(!!householdId, true, 'householdId should be truthy');
      return { status: 'ok', data: householdTotals };
    });

    // readMonthlyPurchasesTotal is the NEW headline source (D2): net + confirmed.
    // Gross category rows sum 500.00; the net RPC says 499.60 (a 0.40
    // end-of-receipt discount is not a line item — 0029 §3) — the headline
    // MUST come from the net RPC, not the category reduce. 0044: the rows
    // are per-unit {(currency, total)} — the hook surfaces them as
    // `householdTotals` for grouped headline renders.
    faMock.__setReadMonthlyPurchasesTotal(async (yearMonth, householdId) => {
      assert.equal(!!householdId, true, 'net RPC must be household-scoped');
      assert.equal(yearMonth, '2026-08', 'net RPC must receive the year-month');
      return { status: 'ok', data: [{ total: 499.6, currency: 'CLP' }] };
    });

    // Viewer unit CLP so the single-series `monthTotal` binds the CLP net row.
    setViewerCurrency('CLP');

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08', 'hh-123'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) => !!r && r.hasData === true && r.totals.length === 2,
      );
      // Headline = net final paid via the shared household key's RPC.
      assert.equal(ref.current.monthTotal, 499.6);
      // Category rows stay item-level line-item sums (D3) — NOT the total.
      assert.equal(ref.current.totals[0].category_slug, 'groceries');
      assert.equal(ref.current.totals[0].total, 480);
      // 0044: per-unit net groups surface for the grouped headline.
      assert.deepEqual(ref.current.householdTotals, [
        { total: 499.6, currency: 'CLP' },
      ]);
      assert.equal(ref.current.hasData, true);
      // Household mode should NOT trigger recalc
      assert.equal(recalcCalled, false);
    } finally {
      unmount();
      setViewerCurrency('UYU');
    }
  });

  // --- 5.2.4 Household mode: empty data → net headline is 0 (resolved) ---
  await test('household mode: empty data → monthTotal is 0 (real hook)', async () => {
    faMock.__reset();
    faMock.__setReadCategoryTotals(async () => ({
      status: 'ok',
      data: [],
    }));
    // Net seam armed explicitly: empty-but-resolved → 0, NOT a placeholder
    // (hasData stays true — spec: empty-but-resolved household shows 0).
    faMock.__setReadMonthlyPurchasesTotal(async () => ({
      status: 'ok',
      data: [],
    }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08', 'hh-123'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) => !!r && r.hasData === true && r.totals.length === 0,
      );
      assert.equal(ref.current.monthTotal, 0);
      assert.equal(ref.current.hasData, true);
      // Resolved-but-empty: no per-unit groups either.
      assert.deepEqual(ref.current.householdTotals, []);
    } finally {
      unmount();
    }
  });

  // --- 5.2.5 Cache hit: multiple categories → sorted desc by total ---
  await test('cache hit: multiple categories → sorted desc by total (real hook)', async () => {
    faMock.__reset();
    const cacheRow = makeCacheRow({
      total: 2000,
      category_totals: {
        cheap: makeCategoryEntry('cheap', 'Cheap', 100, 1),
        expensive: makeCategoryEntry('expensive', 'Expensive', 1200, 4),
        mid: makeCategoryEntry('mid', 'Mid', 700, 2),
      },
    });
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [cacheRow],
    }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) => !!r && r.hasData === true && r.totals.length === 3,
      );
      assert.equal(ref.current.totals[0].category_slug, 'expensive');
      assert.equal(ref.current.totals[1].category_slug, 'mid');
      assert.equal(ref.current.totals[2].category_slug, 'cheap');
    } finally {
      unmount();
    }
  });

  // --- 5.2.6 Personal cache-hit: no recalc side effect ---
  await test('cache hit: no recalc triggered (real hook, verifies side-effect)', async () => {
    faMock.__reset();
    let recalcCalls = 0;
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [makeCacheRow({ total: 100, currency: 'UYU' })],
    }));
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) => !!r && r.hasData === true && r.monthTotal === 100,
      );
      // Recalc should NEVER have been called
      assert.equal(recalcCalls, 0);
    } finally {
      unmount();
    }
  });

  // --- 5.2.7 Cache-miss initial: unresolved while the recalc/refetch is in
  // flight, then a verified empty month once it settles ---
  await test('cache miss initial: unresolved (hasData false, loading) then settled empty (real hook)', async () => {
    faMock.__reset();
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [],
    }));

    // Hold the recalc open so the unresolved window is observable. Before this
    // fix the empty read counted as data immediately (hasData true) and the
    // comparison fabricated -100%; the hook must instead withhold it.
    let recalcStarted = false;
    let releaseRecalc = () => {};
    const recalcGate = new Promise((resolve) => {
      releaseRecalc = resolve;
    });
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcStarted = true;
      await recalcGate;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      // Wait until the empty read has resolved AND the recalc has fired: this
      // is the real unresolved window, not the pre-load placeholder.
      await waitFor(() => recalcStarted);
      await waitFor((r) => !!r);
      assert.equal(
        ref.current.hasData,
        false,
        'an unresolved empty read is not data',
      );
      assert.equal(ref.current.isLoading, true, 'the recalc is still in flight');
      assert.equal(ref.current.totals.length, 0);
      assert.equal(ref.current.monthTotal, 0);

      // Release the recalc: the empty refetch settles → verified empty month.
      releaseRecalc();
      await waitFor((r) => !!r && r.hasData === true && r.isLoading === false);
      assert.equal(ref.current.hasData, true, 'a settled empty month is real');
      assert.equal(ref.current.isLoading, false);
      assert.equal(ref.current.totals.length, 0);
      assert.equal(ref.current.monthTotal, 0);
    } finally {
      releaseRecalc();
      unmount();
    }
  });

  // --- 5.2.8 Personal cache-hit with budgets → budget_limit merged (AD-5) ---
  await test('personal: budget_limit merged from budgets (real hook)', async () => {
    faMock.__reset();
    const cacheRow = makeCacheRow({
      total: 1000,
      currency: 'UYU',
      category_totals: {
        food: makeCategoryEntry('food', 'Food', 800, 4),
      },
    });
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [cacheRow],
    }));
    faMock.__setReadCategoryBudgets(async () => ({
      status: 'ok',
      data: [
        {
          user_id: 'test-user-id',
          category_slug: 'food',
          month: '2026-08',
          amount: 50000,
        },
      ],
    }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) => !!r && r.hasData === true && r.totals.length === 1,
      );
      // The personal totals carry the real budget limit — the surfacing
      // contract for charts/analytics bars (spec REQ: budget_limit non-null
      // → progress bar; AD-5 post-step merge in useMonthlyCache).
      assert.equal(ref.current.totals[0].category_slug, 'food');
      assert.equal(ref.current.totals[0].budget_limit, 50000);
      assert.equal(ref.current.totals[0].total, 800);
    } finally {
      unmount();
    }
  });

  // --- 5.2.9 Cache miss whose recalc FAILS → error + hasData false ---
  await test('cache miss + failed recalc → surfaces error, hasData false (real hook)', async () => {
    faMock.__reset();
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [],
    }));
    faMock.__setTriggerMonthlyRecalc(async () => ({
      status: 'error',
      message: 'No se pudieron cargar los datos.',
    }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.error !== null);
      // A failed recompute over an empty read is NOT a verified empty month:
      // the hook must report the error and withhold `hasData`.
      assert.equal(typeof ref.current.error, 'string');
      assert.equal(ref.current.hasData, false);
      assert.equal(ref.current.monthTotal, 0);
    } finally {
      unmount();
    }
  });

  // --- 5.2.10 Personal mixed-currency month → viewer-unit row only (R1) ---
  // Discriminating fixture: two rows with DIFFERENT totals. The old
  // cross-unit reduce would return 600; the viewer-currency binding must
  // return exactly 100 (the UYU row), proving a regression back to the
  // reduce fails here (every earlier monthTotal fixture had one currency
  // row, so reduce and find were numerically identical).
  await test('mixed personal currency: monthTotal binds viewer unit only, never sums (real hook)', async () => {
    faMock.__reset();
    setViewerCurrency('UYU');
    faMock.__setReadMonthlyCacheRowsForMonth(async () => ({
      status: 'ok',
      data: [
        makeCacheRow({ total: 100, currency: 'UYU' }),
        makeCacheRow({ total: 500, currency: 'CLP' }),
      ],
    }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.hasData === true);
      assert.equal(ref.current.monthTotal, 100, 'monthTotal must bind the UYU row');
      assert.notEqual(ref.current.monthTotal, 600, 'never sum across units (R1)');
    } finally {
      unmount();
    }
  });

  // --- 5.2.11 Household mixed-currency net → viewer-unit row only (R1) ---
  // CLP 70 + USD 5: the viewer CLP binding must total 70, never 75.
  await test('mixed household currency: monthTotal binds viewer unit only, never sums (real hook)', async () => {
    faMock.__reset();
    faMock.__setReadCategoryTotals(async () => ({ status: 'ok', data: [] }));
    faMock.__setReadMonthlyPurchasesTotal(async () => ({
      status: 'ok',
      data: [
        { total: 70, currency: 'CLP' },
        { total: 5, currency: 'USD' },
      ],
    }));

    setViewerCurrency('CLP');
    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyCache('2026-08', 'hh-123'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.hasData === true && r.householdTotals.length === 2);
      assert.equal(ref.current.monthTotal, 70, 'monthTotal must bind the CLP net row');
      assert.notEqual(ref.current.monthTotal, 75, 'never sum across units (R1)');
      // Both units still surface for the grouped headline.
      assert.deepEqual(ref.current.householdTotals, [
        { total: 70, currency: 'CLP' },
        { total: 5, currency: 'USD' },
      ]);
    } finally {
      unmount();
      setViewerCurrency('UYU');
    }
  });

  // --- 5.2.12 Cache miss -> recalc -> gated refetch: no fabricated -100% ---
  await test('cache miss: overview hides -100% until the recalc refetch lands (real hooks)', async () => {
    faMock.__reset();
    setViewerCurrency('UYU');
    const previousRow = makeCacheRow({
      year_month: '2026-07',
      total: 100,
      currency: 'UYU',
    });
    const refetchedRow = makeCacheRow({
      total: 100,
      currency: 'UYU',
    });

    let currentReads = 0;
    let refetchStarted = false;
    let releaseRefetch = () => {};
    const refetchGate = new Promise((resolve) => {
      releaseRefetch = resolve;
    });
    faMock.__setReadMonthlyCacheRowsForMonth(async (_userId, yearMonth) => {
      if (yearMonth === '2026-07') return { status: 'ok', data: [previousRow] };
      currentReads += 1;
      if (currentReads === 1) return { status: 'ok', data: [] };
      // The follow-up read is deliberately held open: the empty read is still
      // on screen while the recalc has completed and the refetch is in flight.
      refetchStarted = true;
      await refetchGate;
      return { status: 'ok', data: [refetchedRow] };
    });

    let recalcCalled = false;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalled = true;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyOverview('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor(() => recalcCalled && refetchStarted);
      assert.equal(ref.current.previousTotal, 100, 'previous month is resolved');
      assert.equal(ref.current.currentTotal, 0, 'current month still reads empty');
      assert.notEqual(
        ref.current.changePct,
        -100,
        'an unresolved empty read must never fabricate -100%',
      );
      assert.equal(ref.current.changePct, null, 'the delta is withheld');
      assert.equal(ref.current.currentHasData, false, 'empty read is not resolved yet');
      assert.equal(ref.current.isLoading, true, 'the post-recalc refetch is loading');

      releaseRefetch();
      await waitFor(
        (r) =>
          !!r &&
          r.currentHasData === true &&
          r.currentTotal === 100 &&
          r.isLoading === false,
      );
      assert.equal(ref.current.changePct, 0, 'the real 100 vs 100 delta is 0%');
    } finally {
      releaseRefetch();
      unmount();
    }
  });

  // --- 5.2.13 Settled empty month keeps its genuine -100% delta ---
  await test('settled empty month: overview keeps the genuine -100% (real hooks)', async () => {
    faMock.__reset();
    setViewerCurrency('UYU');
    const previousRow = makeCacheRow({
      year_month: '2026-07',
      total: 100,
      currency: 'UYU',
    });
    faMock.__setReadMonthlyCacheRowsForMonth(async (_userId, yearMonth) => ({
      status: 'ok',
      data: yearMonth === '2026-07' ? [previousRow] : [],
    }));
    faMock.__setTriggerMonthlyRecalc(async () => ({ status: 'ok', data: undefined }));

    const { ref, unmount, waitFor } = mountHook(
      () => useMonthlyOverview('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor(
        (r) =>
          !!r &&
          r.currentHasData === true &&
          r.previousHasData === true &&
          r.isLoading === false,
      );
      assert.equal(ref.current.currentTotal, 0);
      assert.equal(
        ref.current.changePct,
        -100,
        'a verified empty month against a real baseline is a genuine -100%',
      );
    } finally {
      unmount();
    }
  });

  // =========================================================================
  // Summary
  // =========================================================================
  console.log(`\n[tests] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  rmSync(workdir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
