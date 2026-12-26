#!/usr/bin/env node
/**
 * Node harness for the Home run-rate slot visibility gate
 * (`src/app/(tabs)/index.tsx`, spec `monthly-run-rate` REQ-5 / NFR-3).
 *
 * Renders the REAL `HomeScreen` (react-test-renderer) with REAL `useRunRate`,
 * `aggregateRunRate`, and `RunRateCard`; only unrelated feature surfaces are
 * inert doubles (`scripts/test-stubs/run-rate-home.ts`). The cache read seam
 * is controlled per scenario through `scripts/test-mocks/feature-access.js`.
 *
 * Pins that a gated-hidden run-rate renders NO empty placeholder, skeleton,
 * projection copy, or focusable stub in the Home header — and triangulates
 * with a >=3 spend-day case where the card DOES render.
 *
 * Determinism: fixed clock via `format` / `useHomeFeed` stubs, no network.
 *
 * Usage: pnpm test:run-rate-home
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
const harnessConfig = join(__dirname, 'tsconfig.run-rate-home-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'run-rate-home-test-'));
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
    if (
      request === '@react-navigation/native' ||
      request === 'react-native-safe-area-context' ||
      request === '@/features/budget' ||
      request === '@/features/categories/hooks/useCategoryCatalog' ||
      request === '@/features/home' ||
      request === '@/features/household' ||
      request === '../../features/auth'
    ) {
      request = join(outDir, 'scripts', 'test-stubs', 'run-rate-home.js');
    } else if (request === '@/components') {
      request = join(outDir, 'scripts', 'test-stubs', 'components.js');
    } else if (request === 'expo-router') {
      request = join(outDir, 'scripts', 'test-stubs', 'expo-router.js');
    } else if (request === 'react-i18next') {
      request = join(outDir, 'scripts', 'test-stubs', 'react-i18next.js');
    } else if (request === 'react-native') {
      request = join(outDir, 'scripts', 'test-stubs', 'react-native.js');
    } else if (request === '@/features/auth') {
      request = join(outDir, 'scripts', 'test-stubs', 'auth.js');
    } else if (request === '@/features/home/hooks/useHomeFeed') {
      request = join(outDir, 'scripts', 'test-stubs', 'useHomeFeed.js');
    } else if (request === '@/lib/format') {
      request = join(outDir, 'scripts', 'test-stubs', 'format.js');
    } else if (request === '@/i18n/stores/useLocaleStore') {
      request = join(outDir, 'scripts', 'test-stubs', 'charts-locale-store.js');
    } else if (request === '@/stores/use-settings-store') {
      request = join(outDir, 'scripts', 'test-stubs', 'settings-store.js');
    } else if (request === '@/lib/supabase/feature-access') {
      request = join(__dirname, 'test-mocks', 'feature-access.js');
    } else if (request === '@/lib/supabase') {
      request = join(outDir, 'scripts', 'test-stubs', 'supabase.js');
    } else if (request === '@/lib/supabase/storage-adapter') {
      request = join(outDir, 'scripts', 'test-stubs', 'storage-adapter.js');
    } else if (request === 'expo-localization') {
      request = join(outDir, 'scripts', 'test-stubs', 'expo-localization.js');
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

function hostText(node) {
  return (node.children ?? [])
    .map((child) => (typeof child === 'string' ? child : hostText(child)))
    .join('');
}

function visibleTexts(renderer) {
  return renderer.root.findAllByType('Text').map(hostText);
}

async function run() {
  console.log('\n[tests] compiling Home + run-rate modules…');
  compile();
  globalThis.__DEV__ = false;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  installRequireHook();
  console.log('[tests] loading compiled modules…');

  const homeScreenMod = await load('src/app/(tabs)/index.js');
  const HomeScreen = homeScreenMod.default.default ?? homeScreenMod.default;
  const { RunRateCard } = await load(
    'src/features/home/components/RunRateCard.js',
  );
  const { formatCurrencyWhole } = await load('src/lib/format.js');
  const authStub = await load('scripts/test-stubs/auth.js');
  const clockStubs = await load('scripts/test-stubs/format.js');
  const homeFeedStub = await load('scripts/test-stubs/useHomeFeed.js');
  const settingsStore = require_(
    join(outDir, 'scripts', 'test-stubs', 'settings-store.js'),
  );

  const faMock = require_(join(__dirname, 'test-mocks', 'feature-access.js'));
  const React = require_('react');
  const { act } = React;
  const TestRenderer = require_('react-test-renderer');
  const { QueryClient, QueryClientProvider } = require_('@tanstack/react-query');

  clockStubs.__setTodayISO('2026-09-08');
  homeFeedStub.__setCurrentMonthKey('2026-09');
  authStub.__setUserId('test-user-id');
  settingsStore.useSettingsStore.setState({ currency: 'USD' });

  async function mountHome() {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(HomeScreen),
        ),
      );
    });
    const settle = async () => {
      for (let i = 0; i < 4; i += 1) {
        await act(async () => {
          await new Promise((r) => setTimeout(r, 0));
        });
      }
    };
    return {
      renderer,
      settle,
      unmount: async () => {
        await act(async () => renderer.unmount());
      },
    };
  }

  function assertNoRunRatePlaceholder(renderer, reason) {
    assert.ok(
      renderer.root.findAllByType('FlatList').length === 1,
      'Home render must actually mount',
    );
    assert.equal(
      renderer.root.findAllByType('MonthlyBudgetCard').length,
      1,
      'the Home header must render (positive control)',
    );
    assert.equal(
      renderer.root.findAllByType(RunRateCard).length,
      0,
      `RunRateCard must not mount ${reason}`,
    );
    assert.equal(
      renderer.root.findAll(
        (node) =>
          typeof node.type === 'string' && /RunRate/i.test(node.type),
      ).length,
      0,
      `no run-rate placeholder or skeleton host occupies layout space ${reason}`,
    );
    const headerElement = renderer.root.findByType('FlatList').props
      .ListHeaderComponent;
    const header = renderer.root.findAll(
      (node) =>
        node?.type === 'View' &&
        node.props?.style === headerElement.props.style,
    )[0];
    assert.ok(header, 'the Home header must render');
    const headerChildren = header.children.map((child) =>
      typeof child.type === 'string'
        ? child.type
        : child.type?.name ?? 'anon',
    );
    assert.deepEqual(
      headerChildren,
      ['View', 'View', 'MonthlyBudgetCard', 'View'],
      `no placeholder, skeleton, or empty view may occupy the run-rate slot ${reason}`,
    );
    const texts = visibleTexts(renderer);
    assert.ok(
      !texts.some(
        (copy) =>
          copy.includes('RITMO DEL MES') ||
          copy.includes('14 días') ||
          copy.includes('~'),
      ),
      `no empty projection or estimate copy may render ${reason}`,
    );
    const focusable = renderer.root
      .findAllByProps({ accessibilityRole: 'button' })
      .map((node) => node.props.accessibilityLabel ?? '');
    assert.ok(
      !focusable.some(
        (label) =>
          label.includes('Ritmo de gasto') ||
          label.includes('14 días') ||
          label.includes('~'),
      ),
      `no focusable empty run-rate stub may remain ${reason}`,
    );
  }

  console.log('\n[tests] REQ-5 empty placeholder is never rendered\n');

  await test('empty personal data: Home renders no run-rate placeholder or focusable stub', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    faMock.__setReadMonthlyCacheRows(async () => ({ status: 'ok', data: [] }));
    faMock.__setTriggerMonthlyRecalc(async () => ({
      status: 'ok',
      data: undefined,
    }));

    const { renderer, settle, unmount } = await mountHome();
    try {
      await settle();
      assertNoRunRatePlaceholder(renderer, 'on empty personal data');
    } finally {
      await unmount();
    }
  });

  await test('fewer than 3 spend days: Home renders no run-rate placeholder', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    faMock.__setReadMonthlyCacheRows(async () => ({
      status: 'ok',
      data: [
        makeCacheRow({
          total: 300,
          daily_totals: {
            '2026-09-01': 100,
            '2026-09-02': 200,
          },
        }),
      ],
    }));
    faMock.__setTriggerMonthlyRecalc(async () => ({
      status: 'ok',
      data: undefined,
    }));

    const { renderer, settle, unmount } = await mountHome();
    try {
      await settle();
      assertNoRunRatePlaceholder(renderer, 'below the 3 spend-day gate');
    } finally {
      await unmount();
    }
  });

  await test('triangulation: >=3 spend days mounts exactly one RunRateCard with 14-day ~ estimate', async () => {
    faMock.__reset();
    authStub.__setUserId('test-user-id');
    faMock.__setReadMonthlyCacheRows(async () => ({
      status: 'ok',
      data: [
        makeCacheRow({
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
        }),
      ],
    }));
    faMock.__setTriggerMonthlyRecalc(async () => ({
      status: 'ok',
      data: undefined,
    }));

    const { renderer, settle, unmount } = await mountHome();
    try {
      await settle();
      const cards = renderer.root.findAllByType(RunRateCard);
      assert.equal(cards.length, 1, 'the card must mount when the gate passes');
      const texts = visibleTexts(renderer);
      assert.ok(
        texts.includes('RITMO DEL MES'),
        'the kicker must be visible when the gate passes',
      );
      assert.ok(
        texts.includes(
          'Si seguís como estos últimos 14 días, cerrarías el mes en ~' +
            formatCurrencyWhole(27000, 'USD'),
        ),
        'the visible projection must carry the ~ 14-day estimate',
      );
      const label = renderer.root
        .findByType(RunRateCard)
        .findByProps({ accessibilityRole: 'button' }).props.accessibilityLabel;
      assert.ok(
        label.includes('14 días'),
        'the accessible label must carry the 14-day framing',
      );
    } finally {
      await unmount();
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
