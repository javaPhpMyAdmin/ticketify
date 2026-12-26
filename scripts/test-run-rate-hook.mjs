#!/usr/bin/env node
/**
 * Node harness for the run-rate hook
 * (`src/features/home/hooks/useRunRate.ts`, spec `monthly-run-rate`).
 *
 * Contract (recent 14-day median): hook reads only current-month cache row,
 * derives { mtd, projection } via aggregateRunRate, preserves cache-miss
 * recalc, viewer-currency filtering, and last-good-on-refetch-error behavior.
 *
 * Determinism: clock-sensitive helpers stubbed (`useHomeFeed` currentMonthKey,
 * `format.todayLocalISO`). Data layer controlled via feature-access mock seams.
 * No real clock, no network.
 *
 * Usage: pnpm test:run-rate-hook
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
const harnessConfig = join(__dirname, 'tsconfig.run-rate-hook-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'run-rate-hook-test-'));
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

function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request === '@/features/auth') {
      request = join(outDir, 'scripts', 'test-stubs', 'auth.js');
    } else if (request === '@/features/home/hooks/useHomeFeed') {
      request = join(outDir, 'scripts', 'test-stubs', 'useHomeFeed.js');
    } else if (request === '@/lib/format') {
      request = join(outDir, 'scripts', 'test-stubs', 'format.js');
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

function makeCacheRow(overrides) {
  return {
    user_id: 'test-user-id',
    year_month: '2026-09',
    currency: 'USD',
    total: 0,
    category_totals: {},
    store_totals: {},
    daily_totals: {},
    items_count: 0,
    updated_at: '2026-09-30T00:00:00Z',
    ...overrides,
  };
}

function dailyRange(monthKey, days, value) {
  const totals = {};
  for (let day = 1; day <= days; day += 1) {
    totals[`${monthKey}-${String(day).padStart(2, '0')}`] = value;
  }
  return totals;
}

// Sep 1..8 = $7.200 (5+ spend days). Ref 2026-09-08, window 01..08:
// values [1000,900,800,700,1000,900,800,1100] sorted => median 900.
// projection = 7200 + 900 * (30-8) = 27000.
const sep7200 = makeCacheRow({
  year_month: '2026-09',
  total: 7200,
  daily_totals: {
    '2026-09-01': 1000,
    '2026-09-02': 900,
    '2026-09-03': 800,
    '2026-09-04': 700,
    '2026-09-05': 1000,
    '2026-09-06': 900,
    '2026-09-07': 800,
    '2026-09-08': 1100,
  },
});

// Mixed-currency row for same month — must be ignored by viewer-currency filter.
const sepUyu = makeCacheRow({
  year_month: '2026-09',
  currency: 'UYU',
  total: 79992,
  daily_totals: dailyRange('2026-09', 8, 9999),
});

async function run() {
  console.log('\n[tests] compiling run-rate hook modules…');
  await compile();
  globalThis.__DEV__ = false;
  installRequireHook();
  console.log('[tests] loading compiled modules…');

  const hookMod = await load('src/features/home/hooks/useRunRate.js');
  const { useRunRate } = hookMod;

  const authStub = await load('scripts/test-stubs/auth.js');
  const clockStubs = await load('scripts/test-stubs/format.js');
  const homeFeedStub = await load('scripts/test-stubs/useHomeFeed.js');

  const faMock = require_(join(__dirname, 'test-mocks', 'feature-access.js'));

  const React = require_('react');
  const { act } = React;
  const { createRoot } = require_('react-dom/client');
  const { QueryClient, QueryClientProvider } = require_('@tanstack/react-query');

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const { JSDOM } = require_('jsdom');
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  Object.defineProperty(globalThis, 'navigator', {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });

  homeFeedStub.__setCurrentMonthKey('2026-09');
  clockStubs.__setTodayISO('2026-09-08');

  function makeQueryClient() {
    return new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });
  }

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

    const waitFor = async (predicate, { timeout = 2000 } = {}) => {
      const deadline = Date.now() + timeout;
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

  function mountHookRerender(renderHook, initialArgs, queryClient) {
    let hookResult = undefined;
    let hookError = null;
    let argsRef = { ...initialArgs };

    function TestComp() {
      try {
        hookResult = renderHook(argsRef);
      } catch (e) {
        hookError = e;
      }
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const render = () => {
      act(() => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            React.createElement(TestComp),
          ),
        );
      });
    };

    render();

    const waitFor = async (predicate, { timeout = 2000 } = {}) => {
      const deadline = Date.now() + timeout;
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
      rerender: (nextArgs) => {
        argsRef = { ...argsRef, ...nextArgs };
        render();
      },
      unmount: () => {
        act(() => root.unmount());
        if (container.parentNode) container.parentNode.removeChild(container);
      },
      queryClient,
      waitFor,
    };
  }

  console.log('\n[tests] REQ-5a visibility gate\n');

  await test('past month selected → data null, no reads fire (real hook)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    let readRowsCalls = 0;
    faMock.__setReadMonthlyCacheRows(async () => {
      readRowsCalls += 1;
      return { status: 'ok', data: [sep7200] };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-08'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data === null && readRowsCalls === 0);
      for (let i = 0; i < 3; i += 1) {
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      }
      assert.equal(ref.current.data, null);
      assert.equal(readRowsCalls, 0, 'no reads must fire for a past month');
      assert.equal(recalcCalls, 0);
    } finally {
      unmount();
    }
  });

  await test('no user with current month → data null, no reads fire (real hook)', async () => {
    faMock.__reset();
    authStub.__setUserId(null);
    let readRowsCalls = 0;
    faMock.__setReadMonthlyCacheRows(async () => {
      readRowsCalls += 1;
      return { status: 'ok', data: [sep7200] };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data === null && readRowsCalls === 0);
      for (let i = 0; i < 3; i += 1) {
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      }
      assert.equal(ref.current.data, null);
      assert.equal(readRowsCalls, 0, 'no reads must fire without a user id');
    } finally {
      unmount();
      authStub.__setUserId('test-user-id');
    }
  });

  console.log('\n[tests] current month, single-row read, aggregate result\n');

  await test('current month: reads only [monthKey], no previous-month keys, result is median projection', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    let readRowsCalls = 0;
    let lastReadArgs = null;
    faMock.__setReadMonthlyCacheRows(async (userId, yearMonths) => {
      readRowsCalls += 1;
      lastReadArgs = { userId, yearMonths };
      return { status: 'ok', data: [sep7200] };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.deepEqual(lastReadArgs.yearMonths, ['2026-09'], 'single current-month read only');
      assert.equal(lastReadArgs.userId, 'test-user-id');
      assert.equal(readRowsCalls, 1, 'exactly ONE batch read (no double-fetch)');
      assert.deepEqual(ref.current.data, { mtd: 7200, projection: 27000 });
      assert.equal(recalcCalls, 0, 'cache hit must not trigger recalc');
    } finally {
      unmount();
    }
  });

  await test('current month: no previous-month rows required for visible result', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    faMock.__setReadMonthlyCacheRows(async () => ({
      status: 'ok',
      data: [sep7200], // no Aug/Jul/Jun/May rows
    }));
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null);
      assert.deepEqual(ref.current.data, { mtd: 7200, projection: 27000 });
      assert.equal(recalcCalls, 0);
    } finally {
      unmount();
    }
  });

  await test('current month: binds the VIEWER-currency row only (mixed, decision 9)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    faMock.__setReadMonthlyCacheRows(async () => ({
      status: 'ok',
      data: [sepUyu, sep7200],
    }));
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.deepEqual(ref.current.data, { mtd: 7200, projection: 27000 });
      assert.equal(recalcCalls, 0);
    } finally {
      unmount();
    }
  });

  console.log('\n[tests] cache-miss auto-recalc\n');

  await test('cache miss: recalc fires EXACTLY once, refetch populates (real hook)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');

    let fetchCount = 0;
    faMock.__setReadMonthlyCacheRows(async () => {
      fetchCount += 1;
      if (fetchCount === 1) return { status: 'ok', data: [] };
      return { status: 'ok', data: [sep7200] };
    });

    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.equal(fetchCount, 2, 'initial read + post-recalc refetch');
      assert.equal(recalcCalls, 1, 'recalc must fire EXACTLY once');
      assert.deepEqual(ref.current.data, { mtd: 7200, projection: 27000 });
      for (let i = 0; i < 4; i += 1) {
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      }
      assert.equal(recalcCalls, 1, 'recalc must stay at EXACTLY one after settle');
    } finally {
      unmount();
    }
  });

  console.log('\n[tests] read failure\n');

  await test('read error with no data → data null, no recalc (real hook)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    let readRowsCalls = 0;
    faMock.__setReadMonthlyCacheRows(async () => {
      readRowsCalls += 1;
      return {
        status: 'error',
        message: 'No se pudieron cargar los datos. Inténtalo de nuevo.',
      };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && readRowsCalls === 1 && r.data === null);
      for (let i = 0; i < 3; i += 1) {
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      }
      assert.equal(ref.current.data, null, 'failed read must hide the card');
      assert.equal(recalcCalls, 0, 'recalc must not fire on a failed read');
    } finally {
      unmount();
    }
  });

  console.log('\n[tests] mid-session navigation\n');

  await test('navigate past ⇄ current: no reads while past, data re-served (real hook)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    let readRowsCalls = 0;
    faMock.__setReadMonthlyCacheRows(async () => {
      readRowsCalls += 1;
      return { status: 'ok', data: [sep7200] };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, rerender, unmount, waitFor } = mountHookRerender(
      (args) => useRunRate(args.monthKey),
      { monthKey: '2026-09' },
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.equal(readRowsCalls, 1);

      rerender({ monthKey: '2026-08' });
      await waitFor((r) => !!r && r.data === null);
      for (let i = 0; i < 3; i += 1) {
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      }
      assert.equal(ref.current.data, null);
      assert.equal(readRowsCalls, 1, 'zero reads while a past month is selected');

      rerender({ monthKey: '2026-09' });
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.equal(readRowsCalls, 2, 'only the re-enable refetch after return');
      assert.equal(recalcCalls, 0, 'no recalc across the navigation round trip');
    } finally {
      unmount();
    }
  });

  console.log('\n[tests] REQ-6 household isolation (personal rows only)\n');

  await test('household rows never contribute: read is scoped to useSessionUser().userId', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    const householdRow = makeCacheRow({
      user_id: 'household-shared-id',
      total: 79992,
      daily_totals: dailyRange('2026-09', 8, 9999),
    });
    let readRowsCalls = 0;
    let lastReadArgs = null;
    faMock.__setReadMonthlyCacheRows(async (userId, yearMonths) => {
      readRowsCalls += 1;
      lastReadArgs = { userId, yearMonths };
      // Emulate the personal read seam: only rows owned by the requested
      // user and month are returned; household-shared rows never are.
      return {
        status: 'ok',
        data: [sep7200, householdRow].filter(
          (row) => row.user_id === userId && yearMonths.includes(row.year_month),
        ),
      };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.equal(
        lastReadArgs.userId,
        'test-user-id',
        'readMonthlyCacheRows receives useSessionUser().userId, never a household id',
      );
      assert.deepEqual(
        lastReadArgs.yearMonths,
        ['2026-09'],
        'only the current-month personal row is requested',
      );
      assert.equal(readRowsCalls, 1, 'single personal read');
      assert.deepEqual(
        ref.current.data,
        { mtd: 7200, projection: 27000 },
        'household amounts must never enter MTD or the 14-day median projection',
      );
      assert.equal(recalcCalls, 0, 'personal cache hit must not trigger recalc');
    } finally {
      unmount();
    }
  });

  await test('household-only read never falls back to household figures (recalc populates personal row)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    const householdRow = makeCacheRow({
      user_id: 'household-shared-id',
      total: 79992,
      daily_totals: dailyRange('2026-09', 8, 9999),
    });
    let readRowsCalls = 0;
    let firstReadArgs = null;
    faMock.__setReadMonthlyCacheRows(async (userId, yearMonths) => {
      readRowsCalls += 1;
      const scopedRows = [sep7200, householdRow].filter(
        (row) => row.user_id === userId && yearMonths.includes(row.year_month),
      );
      // First read: personal row missing, household row present in the dataset.
      // Post-recalc read: personal row populated.
      if (readRowsCalls === 1) {
        firstReadArgs = { userId, yearMonths };
        return { status: 'ok', data: scopedRows.filter((r) => r.user_id !== 'test-user-id') };
      }
      return { status: 'ok', data: scopedRows };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);
      assert.equal(
        firstReadArgs.userId,
        'test-user-id',
        'the initial read is still scoped to the signed-in user',
      );
      assert.deepEqual(firstReadArgs.yearMonths, ['2026-09']);
      assert.equal(recalcCalls, 1, 'missing personal row triggers recalc once');
      assert.deepEqual(
        ref.current.data,
        { mtd: 7200, projection: 27000 },
        'household figures must never be substituted for the personal row',
      );
    } finally {
      unmount();
    }
  });

  console.log('\n[tests] background refetch failure (last-good)\n');

  await test('failed background refetch keeps last-good data (real hook)', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');

    let readRowsCalls = 0;
    faMock.__setReadMonthlyCacheRows(async () => {
      readRowsCalls += 1;
      if (readRowsCalls === 1) return { status: 'ok', data: [sep7200] };
      return {
        status: 'error',
        message: 'No se pudieron cargar los datos. Inténtalo de nuevo.',
      };
    });
    let recalcCalls = 0;
    faMock.__setTriggerMonthlyRecalc(async () => {
      recalcCalls += 1;
      return { status: 'ok', data: undefined };
    });

    const { ref, unmount, waitFor, queryClient } = mountHook(
      () => useRunRate('2026-09'),
      makeQueryClient(),
    );

    try {
      await waitFor((r) => !!r && r.data !== null && r.data.mtd === 7200);

      await act(async () => {
        queryClient.invalidateQueries({
          queryKey: ['analytics', 'monthly-cache'],
        });
        await new Promise((r) => setTimeout(r, 0));
      });
      await waitFor((r) => !!r && readRowsCalls === 2);
      for (let i = 0; i < 3; i += 1) {
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      }

      assert.equal(readRowsCalls, 2, 'background refetch was attempted');
      assert.notEqual(ref.current.data, null, 'last-good data must survive');
      assert.deepEqual(ref.current.data, { mtd: 7200, projection: 27000 });
      assert.equal(recalcCalls, 0);
    } finally {
      unmount();
    }
  });

  console.log(`\n[tests] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  rmSync(workdir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
